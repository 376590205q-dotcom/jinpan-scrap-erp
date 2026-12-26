"""Comprehensive unit + real HTTP integration tests for PreciousMetalERP backend."""

import csv
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
from http.client import HTTPConnection
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

os.environ["ERP_QUIET_LOGS"] = "1"

import auth
import market
import pricing
from app import create_server


MOCK_SINA_HQ = (
    'var hq_str_nf_AU0="黄金连续,023000,783.000,788.740,781.120,0.000,787.300,787.740,787.500,0.000,783.960,1,2,153806.000,50054,沪,黄金,2026-12-26,1";\n'
    'var hq_str_nf_AG0="白银连续,023000,9971.000,10283.000,9971.000,0.000,10279.000,10282.000,10281.000,0.000,10137.000,3,38,244818.000,338306,沪,白银,2026-12-26,1";\n'
    'var hq_str_nf_CU0="铜连续,010000,93000.000,94180.000,92480.000,0.000,93560.000,93600.000,93590.000,0.000,92040.000,2,1,178638.000,59199,沪,铜,2026-12-26,1";\n'
    'var hq_str_nf_PD0="钯连续,150114,224.500,229.600,223.300,226.000,226.000,226.200,226.000,226.650,224.550,1,1,15685.000,7898,,钯,2026-12-25,1";\n'
)

MOCK_KLINE_JSONP = (
    "/*<script>location.href='//sina.com';</script>*/\n"
    'var _AU0=([{"d":"2026-12-24","o":"779.500","h":"790.100","l":"773.040","c":"788.420"},'
    '{"d":"2026-12-25","o":"784.640","h":"787.040","l":"779.720","c":"781.720"}]);'
)

LEGACY_XML_SAMPLE = """<?xml version="1.0" encoding="utf-8"?>
<ReceiveStore xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <Zones>
    <ZoneConfig>
      <Name>下炉料</Name>
      <Subtitle>熔炼入炉</Subtitle>
      <ColorIndex>0</ColorIndex>
    </ZoneConfig>
    <ZoneConfig>
      <Name>旧版特制铂钯料</Name>
      <Subtitle>老桌面迁移货区</Subtitle>
      <ColorIndex>5</ColorIndex>
    </ZoneConfig>
  </Zones>
  <Records>
    <ReceiveRecord>
      <Id>LEGACY2025010101</Id>
      <ReceiveDate>2025-12-01</ReceiveDate>
      <Zone>旧版特制铂钯料</Zone>
      <ItemName>老库存镀金接插件</ItemName>
      <WeightValue>500</WeightValue>
      <WeightUnit>g</WeightUnit>
      <UnitPricePerKg>1200</UnitPricePerKg>
      <ClientName>老客户陈老板</ClientName>
      <SettleStatus>已结算</SettleStatus>
      <StockStatus>已出库</StockStatus>
      <Amount>600</Amount>
      <Notes>旧系统导出测试1</Notes>
    </ReceiveRecord>
    <ReceiveRecord>
      <Id>LEGACY2025010102</Id>
      <ReceiveDate>2025-12-02</ReceiveDate>
      <Zone>下炉料</Zone>
      <ItemName>旧版紫铜排</ItemName>
      <WeightValue>0.2</WeightValue>
      <WeightUnit>t</WeightUnit>
      <UnitPricePerKg>65</UnitPricePerKg>
      <ClientName>老客户赵老板</ClientName>
      <SettleStatus>未结算</SettleStatus>
      <StockStatus>在库</StockStatus>
      <Amount>13000</Amount>
      <Notes>旧系统导出测试2</Notes>
    </ReceiveRecord>
  </Records>
</ReceiveStore>
"""


class UnitModulesTest(unittest.TestCase):
    """Unit tests for auth, market parsing/fallback, and pricing engine."""

    def test_password_hash_and_token_security(self) -> None:
        h1 = auth.hash_password("secret123")
        h2 = auth.hash_password("secret123")
        self.assertNotEqual(h1, h2)
        self.assertTrue(auth.verify_password("secret123", h1))
        self.assertFalse(auth.verify_password("wrong", h1))

        user = {"id": "usr_1", "tenant_id": "ten_1", "role": "boss", "username": "boss"}
        tok = auth.create_token(user, ttl_seconds=60, secret="unit-secret")
        payload = auth.verify_token(tok, secret="unit-secret")
        self.assertIsNotNone(payload)
        self.assertEqual(payload["sub"], "usr_1")
        self.assertEqual(payload["tid"], "ten_1")
        # Tampered token / wrong secret / expired token must fail
        self.assertIsNone(auth.verify_token(tok + "x", secret="unit-secret"))
        self.assertIsNone(auth.verify_token(tok, secret="other-secret"))
        expired = auth.create_token(user, ttl_seconds=-10, secret="unit-secret")
        self.assertIsNone(auth.verify_token(expired, secret="unit-secret"))

    def test_sina_market_parsing_and_fallback(self) -> None:
        quotes = market.parse_sina_hq_text(MOCK_SINA_HQ)
        self.assertEqual([q["symbol"] for q in quotes], ["AU0", "AG0", "CU0", "PD0"])
        by_sym = {q["symbol"]: q for q in quotes}

        self.assertAlmostEqual(by_sym["AU0"]["price"], 787.50)
        self.assertAlmostEqual(by_sym["AU0"]["per_gram"], 787.50)
        self.assertAlmostEqual(by_sym["AU0"]["per_kg"], 787500.0)
        self.assertAlmostEqual(by_sym["AU0"]["change"], 3.54)
        self.assertAlmostEqual(by_sym["AU0"]["change_pct"], 0.45)
        self.assertEqual(by_sym["AU0"]["trade_time"], "02:30:00")

        self.assertAlmostEqual(by_sym["AG0"]["per_gram"], 10.281)
        self.assertAlmostEqual(by_sym["AG0"]["per_kg"], 10281.0)
        self.assertAlmostEqual(by_sym["CU0"]["per_kg"], 93.59)
        self.assertAlmostEqual(by_sym["PD0"]["per_gram"], 226.0)

        klines = market.parse_sina_kline_text(MOCK_KLINE_JSONP, limit=30)
        self.assertEqual(len(klines), 2)
        self.assertEqual(klines[-1]["d"], "2026-12-25")
        self.assertAlmostEqual(klines[-1]["c"], 781.72)

        # Offline fallback test (snapshot -> builtin)
        with tempfile.TemporaryDirectory() as td:
            snap_path = os.path.join(td, "snap.json")
            svc = market.MarketService(snapshot_path=snap_path, allow_network=False)
            builtin = svc.get_quotes()
            self.assertEqual(builtin["source"], "builtin_fallback")
            self.assertEqual(len(builtin["quotes"]), 4)

            custom_snap = {"updated_at": "2026-12-26T12:00:00+08:00", "source": "sina_futures", "quotes": quotes}
            svc.save_snapshot(custom_snap, path=snap_path)
            svc2 = market.MarketService(snapshot_path=snap_path, allow_network=False)
            loaded = svc2.get_quotes()
            self.assertTrue(loaded["stale"])
            self.assertEqual(len(loaded["quotes"]), 4)

    def test_pricing_formulas_and_redaction(self) -> None:
        quotes = {q["symbol"]: q for q in market.parse_sina_hq_text(MOCK_SINA_HQ)}

        # 1. AU0 grade_linked g_per_kg + VIP
        strat_au = {
            "id": "ps_au",
            "name": "金策略",
            "metal_symbol": "AU0",
            "calc_mode": "grade_linked",
            "grade_unit": "g_per_kg",
            "default_grade": 2.2,
            "coeff": 0.94,
            "deduct_per_metal_unit": 5.0,
            "process_fee_per_kg": 15.0,
            "vip_bonus_pct": 1.0,
            "floor_price_per_kg": 100.0,
        }
        # effective = 787.5 * 0.94 - 5 = 735.25; raw = 2.2 * 735.25 - 15 = 1602.55
        res_norm = pricing.calculate_price(strat_au, quotes["AU0"], metal_grade=2.2, weight_kg=10.0, client_tier="normal")
        self.assertAlmostEqual(res_norm["unit_price_per_kg"], 1602.55)
        self.assertAlmostEqual(res_norm["amount"], 16025.50)
        res_vip = pricing.calculate_price(strat_au, quotes["AU0"], metal_grade=2.2, weight_kg=10.0, client_tier="vip")
        self.assertAlmostEqual(res_vip["unit_price_per_kg"], round(1602.55 * 1.01, 2))
        self.assertTrue(res_vip["vip_applied"])

        # 2. AU0 pct grade unit (0.5% = 5 g/kg) + floor protection
        strat_floor = dict(strat_au, grade_unit="pct", floor_price_per_kg=500.0)
        res_floor = pricing.calculate_price(strat_floor, quotes["AU0"], metal_grade=0.01, weight_kg=2.0)
        self.assertAlmostEqual(res_floor["unit_price_per_kg"], 500.0)
        self.assertTrue(res_floor["floor_triggered"])

        # 3. CU0 grade_linked pct
        strat_cu = {
            "id": "ps_cu",
            "name": "铜策略",
            "metal_symbol": "CU0",
            "calc_mode": "grade_linked",
            "grade_unit": "pct",
            "default_grade": 85.0,
            "coeff": 0.91,
            "deduct_per_metal_unit": 1.2,
            "process_fee_per_kg": 3.0,
            "vip_bonus_pct": 0.0,
            "floor_price_per_kg": 20.0,
        }
        # effective_cu_per_kg = 93.59 * 0.91 - 1.2 = 83.9669; raw = 0.85 * 83.9669 - 3 = 68.371865 -> 68.37
        res_cu = pricing.calculate_price(strat_cu, quotes["CU0"], metal_grade=85.0, weight_kg=100.0)
        self.assertAlmostEqual(res_cu["unit_price_per_kg"], 68.37)
        self.assertAlmostEqual(res_cu["amount"], 6837.0)

        # 4. direct_discount
        strat_direct = {
            "id": "ps_dir",
            "name": "纯银直折",
            "metal_symbol": "AG0",
            "calc_mode": "direct_discount",
            "coeff": 0.95,
            "process_fee_per_kg": 50.0,
            "floor_price_per_kg": 1000.0,
            "vip_bonus_pct": 0.0,
        }
        # 10281 * 0.95 - 50 = 9716.95
        res_dir = pricing.calculate_price(strat_direct, quotes["AG0"], weight_kg=2.0)
        self.assertAlmostEqual(res_dir["unit_price_per_kg"], 9716.95)
        self.assertAlmostEqual(res_dir["amount"], 19433.90)

        # 5. Redaction for sales without can_view_cost_strategy
        sales_user = {
            "role": "sales",
            "permissions": {"view_scope": "own", "can_view_cost_strategy": False},
        }
        redacted = pricing.sanitize_strategy_for_user(strat_au, sales_user)
        self.assertTrue(redacted["cost_hidden"])
        self.assertIsNone(redacted["coeff"])
        self.assertIsNone(redacted["floor_price_per_kg"])
        boss_view = pricing.sanitize_strategy_for_user(strat_au, {"role": "boss"})
        self.assertFalse(boss_view["cost_hidden"])
        self.assertAlmostEqual(boss_view["coeff"], 0.94)


class ERPIntegrationTest(unittest.TestCase):
    """End-to-end HTTP integration tests against a real ThreadingHTTPServer + temp SQLite DB."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, "test_erp.db")
        self.snap_path = os.path.join(self.tmp_dir.name, "snap.json")
        self.market_svc = market.MarketService(snapshot_path=self.snap_path, allow_network=False)
        self.server = create_server(
            host="127.0.0.1",
            port=0,
            db_path=self.db_path,
            jwt_secret="integration-test-secret",
            market_service=self.market_svc,
            seed_demo=True,
        )
        self.port = self.server.server_address[1]
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
        self.tmp_dir.cleanup()

    def _request(
        self,
        method: str,
        path: str,
        body: Any = None,
        token: Optional[str] = None,
        headers: Optional[Dict[str, str]] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> Tuple[int, Dict[str, str], bytes]:
        hdrs = dict(headers or {})
        if token:
            hdrs["Authorization"] = f"Bearer {token}"
        data = raw_bytes
        if body is not None and data is None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json; charset=utf-8")
        conn = HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request(method, path, body=data, headers=hdrs)
            resp = conn.getresponse()
            raw = resp.read()
            return resp.status, dict(resp.getheaders()), raw
        finally:
            conn.close()

    def _json(
        self,
        method: str,
        path: str,
        body: Any = None,
        token: Optional[str] = None,
    ) -> Tuple[int, Dict[str, Any]]:
        status, _, raw = self._request(method, path, body=body, token=token)
        return status, json.loads(raw.decode("utf-8")) if raw else {}

    def _login(self, username: str, password: str = "123456", code: str = "DEMO2026") -> Dict[str, Any]:
        st, data = self._json(
            "POST",
            "/api/v1/auth/login",
            {"company_code": code, "username": username, "password": password},
        )
        self.assertEqual(st, 200, f"Login failed for {username}@{code}: {data}")
        return data

    # ---- Test Cases ----

    def test_01_health_cors_and_demo_seed(self) -> None:
        st, hdrs, raw = self._request("OPTIONS", "/api/v1/health")
        self.assertEqual(st, 204)
        self.assertEqual(hdrs.get("Access-Control-Allow-Origin"), "*")

        st, health = self._json("GET", "/api/v1/health")
        self.assertEqual(st, 200)
        self.assertEqual(health["status"], "ok")
        self.assertTrue(health["db_ok"])

        # Public market quotes endpoint
        st, mq = self._json("GET", "/api/v1/market/quotes")
        self.assertEqual(st, 200)
        self.assertEqual([q["symbol"] for q in mq["quotes"]], ["AU0", "AG0", "CU0", "PD0"])

        # Verify DEMO2026 seed counts
        boss_login = self._login("boss")
        tok = boss_login["token"]
        self.assertEqual(len(boss_login["stores"]), 3)

        st, zones = self._json("GET", "/api/v1/zones", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(len(zones["zones"]), 4)

        st, strats = self._json("GET", "/api/v1/strategies", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(len(strats["strategies"]), 4)

        st, recs = self._json("GET", "/api/v1/records", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(len(recs["records"]), 12)

        st, pays = self._json("GET", "/api/v1/payments", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(len(pays["payments"]), 8)

    def test_02_register_and_strict_multi_tenant_isolation(self) -> None:
        st, reg_a = self._json(
            "POST",
            "/api/v1/auth/register",
            {
                "company_name": "金丰贵金属有限公司",
                "username": "admin_a",
                "password": "passwordA",
                "display_name": "张老板",
                "phone": "13811112222",
                "invite_code": "JF2026",
            },
        )
        self.assertEqual(st, 201)
        tok_a = reg_a["token"]
        self.assertEqual(len(reg_a["zones"]), 3)
        self.assertEqual(len(reg_a["strategies"]), 4)

        # Create a record in Tenant A
        st, rec_a = self._json(
            "POST",
            "/api/v1/records",
            {
                "item_name": "A公司独享金料",
                "zone": "分金料",
                "weight_value": 10.0,
                "weight_unit": "kg",
                "unit_price_per_kg": 1500.0,
                "client_name": "A专属客户",
            },
            token=tok_a,
        )
        self.assertEqual(st, 201)
        rid_a = rec_a["record"]["id"]

        # Register Tenant B
        st, reg_b = self._json(
            "POST",
            "/api/v1/auth/register",
            {
                "company_name": "鑫源贵金属有限公司",
                "username": "admin_b",
                "password": "passwordB",
                "invite_code": "XY2026",
            },
        )
        self.assertEqual(st, 201)
        tok_b = reg_b["token"]

        # Tenant B must see 0 records, cannot access/edit/delete Tenant A's record, cannot see DEMO2026
        st, recs_b = self._json("GET", "/api/v1/records", token=tok_b)
        self.assertEqual(st, 200)
        self.assertEqual(recs_b["total"], 0)

        st, _ = self._json("PUT", f"/api/v1/records/{rid_a}", {"item_name": "跨租户篡改"}, token=tok_b)
        self.assertEqual(st, 404)

        st, _ = self._json("DELETE", f"/api/v1/records/{rid_a}", token=tok_b)
        self.assertEqual(st, 404)

        # Update Tenant A profile & verify /auth/me
        st, upd_t = self._json(
            "PUT",
            "/api/v1/tenant",
            {"company_name": "金丰贵金属集团", "contact_phone": "13899990000"},
            token=tok_a,
        )
        self.assertEqual(st, 200)
        self.assertEqual(upd_t["tenant"]["company_name"], "金丰贵金属集团")

        st, me = self._json("GET", "/api/v1/auth/me", token=tok_a)
        self.assertEqual(st, 200)
        self.assertEqual(me["tenant"]["company_name"], "金丰贵金属集团")

    def test_03_rbac_boss_vs_sales_boundaries(self) -> None:
        boss = self._login("boss")
        sales1 = self._login("sales1")
        sales2 = self._login("sales2")
        tok_b, tok_s1, tok_s2 = boss["token"], sales1["token"], sales2["token"]

        # Boss-only endpoints must return 403 for sales
        forbidden_calls = [
            ("GET", "/api/v1/users", None),
            ("POST", "/api/v1/users", {"username": "x", "password": "123456"}),
            ("POST", "/api/v1/stores", {"name": "非法分店"}),
            ("POST", "/api/v1/zones", {"name": "非法货区"}),
            ("POST", "/api/v1/strategies", {"name": "非法策略", "metal_symbol": "AU0"}),
            ("PUT", "/api/v1/tenant", {"company_name": "篡改名"}),
            ("DELETE", "/api/v1/records/SH202612150001", None),
            ("DELETE", "/api/v1/payments/PAY202612150001", None),
            ("POST", "/api/v1/records/import-legacy", {"xml_content": LEGACY_XML_SAMPLE}),
            ("GET", "/api/v1/reports/export?format=csv", None),
        ]
        for method, path, payload in forbidden_calls:
            st, _ = self._json(method, path, payload, token=tok_s1)
            self.assertEqual(st, 403, f"Expected 403 for sales on {method} {path}, got {st}")

        # View scope isolation: sales1 only sees own records, sales2 only sees own records
        st, r_s1 = self._json("GET", "/api/v1/records", token=tok_s1)
        self.assertEqual(st, 200)
        self.assertTrue(len(r_s1["records"]) > 0)
        for r in r_s1["records"]:
            self.assertEqual(r["salesperson_id"], sales1["user"]["id"])

        st, r_s2 = self._json("GET", "/api/v1/records", token=tok_s2)
        self.assertEqual(st, 200)
        for r in r_s2["records"]:
            self.assertEqual(r["salesperson_id"], sales2["user"]["id"])

        # Sales1 cannot edit sales2's record, nor own already-settled record (SH202612160002)
        st, _ = self._json("PUT", "/api/v1/records/SH202612170003", {"notes": "越权修改"}, token=tok_s1)
        self.assertEqual(st, 403)
        st, _ = self._json("PUT", "/api/v1/records/SH202612160002", {"notes": "改已结清单"}, token=tok_s1)
        self.assertEqual(st, 403)
        # Sales1 CAN edit own unsettled record (SH202612150001)
        st, upd = self._json("PUT", "/api/v1/records/SH202612150001", {"notes": "业务员补充备注"}, token=tok_s1)
        self.assertEqual(st, 200)
        self.assertEqual(upd["record"]["notes"], "业务员补充备注")

        # Cost strategy redaction for sales1, yet calculation still works without exposing breakdown
        st, s_list = self._json("GET", "/api/v1/strategies", token=tok_s1)
        self.assertEqual(st, 200)
        self.assertTrue(all(s["cost_hidden"] is True and s["coeff"] is None for s in s_list["strategies"]))

        st, calc_s1 = self._json(
            "POST",
            "/api/v1/strategies/calculate",
            {"strategy_id": "ps_demo_au", "metal_grade": 2.2, "weight_kg": 10.0, "client_tier": "vip"},
            token=tok_s1,
        )
        self.assertEqual(st, 200)
        self.assertGreater(calc_s1["unit_price_per_kg"], 0)
        self.assertNotIn("breakdown", calc_s1)

        st, calc_b = self._json(
            "POST",
            "/api/v1/strategies/calculate",
            {"strategy_id": "ps_demo_au", "metal_grade": 2.2, "weight_kg": 10.0, "client_tier": "vip"},
            token=tok_b,
        )
        self.assertEqual(st, 200)
        self.assertIn("breakdown", calc_b)
        self.assertAlmostEqual(calc_s1["unit_price_per_kg"], calc_b["unit_price_per_kg"])

    def test_04_stores_users_and_dynamic_zones_cascade(self) -> None:
        tok = self._login("boss")["token"]

        # Create & update store
        st, cs = self._json("POST", "/api/v1/stores", {"name": "佛山南海分店", "address": "南海大道1号"}, token=tok)
        self.assertEqual(st, 201)
        store_id = cs["store"]["id"]
        st, us = self._json("PUT", f"/api/v1/stores/{store_id}", {"phone": "13900001111", "status": "active"}, token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(us["store"]["phone"], "13900001111")

        # Create new sales user with store-level view scope & export permission
        st, cu = self._json(
            "POST",
            "/api/v1/users",
            {
                "username": "sales3",
                "password": "initpwd",
                "display_name": "周敏",
                "role": "sales",
                "store_id": "st_demo_sz",
                "permissions": {"view_scope": "store", "can_export": True},
            },
            token=tok,
        )
        self.assertEqual(st, 201)
        uid3 = cu["user"]["id"]
        self.assertEqual(cu["user"]["permissions"]["view_scope"], "store")
        self.assertTrue(cu["user"]["permissions"]["can_export"])

        # Reset password & login as sales3
        st, _ = self._json("PUT", f"/api/v1/users/{uid3}", {"password": "newpwd99"}, token=tok)
        self.assertEqual(st, 200)
        s3 = self._login("sales3", "newpwd99")
        # sales3 has view_scope="store" on st_demo_sz, so sees all st_demo_sz records (boss + sales1)
        st, s3_recs = self._json("GET", "/api/v1/records", token=s3["token"])
        self.assertEqual(st, 200)
        self.assertTrue(all(r["store_id"] == "st_demo_sz" for r in s3_recs["records"]))
        self.assertGreaterEqual(len(s3_recs["records"]), 5)

        # Dynamic Zone: create -> create record -> rename cascade -> delete with reassign
        st, cz = self._json("POST", "/api/v1/zones", {"name": "临时特料", "subtitle": "测试货区", "color_index": 6}, token=tok)
        self.assertEqual(st, 201)
        zid = cz["zone"]["id"]

        st, rec = self._json(
            "POST",
            "/api/v1/records",
            {"item_name": "特料测试品", "zone": "临时特料", "weight_value": 5, "weight_unit": "kg", "unit_price_per_kg": 200},
            token=tok,
        )
        self.assertEqual(st, 201)
        rid = rec["record"]["id"]

        # Rename zone -> must cascade to record
        st, rz = self._json("PUT", f"/api/v1/zones/{zid}", {"name": "高品位特料"}, token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(rz["cascaded_records"], 1)

        st, recs_after = self._json("GET", f"/api/v1/records?{urlencode({'zone': '高品位特料'})}", token=tok)
        self.assertEqual(st, 200)
        self.assertTrue(any(r["id"] == rid for r in recs_after["records"]))

        # Delete without reassign_to must fail 400
        st, _ = self._json("DELETE", f"/api/v1/zones/{zid}", token=tok)
        self.assertEqual(st, 400)

        # Delete with reassign_to=分金料 succeeds and moves record
        st, dz = self._json("DELETE", f"/api/v1/zones/{zid}?{urlencode({'reassign_to': '分金料'})}", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(dz["reassigned_records"], 1)

        st, moved = self._json("GET", f"/api/v1/records?q={rid}", token=tok)
        self.assertEqual(moved["records"][0]["zone"], "分金料")

    def test_05_records_payments_and_debt_auto_recompute(self) -> None:
        tok = self._login("boss")["token"]

        # Create a 10,000 yuan record (weight in grams: 5000g = 5kg * 2000)
        st, cr = self._json(
            "POST",
            "/api/v1/records",
            {
                "store_id": "st_demo_sz",
                "receive_date": "2026-12-20",
                "due_date": "2026-12-22",
                "zone": "分金料",
                "item_name": "测试含金废料",
                "weight_value": 5000,
                "weight_unit": "g",
                "unit_price_per_kg": 2000,
                "client_name": "对账测试客户",
                "client_phone": "13800138000",
            },
            token=tok,
        )
        self.assertEqual(st, 201)
        rec = cr["record"]
        rid = rec["id"]
        self.assertAlmostEqual(rec["weight_kg"], 5.0)
        self.assertAlmostEqual(rec["amount"], 10000.0)
        self.assertAlmostEqual(rec["debt_amount"], 10000.0)
        self.assertEqual(rec["settle_status"], "未结算")

        # 1st payment: deposit 2000 -> 已付定金
        st, p1 = self._json(
            "POST",
            "/api/v1/payments",
            {"record_id": rid, "direction": "payable_out", "pay_type": "deposit", "amount": 2000, "pay_method": "微信转账"},
            token=tok,
        )
        self.assertEqual(st, 201)
        self.assertEqual(p1["record"]["settle_status"], "已付定金")
        self.assertAlmostEqual(p1["record"]["paid_amount"], 2000.0)
        self.assertAlmostEqual(p1["record"]["debt_amount"], 8000.0)

        # 2nd payment: installment 3000 -> 部分结款
        st, p2 = self._json(
            "POST",
            "/api/v1/payments",
            {"record_id": rid, "direction": "payable_out", "pay_type": "installment", "amount": 3000, "pay_method": "银行转账"},
            token=tok,
        )
        self.assertEqual(st, 201)
        self.assertEqual(p2["record"]["settle_status"], "部分结款")
        self.assertAlmostEqual(p2["record"]["paid_amount"], 5000.0)
        self.assertAlmostEqual(p2["record"]["debt_amount"], 5000.0)

        # 3rd payment: full remaining 5000 -> 已结清
        st, p3 = self._json(
            "POST",
            "/api/v1/payments",
            {"record_id": rid, "direction": "payable_out", "pay_type": "full", "amount": 5000, "pay_method": "银行转账"},
            token=tok,
        )
        self.assertEqual(st, 201)
        self.assertEqual(p3["record"]["settle_status"], "已结清")
        self.assertAlmostEqual(p3["record"]["debt_amount"], 0.0)

        # Undo 3rd payment -> rolls back to 部分结款 & debt=5000
        pid3 = p3["payment"]["id"]
        st, undo = self._json("DELETE", f"/api/v1/payments/{pid3}", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(undo["record"]["settle_status"], "部分结款")
        self.assertAlmostEqual(undo["record"]["paid_amount"], 5000.0)
        self.assertAlmostEqual(undo["record"]["debt_amount"], 5000.0)

        # Debts summary should include 对账测试客户 with debt=5000
        st, debts = self._json("GET", "/api/v1/debts/summary", token=tok)
        self.assertEqual(st, 200)
        matched = [c for c in debts["clients"] if c["client_name"] == "对账测试客户"]
        self.assertEqual(len(matched), 1)
        self.assertAlmostEqual(matched[0]["debt_amount"], 5000.0)

    def test_06_incremental_sync_push_pull_and_conflict(self) -> None:
        boss_tok = self._login("boss")["token"]
        sales1_tok = self._login("sales1")["token"]

        # Full pull for boss
        st, pull0 = self._json("GET", "/api/v1/sync/pull?since_version=0", token=boss_tok)
        self.assertEqual(st, 200)
        v0 = pull0["server_version"]
        self.assertGreater(v0, 0)
        self.assertEqual(len(pull0["records"]), 12)

        # Offline push: sales1 creates a new record + payment, and illegally tries to push a zone & delete a record
        st, push_s1 = self._json(
            "POST",
            "/api/v1/sync/push",
            {
                "zones": [{"id": "zn_illegal", "name": "越权货区"}],
                "records": [
                    {
                        "id": "OFFLINE_REC_001",
                        "receive_date": "2026-12-26",
                        "zone": "分金料",
                        "item_name": "离线称重金料",
                        "weight_value": 2.0,
                        "weight_unit": "kg",
                        "unit_price_per_kg": 1000.0,
                        "client_name": "离线客户",
                    },
                    {
                        "id": "SH202612150001",
                        "deleted": 1,
                        "client_version": 999,
                    },
                ],
                "payments": [
                    {
                        "id": "OFFLINE_PAY_001",
                        "record_id": "OFFLINE_REC_001",
                        "client_name": "离线客户",
                        "direction": "payable_out",
                        "pay_type": "deposit",
                        "amount": 500.0,
                        "pay_date": "2026-12-26",
                    }
                ],
            },
            token=sales1_tok,
        )
        self.assertEqual(st, 200)
        self.assertEqual(len(push_s1["applied"]), 2)
        self.assertEqual(len(push_s1["rejected"]), 2)

        # Boss pulls incrementally since v0 -> sees OFFLINE_REC_001 with updated paid_amount=500, settle_status=已付定金
        st, pull1 = self._json("GET", f"/api/v1/sync/pull?since_version={v0}", token=boss_tok)
        self.assertEqual(st, 200)
        rec_map = {r["id"]: r for r in pull1["records"]}
        self.assertIn("OFFLINE_REC_001", rec_map)
        self.assertAlmostEqual(rec_map["OFFLINE_REC_001"]["paid_amount"], 500.0)
        self.assertEqual(rec_map["OFFLINE_REC_001"]["settle_status"], "已付定金")
        server_ver_rec = rec_map["OFFLINE_REC_001"]["version"]

        # Simulate stale client pushing an older client_version -> must report version_conflict
        st, push_conflict = self._json(
            "POST",
            "/api/v1/sync/push",
            {
                "records": [
                    {
                        "id": "OFFLINE_REC_001",
                        "item_name": "过期离线覆盖",
                        "client_version": server_ver_rec - 1,
                    }
                ]
            },
            token=boss_tok,
        )
        self.assertEqual(st, 200)
        self.assertEqual(len(push_conflict["conflicts"]), 1)
        self.assertEqual(push_conflict["conflicts"][0]["reason"], "version_conflict")
        self.assertEqual(push_conflict["conflicts"][0]["server_data"]["item_name"], "离线称重金料")

    def test_07_legacy_xml_import_and_deduplication(self) -> None:
        tok = self._login("boss")["token"]

        st, imp1 = self._json(
            "POST",
            "/api/v1/records/import-legacy",
            {"xml_content": LEGACY_XML_SAMPLE, "store_id": "st_demo_sz"},
            token=tok,
        )
        self.assertEqual(st, 200)
        self.assertEqual(imp1["imported_records"], 2)
        self.assertEqual(imp1["skipped_duplicates"], 0)
        self.assertEqual(imp1["imported_zones"], 1)

        # Verify settled legacy record was marked 已结清 with paid=600, debt=0
        st, recs = self._json("GET", "/api/v1/records?q=LEGACY2025010101", token=tok)
        self.assertEqual(recs["total"], 1)
        self.assertEqual(recs["records"][0]["settle_status"], "已结清")
        self.assertAlmostEqual(recs["records"][0]["weight_kg"], 0.5)
        self.assertAlmostEqual(recs["records"][0]["paid_amount"], 600.0)
        self.assertAlmostEqual(recs["records"][0]["debt_amount"], 0.0)

        # Re-importing the exact same XML must skip duplicates cleanly
        st, imp2 = self._json(
            "POST",
            "/api/v1/records/import-legacy",
            {"xml_content": LEGACY_XML_SAMPLE, "store_id": "st_demo_sz"},
            token=tok,
        )
        self.assertEqual(st, 200)
        self.assertEqual(imp2["imported_records"], 0)
        self.assertEqual(imp2["skipped_duplicates"], 2)

    def test_08_reports_summary_csv_and_multisheet_xls_export(self) -> None:
        tok = self._login("boss")["token"]

        st, summary = self._json("GET", "/api/v1/reports/summary", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(summary["overview"]["record_count"], 12)
        self.assertGreater(summary["overview"]["total_amount"], 0)
        self.assertAlmostEqual(summary["overview"]["total_collection"], 268000.0)
        self.assertEqual(len(summary["by_store"]), 3)
        self.assertEqual(len(summary["by_zone"]), 4)
        self.assertGreater(len(summary["daily_trend"]), 0)
        self.assertGreater(len(summary["top_debt_clients"]), 0)

        # CSV export with UTF-8 BOM
        st, hdrs, csv_bytes = self._request("GET", "/api/v1/reports/export?format=csv", token=tok)
        self.assertEqual(st, 200)
        self.assertTrue(csv_bytes.startswith(b"\xef\xbb\xbf"))
        self.assertIn("text/csv", hdrs.get("Content-Type", ""))
        rows = list(csv.reader(io.StringIO(csv_bytes.decode("utf-8-sig"))))
        self.assertEqual(len(rows), 13)  # 1 header + 12 demo records
        self.assertEqual(rows[0][0], "单号")

        # Multi-sheet Excel SpreadsheetML (.xls) export
        st, hdrs, xls_bytes = self._request("GET", "/api/v1/reports/export?format=xls", token=tok)
        self.assertEqual(st, 200)
        self.assertIn("ms-excel", hdrs.get("Content-Type", ""))
        root = ET.fromstring(xls_bytes.decode("utf-8"))
        ns = {"ss": "urn:schemas-microsoft-com:office:spreadsheet"}
        worksheets = root.findall("ss:Worksheet", ns)
        sheet_names = [ws.attrib["{urn:schemas-microsoft-com:office:spreadsheet}Name"] for ws in worksheets]
        self.assertEqual(sheet_names, ["收货明细", "收付款流水", "客户欠款对账", "门店汇总"])

    def test_09_strategy_crud_disabled_user_and_live_snapshot_validation(self) -> None:
        tok = self._login("boss")["token"]

        # Create, update, calculate, and delete a direct_discount strategy
        st, cs = self._json(
            "POST",
            "/api/v1/strategies",
            {
                "name": "纯铜直折策略",
                "metal_symbol": "CU0",
                "zone_name": "下炉料",
                "calc_mode": "direct_discount",
                "coeff": 0.92,
                "process_fee_per_kg": 2.0,
                "floor_price_per_kg": 50.0,
                "vip_bonus_pct": 1.0,
            },
            token=tok,
        )
        self.assertEqual(st, 201)
        sid = cs["strategy"]["id"]

        st, us = self._json("PUT", f"/api/v1/strategies/{sid}", {"coeff": 0.93}, token=tok)
        self.assertEqual(st, 200)
        self.assertAlmostEqual(us["strategy"]["coeff"], 0.93)

        st, calc = self._json(
            "POST",
            "/api/v1/strategies/calculate",
            {"strategy_id": sid, "weight_kg": 100.0, "client_tier": "normal"},
            token=tok,
        )
        self.assertEqual(st, 200)
        self.assertGreater(calc["unit_price_per_kg"], 50.0)

        st, ds = self._json("DELETE", f"/api/v1/strategies/{sid}", token=tok)
        self.assertEqual(st, 200)
        self.assertEqual(ds["deleted_id"], sid)

        # Disable sales2 -> login must fail with 403
        st, ulist = self._json("GET", "/api/v1/users", token=tok)
        sales2_row = [u for u in ulist["users"] if u["username"] == "sales2"][0]
        st, _ = self._json("PUT", f"/api/v1/users/{sales2_row['id']}", {"status": "disabled"}, token=tok)
        self.assertEqual(st, 200)
        st, _ = self._json(
            "POST",
            "/api/v1/auth/login",
            {"company_code": "DEMO2026", "username": "sales2", "password": "123456"},
        )
        self.assertEqual(st, 403)

        # Verify generated live snapshot file web/data/market_quotes.json exists and has all 4 metals + 30d K-lines
        live_snap = os.path.normpath(os.path.join(BACKEND_DIR, "..", "web", "data", "market_quotes.json"))
        self.assertTrue(os.path.isfile(live_snap), f"Missing live snapshot at {live_snap}")
        with open(live_snap, "r", encoding="utf-8") as f:
            snap_data = json.load(f)
        self.assertEqual([q["symbol"] for q in snap_data["quotes"]], ["AU0", "AG0", "CU0", "PD0"])
        for q in snap_data["quotes"]:
            self.assertGreater(q["price"], 0)
            self.assertGreaterEqual(len(q.get("history", [])), 20)


if __name__ == "__main__":
    unittest.main(verbosity=2)
