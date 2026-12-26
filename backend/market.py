"""Domestic main-continuous futures market quotes for Gold/Silver/Copper/Palladium.

Tracks exclusively domestic main contracts:
  - AU0: 沪金主连 (SHFE, 元/克)
  - AG0: 沪银主连 (SHFE, 元/千克)
  - CU0: 沪铜主连 (SHFE, 元/吨)
  - PD0: 广期钯主连 (GFEX, 元/克)

Supports 15-second in-memory caching, 30-day daily K-line history, local snapshot fallback,
and a CLI mode to refresh web/data/market_quotes.json.
"""

import argparse
import datetime
import json
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional

import requests

SINA_HQ_URL = "https://hq.sinajs.cn/list=nf_AU0,nf_AG0,nf_CU0,nf_PD0"
SINA_KLINE_URL = (
    "https://stock2.finance.sina.com.cn/futures/api/jsonp.php/"
    "var%20_{sym}=/InnerFuturesNewService.getDailyKLine?symbol={sym}"
)
SINA_HEADERS = {
    "Referer": "https://finance.sina.com.cn/futures/",
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
}

SYMBOLS_META: List[Dict[str, str]] = [
    {"symbol": "AU0", "name": "沪金主连", "metal": "gold", "exchange": "上期所", "unit": "元/克"},
    {"symbol": "AG0", "name": "沪银主连", "metal": "silver", "exchange": "上期所", "unit": "元/千克"},
    {"symbol": "CU0", "name": "沪铜主连", "metal": "copper", "exchange": "上期所", "unit": "元/吨"},
    {"symbol": "PD0", "name": "广期钯主连", "metal": "palladium", "exchange": "广期所", "unit": "元/克"},
]
META_BY_SYMBOL = {m["symbol"]: m for m in SYMBOLS_META}

BUILTIN_FALLBACK_QUOTES: Dict[str, Any] = {
    "updated_at": "2026-12-26T12:40:00+08:00",
    "source": "builtin_fallback",
    "stale": True,
    "quotes": [
        {
            "symbol": "AU0",
            "name": "沪金主连",
            "metal": "gold",
            "exchange": "上期所",
            "price": 787.50,
            "unit": "元/克",
            "per_gram": 787.50,
            "per_kg": 787500.0,
            "prev_settle": 783.96,
            "open": 783.00,
            "high": 788.74,
            "low": 781.12,
            "change": 3.54,
            "change_pct": 0.45,
            "trade_date": "2026-12-26",
            "trade_time": "02:30:00",
            "history": [],
        },
        {
            "symbol": "AG0",
            "name": "沪银主连",
            "metal": "silver",
            "exchange": "上期所",
            "price": 10281.0,
            "unit": "元/千克",
            "per_gram": 10.281,
            "per_kg": 10281.0,
            "prev_settle": 10137.0,
            "open": 9971.0,
            "high": 10283.0,
            "low": 9971.0,
            "change": 144.0,
            "change_pct": 1.42,
            "trade_date": "2026-12-26",
            "trade_time": "02:30:00",
            "history": [],
        },
        {
            "symbol": "CU0",
            "name": "沪铜主连",
            "metal": "copper",
            "exchange": "上期所",
            "price": 93590.0,
            "unit": "元/吨",
            "per_gram": 0.09359,
            "per_kg": 93.59,
            "prev_settle": 92040.0,
            "open": 93000.0,
            "high": 94180.0,
            "low": 92480.0,
            "change": 1550.0,
            "change_pct": 1.68,
            "trade_date": "2026-12-26",
            "trade_time": "01:00:00",
            "history": [],
        },
        {
            "symbol": "PD0",
            "name": "广期钯主连",
            "metal": "palladium",
            "exchange": "广期所",
            "price": 226.0,
            "unit": "元/克",
            "per_gram": 226.0,
            "per_kg": 226000.0,
            "prev_settle": 224.55,
            "open": 224.5,
            "high": 229.6,
            "low": 223.3,
            "change": 1.45,
            "change_pct": 0.65,
            "trade_date": "2026-12-25",
            "trade_time": "15:01:14",
            "history": [],
        },
    ],
}


def _now_cn_iso() -> str:
    tz_cn = datetime.timezone(datetime.timedelta(hours=8))
    return datetime.datetime.now(tz_cn).replace(microsecond=0).isoformat()


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        if val is None or str(val).strip() == "":
            return default
        return float(val)
    except Exception:
        return default


def _format_trade_time(raw: str) -> str:
    s = (raw or "").strip()
    if len(s) == 6 and s.isdigit():
        return f"{s[0:2]}:{s[2:4]}:{s[4:6]}"
    return s


def compute_unit_prices(symbol: str, price: float) -> Dict[str, float]:
    sym = symbol.upper()
    if sym in ("AU0", "PD0"):
        return {"per_gram": round(price, 4), "per_kg": round(price * 1000.0, 2)}
    if sym == "AG0":
        return {"per_gram": round(price / 1000.0, 4), "per_kg": round(price, 2)}
    if sym == "CU0":
        return {"per_gram": round(price / 1000000.0, 6), "per_kg": round(price / 1000.0, 2)}
    return {"per_gram": round(price, 4), "per_kg": round(price * 1000.0, 2)}


def parse_sina_hq_text(text: str) -> List[Dict[str, Any]]:
    """Parse Sina futures hq.sinajs.cn response text for AU0/AG0/CU0/PD0."""
    parsed_map: Dict[str, Dict[str, Any]] = {}
    pattern = re.compile(r'var\s+hq_str_nf_([A-Z0-9]+)\s*=\s*"([^"]*)"')
    for match in pattern.finditer(text or ""):
        sym = match.group(1).upper()
        if sym not in META_BY_SYMBOL:
            continue
        raw_fields = match.group(2).split(",")
        if len(raw_fields) < 11:
            continue
        meta = META_BY_SYMBOL[sym]
        trade_time = _format_trade_time(raw_fields[1])
        open_p = _safe_float(raw_fields[2])
        high_p = _safe_float(raw_fields[3])
        low_p = _safe_float(raw_fields[4])
        prev_close = _safe_float(raw_fields[5])
        latest = _safe_float(raw_fields[8])
        if latest <= 0:
            latest = _safe_float(raw_fields[6]) or _safe_float(raw_fields[9]) or open_p
        prev_settle = _safe_float(raw_fields[10])
        if prev_settle <= 0:
            prev_settle = prev_close or open_p or latest
        trade_date = raw_fields[17].strip() if len(raw_fields) > 17 else ""

        change = round(latest - prev_settle, 2) if prev_settle > 0 else 0.0
        change_pct = round((change / prev_settle) * 100.0, 2) if prev_settle > 0 else 0.0
        units = compute_unit_prices(sym, latest)

        parsed_map[sym] = {
            "symbol": sym,
            "name": meta["name"],
            "metal": meta["metal"],
            "exchange": meta["exchange"],
            "price": round(latest, 2),
            "unit": meta["unit"],
            "per_gram": units["per_gram"],
            "per_kg": units["per_kg"],
            "prev_settle": round(prev_settle, 2),
            "open": round(open_p, 2),
            "high": round(high_p, 2),
            "low": round(low_p, 2),
            "change": change,
            "change_pct": change_pct,
            "trade_date": trade_date,
            "trade_time": trade_time,
            "history": [],
        }

    # Return in deterministic SYMBOLS_META order
    return [parsed_map[m["symbol"]] for m in SYMBOLS_META if m["symbol"] in parsed_map]


def parse_sina_kline_text(text: str, limit: int = 30) -> List[Dict[str, Any]]:
    """Parse Sina JSONP daily K-line text and return last `limit` candles."""
    if not text:
        return []
    start = text.find("[")
    end = text.rfind("]")
    if start < 0 or end <= start:
        return []
    try:
        items = json.loads(text[start : end + 1])
    except Exception:
        return []
    if not isinstance(items, list):
        return []

    result: List[Dict[str, Any]] = []
    for item in items[-limit:]:
        if not isinstance(item, dict) or not item.get("d"):
            continue
        result.append(
            {
                "d": str(item["d"]),
                "o": round(_safe_float(item.get("o")), 2),
                "h": round(_safe_float(item.get("h")), 2),
                "l": round(_safe_float(item.get("l")), 2),
                "c": round(_safe_float(item.get("c")), 2),
            }
        )
    return result


class MarketService:
    """Thread-safe domestic futures quote fetcher with 15s cache and snapshot fallback."""

    def __init__(
        self,
        snapshot_path: Optional[str] = None,
        cache_ttl_seconds: float = 15.0,
        kline_ttl_seconds: float = 600.0,
        timeout_seconds: float = 8.0,
        allow_network: bool = True,
    ) -> None:
        base_dir = os.path.dirname(os.path.abspath(__file__))
        default_snapshot = os.path.normpath(
            os.path.join(base_dir, "..", "web", "data", "market_quotes.json")
        )
        self.snapshot_path = snapshot_path or default_snapshot
        self.cache_ttl_seconds = float(cache_ttl_seconds)
        self.kline_ttl_seconds = float(kline_ttl_seconds)
        self.timeout_seconds = float(timeout_seconds)
        self.allow_network = bool(allow_network)

        self._lock = threading.Lock()
        self._cached_payload: Optional[Dict[str, Any]] = None
        self._cached_at: float = 0.0
        self._kline_cache: Dict[str, List[Dict[str, Any]]] = {}
        self._kline_cached_at: float = 0.0

    def load_snapshot(self) -> Optional[Dict[str, Any]]:
        if not self.snapshot_path or not os.path.exists(self.snapshot_path):
            return None
        try:
            with open(self.snapshot_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get("quotes"), list) and data["quotes"]:
                return data
        except Exception:
            return None
        return None

    def save_snapshot(self, payload: Dict[str, Any], path: Optional[str] = None) -> str:
        target = path or self.snapshot_path
        parent = os.path.dirname(os.path.abspath(target))
        if parent:
            os.makedirs(parent, exist_ok=True)
        tmp = target + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.replace(tmp, target)
        return target

    def _fetch_kline(self, symbol: str) -> List[Dict[str, Any]]:
        url = SINA_KLINE_URL.format(sym=symbol)
        resp = requests.get(url, headers=SINA_HEADERS, timeout=self.timeout_seconds)
        resp.raise_for_status()
        return parse_sina_kline_text(resp.text, limit=30)

    def fetch_live(self, include_kline: bool = True, force_kline: bool = False) -> Dict[str, Any]:
        resp = requests.get(SINA_HQ_URL, headers=SINA_HEADERS, timeout=self.timeout_seconds)
        resp.raise_for_status()
        text = resp.content.decode("gbk", errors="replace")
        quotes = parse_sina_hq_text(text)
        if not quotes:
            raise ValueError("Empty or unparseable Sina futures quote payload")

        now_mono = time.monotonic()
        need_kline = include_kline and (
            force_kline
            or not self._kline_cache
            or (now_mono - self._kline_cached_at) >= self.kline_ttl_seconds
        )
        if need_kline:
            new_klines: Dict[str, List[Dict[str, Any]]] = {}
            for q in quotes:
                sym = q["symbol"]
                try:
                    candles = self._fetch_kline(sym)
                    if candles:
                        new_klines[sym] = candles
                    elif sym in self._kline_cache:
                        new_klines[sym] = self._kline_cache[sym]
                except Exception:
                    if sym in self._kline_cache:
                        new_klines[sym] = self._kline_cache[sym]
            if new_klines:
                self._kline_cache = new_klines
                self._kline_cached_at = now_mono

        # Fill history from cache or snapshot if any symbol missed kline
        snapshot = None
        for q in quotes:
            sym = q["symbol"]
            hist = self._kline_cache.get(sym)
            if not hist:
                if snapshot is None:
                    snapshot = self.load_snapshot() or {}
                for sq in snapshot.get("quotes", []):
                    if sq.get("symbol") == sym and sq.get("history"):
                        hist = sq["history"]
                        break
            q["history"] = hist or []

        return {
            "updated_at": _now_cn_iso(),
            "source": "sina_futures",
            "stale": False,
            "quotes": quotes,
        }

    def get_quotes(self, force_refresh: bool = False, include_kline: bool = True) -> Dict[str, Any]:
        now_mono = time.monotonic()
        with self._lock:
            if (
                not force_refresh
                and self._cached_payload is not None
                and (now_mono - self._cached_at) < self.cache_ttl_seconds
            ):
                return self._cached_payload

        if self.allow_network:
            try:
                payload = self.fetch_live(include_kline=include_kline, force_kline=force_refresh)
                with self._lock:
                    self._cached_payload = payload
                    self._cached_at = time.monotonic()
                return payload
            except Exception:
                pass

        # Fallback 1: in-memory last good payload
        with self._lock:
            if self._cached_payload is not None:
                fallback = dict(self._cached_payload)
                fallback["stale"] = True
                return fallback

        # Fallback 2: local snapshot file
        snap = self.load_snapshot()
        if snap is not None:
            fallback = dict(snap)
            fallback["source"] = fallback.get("source") or "snapshot_fallback"
            fallback["stale"] = True
            with self._lock:
                self._cached_payload = fallback
                self._cached_at = time.monotonic()
            return fallback

        # Fallback 3: builtin realistic fallback
        return json.loads(json.dumps(BUILTIN_FALLBACK_QUOTES))

    def get_quote_map(self, force_refresh: bool = False) -> Dict[str, Dict[str, Any]]:
        data = self.get_quotes(force_refresh=force_refresh, include_kline=False)
        return {q["symbol"].upper(): q for q in data.get("quotes", [])}


def main() -> int:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    default_out = os.path.normpath(
        os.path.join(base_dir, "..", "web", "data", "market_quotes.json")
    )
    parser = argparse.ArgumentParser(description="Fetch domestic futures quotes (AU0/AG0/CU0/PD0)")
    parser.add_argument("--output", "-o", default=default_out, help="Output JSON snapshot path")
    parser.add_argument("--no-save", action="store_true", help="Print to stdout without saving")
    args = parser.parse_args()

    svc = MarketService(snapshot_path=args.output, allow_network=True)
    payload = svc.get_quotes(force_refresh=True, include_kline=True)
    if not args.no_save:
        saved = svc.save_snapshot(payload, path=args.output)
        print(f"Saved {len(payload.get('quotes', []))} quotes ({payload.get('source')}) -> {saved}")
    for q in payload.get("quotes", []):
        print(
            f"  {q['symbol']} {q['name']}: {q['price']} {q['unit']} "
            f"(chg {q['change']:+.2f} / {q['change_pct']:+.2f}%, klines={len(q.get('history', []))})"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
