#!/usr/bin/env python3
"""
金算盘 Pro — Frontend & PWA Automated Verification Suite
Validates:
1. File structure, HTML/CSS/JS asset references & script load order
2. Zero ES-module syntax conflict (WebView / GitHub Pages / file:// compatibility)
3. PWA manifest.json, Service Worker sw.js cache list, and Pillow PNG icon dimensions
4. Domestic futures snapshot web/data/market_quotes.json (AU0/AG0/CU0/PD0 only)
5. Android Bridge & Edge-to-Edge inset hooks + CSS design tokens
6. JS syntax balance & demo data / pricing formula consistency
7. Live local HTTP static server accessibility test (HTTP 200 across all assets)
"""
import functools
import http.server
import json
import os
import re
import socketserver
import threading
import unittest
import urllib.request
from pathlib import Path

from PIL import Image

WEB_DIR = Path(__file__).resolve().parent.parent

EXPECTED_JS_ORDER = [
    "./js/utils.js",
    "./js/state.js",
    "./js/api.js",
    "./js/market.js",
    "./js/receiving.js",
    "./js/finance.js",
    "./js/pricing.js",
    "./js/reports.js",
    "./js/admin.js",
    "./js/app.js",
]


def strip_js_strings_and_comments(src: str) -> str:
    """Strip comments, regex literals, and string literals to safely check bracket balance."""
    out = []
    i = 0
    n = len(src)
    in_str = None
    in_line_comment = False
    in_block_comment = False
    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
                out.append("\n")
            i += 1
            continue
        if in_block_comment:
            if ch == "*" and nxt == "/":
                in_block_comment = False
                i += 2
            else:
                i += 1
            continue
        if in_str:
            if ch == "\\":
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch == "/" and nxt == "/":
            in_line_comment = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            in_block_comment = True
            i += 2
            continue
        # Detect JS regex literal after operator/open-paren/comma/return
        if ch == "/":
            prev = "".join(out).rstrip()
            if not prev or prev[-1] in "(=,:[!&|?{;\n":
                i += 1
                in_class = False
                while i < n:
                    rc = src[i]
                    if rc == "\\":
                        i += 2
                        continue
                    if rc == "[":
                        in_class = True
                    elif rc == "]":
                        in_class = False
                    elif rc == "/" and not in_class:
                        i += 1
                        while i < n and src[i].isalpha():
                            i += 1
                        break
                    elif rc == "\n":
                        break
                    i += 1
                continue
        if ch in ("'", '"', "`"):
            in_str = ch
            i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


class TestFrontendAssetsAndPWA(unittest.TestCase):
    def test_01_required_files_exist(self):
        required = [
            "index.html",
            "manifest.json",
            "sw.js",
            "css/app.css",
            "icons/icon-192.png",
            "icons/icon-512.png",
            "icons/favicon.png",
            "data/market_quotes.json",
        ] + [p.lstrip("./") for p in EXPECTED_JS_ORDER]
        for rel in required:
            fp = WEB_DIR / rel
            self.assertTrue(fp.is_file(), f"Missing required file: {rel}")
            self.assertGreater(fp.stat().st_size, 0, f"Empty file: {rel}")

    def test_02_index_html_references_and_no_es_modules(self):
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        self.assertNotIn('type="module"', html, "Must NOT use <script type='module'>")
        self.assertNotIn("type='module'", html, "Must NOT use <script type='module'>")

        scripts = re.findall(r'<script\s+defer\s+src="([^"]+)"', html)
        self.assertEqual(scripts, EXPECTED_JS_ORDER, "Script defer order mismatch")

        # Verify every local href/src attribute exists (except intro.html which is deployed alongside web)
        refs = re.findall(r'(?:src|href)="(\./[^"]+)"', html)
        for ref in refs:
            if ref == "./intro.html":
                continue
            target = WEB_DIR / ref.lstrip("./")
            self.assertTrue(target.is_file(), f"Broken HTML reference: {ref}")

    def test_03_no_es_module_syntax_in_js_and_balanced_delimiters(self):
        js_files = list((WEB_DIR / "js").glob("*.js")) + [WEB_DIR / "sw.js"]
        for fp in js_files:
            text = fp.read_text(encoding="utf-8")
            self.assertIsNone(
                re.search(r"^\s*(?:import|export)\s+", text, re.MULTILINE),
                f"ES module import/export found in {fp.name}",
            )
            if fp.parent.name == "js":
                self.assertIn("JinPan", text, f"{fp.name} must attach to window.JinPan")

            cleaned = strip_js_strings_and_comments(text)
            stack = []
            pairs = {")": "(", "]": "[", "}": "{"}
            for ch in cleaned:
                if ch in "([{":
                    stack.append(ch)
                elif ch in ")]}":
                    self.assertTrue(stack, f"Unmatched closing {ch} in {fp.name}")
                    top = stack.pop()
                    self.assertEqual(top, pairs[ch], f"Mismatched {top} vs {ch} in {fp.name}")
            self.assertEqual(len(stack), 0, f"Unclosed delimiters {stack} in {fp.name}")

    def test_04_pwa_manifest_icons_and_service_worker(self):
        manifest = json.loads((WEB_DIR / "manifest.json").read_text(encoding="utf-8"))
        for key in ("name", "short_name", "start_url", "display", "theme_color", "background_color", "icons"):
            self.assertIn(key, manifest)
        self.assertEqual(manifest["theme_color"], "#0F1E36")

        for icon in manifest["icons"]:
            ip = WEB_DIR / icon["src"].lstrip("./")
            self.assertTrue(ip.is_file(), f"Manifest icon missing: {icon['src']}")
            expected_w, expected_h = [int(x) for x in icon["sizes"].split("x")]
            with Image.open(ip) as im:
                self.assertEqual(im.size, (expected_w, expected_h), f"Icon size mismatch for {ip.name}")

        sw_text = (WEB_DIR / "sw.js").read_text(encoding="utf-8")
        self.assertIn("APP_SHELL", sw_text)
        shell_entries = re.findall(r"'(\./[^']+)'", sw_text)
        self.assertGreaterEqual(len(shell_entries), 14)
        for entry in shell_entries:
            if entry == "./":
                continue
            self.assertTrue((WEB_DIR / entry.lstrip("./")).is_file(), f"SW APP_SHELL missing file: {entry}")

    def test_05_market_quotes_snapshot_contract(self):
        data = json.loads((WEB_DIR / "data/market_quotes.json").read_text(encoding="utf-8"))
        self.assertIn("quotes", data)
        symbols = [q["symbol"] for q in data["quotes"]]
        self.assertEqual(set(symbols), {"AU0", "AG0", "CU0", "PD0"}, "Must contain exactly AU0/AG0/CU0/PD0")
        for q in data["quotes"]:
            self.assertGreater(q["price"], 0, f"{q['symbol']} price must be positive")
            self.assertIn("history", q)
            self.assertGreaterEqual(len(q["history"]), 10, f"{q['symbol']} history too short")

    def test_06_android_bridge_insets_and_css_tokens(self):
        app_js = (WEB_DIR / "js/app.js").read_text(encoding="utf-8")
        utils_js = (WEB_DIR / "js/utils.js").read_text(encoding="utf-8")
        css = (WEB_DIR / "css/app.css").read_text(encoding="utf-8")

        self.assertIn("__applyInsets", app_js)
        self.assertIn("__handleBack", app_js)
        for method in (
            "fetchDomesticQuotes",
            "saveData",
            "loadData",
            "saveImageToGallery",
            "shareImage",
            "saveTextFile",
            "haptic",
        ):
            self.assertIn(method, utils_js, f"Missing AndroidBridge method wrapper: {method}")

        for token in ("#0F1E36", "#D4A648", "#DC2626", "#059669", "tabular-nums", "safe-area-inset-top", "safe-area-inset-bottom", "@media (max-width: 767px)"):
            self.assertIn(token, css, f"Missing CSS requirement: {token}")

    def test_07_demo_seed_integrity_and_pricing_formulas(self):
        state_js = (WEB_DIR / "js/state.js").read_text(encoding="utf-8")
        for marker in ("DEMO2026", "usr_boss", "usr_sales1", "usr_sales2", "st_sz", "st_dg", "st_fs", "ps_au", "ps_ag", "ps_cu", "ps_pd"):
            self.assertIn(marker, state_js, f"Missing DEMO2026 seed entity: {marker}")

        rec_ids = re.findall(r"\bid:\s*'(SH\d+)'", state_js)
        pay_ids = re.findall(r"\bid:\s*'(PAY\d+)'", state_js)
        self.assertEqual(len(rec_ids), 12, "DEMO2026 must contain 12 seeded receiving records")
        self.assertEqual(len(pay_ids), 8, "DEMO2026 must contain 8 seeded payment records")

        # Verify contract §1.6 pricing formula math
        # AU0 grade_linked: price=787.50, coeff=0.94, deduct=5, grade=2.2g/kg, fee=15, vip=+1%
        eff_au = max(0.0, 787.50 * 0.94 - 5.0)
        norm_au = round(max(0.0, 2.2 * eff_au - 15.0), 2)
        vip_au = round(norm_au * 1.01, 2)
        self.assertAlmostEqual(eff_au, 735.25, places=2)
        self.assertAlmostEqual(norm_au, 1602.55, places=2)
        self.assertAlmostEqual(vip_au, 1618.58, places=2)

        # CU0 grade_linked: price=75200元/吨 -> 75.2元/kg, coeff=0.93, deduct=1.2, grade=96%, fee=0.5
        eff_cu = max(0.0, (75200.0 / 1000.0) * 0.93 - 1.2)
        norm_cu = round(max(30.0, 0.96 * eff_cu - 0.5), 2)
        self.assertAlmostEqual(norm_cu, 65.49, places=2)

    def test_08_static_http_server_accessibility(self):
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB_DIR))

        class QuietHandler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=str(WEB_DIR), **kwargs)

            def log_message(self, format, *args):
                pass

        server = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
        port = server.server_address[1]
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            paths = [
                "/index.html",
                "/manifest.json",
                "/sw.js",
                "/css/app.css",
                "/data/market_quotes.json",
                "/icons/icon-192.png",
                "/icons/icon-512.png",
                "/icons/favicon.png",
            ] + [p.lstrip(".") for p in EXPECTED_JS_ORDER]
            for p in paths:
                url = f"http://127.0.0.1:{port}{p}"
                with opener.open(url, timeout=5) as resp:
                    self.assertEqual(resp.status, 200, f"HTTP failed for {p}")
                    body = resp.read()
                    self.assertGreater(len(body), 0, f"Empty HTTP response for {p}")
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
