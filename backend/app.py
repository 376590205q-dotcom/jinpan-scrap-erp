"""PreciousMetalERP v3.0 REST API server built on stdlib ThreadingHTTPServer."""

import json
import mimetypes
import os
import sqlite3
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, quote, unquote, urlparse

# Ensure sibling modules resolve cleanly regardless of cwd
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from auth import (
    BOSS_PERMISSIONS,
    can_edit_record,
    can_view_record,
    create_token,
    effective_permissions,
    extract_bearer_token,
    hash_password,
    is_boss,
    normalize_permissions,
    sanitize_user,
    verify_password,
    verify_token,
)
from db import (
    create_default_strategies,
    create_default_zones,
    current_version,
    db_session,
    gen_id,
    gen_invite_code,
    gen_payment_id,
    gen_record_id,
    init_db,
    next_version,
    normalize_weight_kg,
    recompute_record_payment_state,
    today_cn_str,
    utc_now_iso,
)
from legacy_import import import_legacy_xml
from market import MarketService
from pricing import calculate_price, sanitize_strategy_for_user
from reports import (
    build_debts_summary,
    build_summary,
    export_csv_bytes,
    export_excel_xls_bytes,
    fetch_scoped_payments,
    fetch_scoped_records,
    get_store_name_map,
)

APP_VERSION = "3.0.0"
PROJECT_ROOT = os.path.normpath(os.path.join(BACKEND_DIR, ".."))
WEB_DIR = os.path.join(PROJECT_ROOT, "web")
PROMO_DIR = os.path.join(PROJECT_ROOT, "promo")

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/svg+xml", ".svg")


class APIError(Exception):
    def __init__(self, status: int, message: str, extra: Optional[Dict[str, Any]] = None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.extra = extra or {}


class ERPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(
        self,
        server_address: Tuple[str, int],
        db_path: str,
        jwt_secret: Optional[str] = None,
        market_service: Optional[MarketService] = None,
        web_dir: str = WEB_DIR,
        promo_dir: str = PROMO_DIR,
    ) -> None:
        self.db_path = db_path
        self.jwt_secret = jwt_secret
        self.market_service = market_service or MarketService()
        self.web_dir = web_dir
        self.promo_dir = promo_dir
        super().__init__(server_address, ERPRequestHandler)


class ERPRequestHandler(BaseHTTPRequestHandler):
    server: ERPServer
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("ERP_QUIET_LOGS") == "1":
            return
        super().log_message(format, *args)

    # ---- HTTP response helpers ----

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type, X-Requested-With",
        )
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(
        self,
        status: int,
        content: bytes,
        content_type: str,
        filename: Optional[str] = None,
        cache_control: str = "no-store",
    ) -> None:
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", cache_control)
        if filename:
            encoded = quote(filename)
            self.send_header(
                "Content-Disposition",
                f"attachment; filename=\"export\"; filename*=UTF-8''{encoded}",
            )
        self.end_headers()
        self.wfile.write(content)

    def _read_body_bytes(self, max_bytes: int = 16 * 1024 * 1024) -> bytes:
        length_str = self.headers.get("Content-Length")
        if not length_str:
            return b""
        try:
            length = int(length_str)
        except ValueError:
            raise APIError(400, "Invalid Content-Length header")
        if length < 0 or length > max_bytes:
            raise APIError(413, "Request payload too large")
        return self.rfile.read(length) if length > 0 else b""

    def _read_json(self) -> Dict[str, Any]:
        raw = self._read_body_bytes()
        if not raw:
            return {}
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise APIError(400, f"JSON 解析失败: {exc}") from exc
        if not isinstance(parsed, dict):
            raise APIError(400, "请求体必须是 JSON 对象")
        return parsed

    def _query_param(self, qs: Dict[str, List[str]], key: str, default: str = "") -> str:
        vals = qs.get(key)
        if not vals:
            return default
        return vals[0].strip()

    # ---- Auth middleware ----

    def _require_auth(self, conn: sqlite3.Connection) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        token = extract_bearer_token(self.headers.get("Authorization"))
        if not token:
            raise APIError(401, "未提供登录凭证，请先登录")
        payload = verify_token(token, secret=self.server.jwt_secret)
        if not payload:
            raise APIError(401, "登录凭证无效或已过期，请重新登录")

        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ? AND tenant_id = ? AND deleted = 0",
            (payload["sub"], payload["tid"]),
        ).fetchone()
        if not user_row:
            raise APIError(401, "账号不存在或已被移除")
        if user_row["status"] != "active":
            raise APIError(403, "账号已被停用，请联系管理员")

        tenant_row = conn.execute(
            "SELECT * FROM tenants WHERE id = ?", (payload["tid"],)
        ).fetchone()
        if not tenant_row:
            raise APIError(401, "所属企业不存在")

        return sanitize_user(user_row), dict(tenant_row)

    def _require_boss(self, user: Dict[str, Any]) -> None:
        if not is_boss(user):
            raise APIError(403, "权限不足：仅老板/管理员可执行此操作")

    # ---- HTTP verb dispatch ----

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query, keep_blank_values=True)

        if not path.startswith("/api/"):
            if method == "GET":
                self._serve_static(path)
            else:
                self._send_json(405, {"error": "Method not allowed"})
            return

        try:
            self._route_api(method, path, qs)
        except APIError as err:
            payload = {"error": err.message, "code": err.status}
            payload.update(err.extra)
            self._send_json(err.status, payload)
        except ValueError as err:
            self._send_json(400, {"error": str(err), "code": 400})
        except sqlite3.IntegrityError as err:
            self._send_json(409, {"error": f"数据冲突: {err}", "code": 409})
        except Exception as exc:
            self._send_json(500, {"error": f"服务器内部错误: {exc}", "code": 500})

    # ---- Static file serving ----

    def _serve_static(self, path: str) -> None:
        if path in ("/promo", "/promo/"):
            base_dir = self.server.promo_dir
            rel_path = "intro.html"
        elif path.startswith("/promo/"):
            base_dir = self.server.promo_dir
            rel_path = path[len("/promo/") :].lstrip("/")
        else:
            base_dir = self.server.web_dir
            rel_path = "index.html" if path in ("", "/") else path.lstrip("/")

        base_real = os.path.realpath(base_dir)
        target_real = os.path.realpath(os.path.join(base_real, rel_path))
        if not (target_real == base_real or target_real.startswith(base_real + os.sep)):
            self._send_json(403, {"error": "Forbidden"})
            return
        if os.path.isdir(target_real):
            target_real = os.path.join(target_real, "index.html")
        if not os.path.isfile(target_real):
            self._send_json(404, {"error": "File not found", "path": path})
            return

        ctype, _ = mimetypes.guess_type(target_real)
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype = f"{ctype}; charset=utf-8"
        with open(target_real, "rb") as f:
            data = f.read()
        cache = "no-cache" if target_real.endswith((".html", ".json")) else "public, max-age=300"
        self._send_bytes(200, data, ctype, cache_control=cache)

    # ---- API router ----

    def _route_api(self, method: str, path: str, qs: Dict[str, List[str]]) -> None:
        clean_path = path.rstrip("/") or "/"
        parts = [p for p in clean_path.split("/") if p]
        # Expect prefix /api/v1/...
        if len(parts) < 3 or parts[0] != "api" or parts[1] != "v1":
            raise APIError(404, f"未知接口路径: {path}")

        res = parts[2]
        sub = parts[3] if len(parts) >= 4 else None
        extra = parts[4:] if len(parts) >= 5 else []

        # 1. Health
        if res == "health" and sub is None and method == "GET":
            self._handle_health()
            return

        # 2. Auth
        if res == "auth":
            if sub == "register" and method == "POST":
                self._handle_register()
                return
            if sub == "login" and method == "POST":
                self._handle_login()
                return
            if sub == "me" and method == "GET":
                self._handle_me()
                return
            raise APIError(404, f"未知鉴权接口: {path}")

        # 3. Tenant
        if res == "tenant" and sub is None and method == "PUT":
            self._handle_update_tenant()
            return

        # 4. Market quotes (public)
        if res == "market" and sub == "quotes" and method == "GET":
            refresh = self._query_param(qs, "refresh", "0") in ("1", "true", "yes")
            payload = self.server.market_service.get_quotes(force_refresh=refresh)
            self._send_json(200, payload)
            return

        # 5. Stores
        if res == "stores":
            if sub is None and method == "GET":
                self._handle_list_stores()
                return
            if sub is None and method == "POST":
                self._handle_create_store()
                return
            if sub is not None and not extra and method == "PUT":
                self._handle_update_store(sub)
                return
            raise APIError(404, f"未知门店接口: {path}")

        # 6. Users
        if res == "users":
            if sub is None and method == "GET":
                self._handle_list_users()
                return
            if sub is None and method == "POST":
                self._handle_create_user()
                return
            if sub is not None and not extra and method == "PUT":
                self._handle_update_user(sub)
                return
            raise APIError(404, f"未知员工接口: {path}")

        # 7. Zones
        if res == "zones":
            if sub is None and method == "GET":
                self._handle_list_zones()
                return
            if sub is None and method == "POST":
                self._handle_create_zone()
                return
            if sub is not None and not extra and method == "PUT":
                self._handle_update_zone(sub)
                return
            if sub is not None and not extra and method == "DELETE":
                self._handle_delete_zone(sub, qs)
                return
            raise APIError(404, f"未知货区接口: {path}")

        # 8. Pricing strategies
        if res == "strategies":
            if sub is None and method == "GET":
                self._handle_list_strategies()
                return
            if sub is None and method == "POST":
                self._handle_create_strategy()
                return
            if sub == "calculate" and method == "POST":
                self._handle_calculate_strategy()
                return
            if sub is not None and not extra and method == "PUT":
                self._handle_update_strategy(sub)
                return
            if sub is not None and not extra and method == "DELETE":
                self._handle_delete_strategy(sub)
                return
            raise APIError(404, f"未知价格策略接口: {path}")

        # 9. Records
        if res == "records":
            if sub is None and method == "GET":
                self._handle_list_records(qs)
                return
            if sub is None and method == "POST":
                self._handle_create_record()
                return
            if sub == "import-legacy" and method == "POST":
                self._handle_import_legacy()
                return
            if sub is not None and not extra and method == "PUT":
                self._handle_update_record(sub)
                return
            if sub is not None and not extra and method == "DELETE":
                self._handle_delete_record(sub)
                return
            raise APIError(404, f"未知收货台账接口: {path}")

        # 10. Payments
        if res == "payments":
            if sub is None and method == "GET":
                self._handle_list_payments(qs)
                return
            if sub is None and method == "POST":
                self._handle_create_payment()
                return
            if sub is not None and not extra and method == "DELETE":
                self._handle_delete_payment(sub)
                return
            raise APIError(404, f"未知收付款接口: {path}")

        # 11. Debts summary
        if res == "debts" and sub == "summary" and method == "GET":
            self._handle_debts_summary(qs)
            return

        # 12. Incremental Sync
        if res == "sync":
            if sub == "pull" and method == "GET":
                self._handle_sync_pull(qs)
                return
            if sub == "push" and method == "POST":
                self._handle_sync_push()
                return
            raise APIError(404, f"未知同步接口: {path}")

        # 13. Reports & Export
        if res == "reports":
            if sub == "summary" and method == "GET":
                self._handle_report_summary(qs)
                return
            if sub == "export" and method == "GET":
                self._handle_report_export(qs)
                return
            raise APIError(404, f"未知报表接口: {path}")

        raise APIError(404, f"未知接口: {path}")

    # =========================================================================
    # Endpoint Implementations
    # =========================================================================

    def _handle_health(self) -> None:
        with db_session(self.server.db_path) as conn:
            cnt = conn.execute("SELECT COUNT(*) AS c FROM tenants").fetchone()["c"]
        self._send_json(
            200,
            {
                "status": "ok",
                "version": APP_VERSION,
                "time": utc_now_iso(),
                "db_ok": True,
                "tenant_count": int(cnt),
            },
        )

    def _handle_register(self) -> None:
        body = self._read_json()
        company_name = (body.get("company_name") or "").strip()
        username = (body.get("username") or "").strip()
        password = str(body.get("password") or "")
        display_name = (body.get("display_name") or username or "老板").strip()
        phone = (body.get("phone") or body.get("contact_phone") or "").strip()
        store_name = (body.get("store_name") or f"{company_name}总店").strip()
        store_address = (body.get("store_address") or "").strip()
        requested_code = (body.get("invite_code") or body.get("company_code") or "").strip().upper()

        if not company_name:
            raise APIError(400, "请输入企业名称 (company_name)")
        if not username:
            raise APIError(400, "请输入老板登录账号 (username)")
        if len(password) < 4:
            raise APIError(400, "密码长度至少为 4 位")

        now = utc_now_iso()
        with db_session(self.server.db_path, write=True) as conn:
            if requested_code:
                dup_code = conn.execute(
                    "SELECT 1 FROM tenants WHERE invite_code = ?", (requested_code,)
                ).fetchone()
                if dup_code:
                    raise APIError(409, f"企业代码 {requested_code} 已被占用")
                invite_code = requested_code
            else:
                invite_code = gen_invite_code(conn)

            tid = gen_id("ten")
            receipt_title = (body.get("receipt_title") or "贵金属废料收货入库凭证").strip()
            receipt_footer = (
                body.get("receipt_footer")
                or f"{company_name} | 联系电话：{phone or '待完善'} | 持光谱仪上门 · 当场结款"
            ).strip()

            conn.execute(
                """
                INSERT INTO tenants (
                    id, company_name, receipt_title, receipt_footer, contact_phone,
                    invite_code, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (tid, company_name, receipt_title, receipt_footer, phone, invite_code, now, now),
            )
            conn.execute("INSERT INTO sync_seq (tenant_id, seq) VALUES (?, 0)", (tid,))

            sid = gen_id("st")
            sver = next_version(conn, tid)
            conn.execute(
                """
                INSERT INTO stores (id, tenant_id, name, address, phone, status, version, updated_at, deleted)
                VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 0)
                """,
                (sid, tid, store_name, store_address, phone, sver, now),
            )

            uid = gen_id("usr")
            uver = next_version(conn, tid)
            conn.execute(
                """
                INSERT INTO users (
                    id, tenant_id, store_id, username, password_hash, display_name, phone,
                    role, permissions_json, status, version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'boss', ?, 'active', ?, ?, ?, 0)
                """,
                (
                    uid,
                    tid,
                    sid,
                    username,
                    hash_password(password),
                    display_name,
                    phone,
                    json.dumps(BOSS_PERMISSIONS, ensure_ascii=False),
                    uver,
                    now,
                    now,
                ),
            )

            zones = create_default_zones(conn, tid, include_extra_demo_zone=False)
            strategies = create_default_strategies(conn, tid, demo_mode=False)

            tenant = dict(conn.execute("SELECT * FROM tenants WHERE id = ?", (tid,)).fetchone())
            user = sanitize_user(conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone())
            stores = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM stores WHERE tenant_id = ? AND deleted = 0", (tid,)
                ).fetchall()
            ]

        token = create_token(user, secret=self.server.jwt_secret)
        self._send_json(
            201,
            {
                "token": token,
                "user": user,
                "tenant": tenant,
                "stores": stores,
                "zones": zones,
                "strategies": strategies,
            },
        )

    def _handle_login(self) -> None:
        body = self._read_json()
        username = (body.get("username") or "").strip()
        password = str(body.get("password") or "")
        company_code = (
            body.get("company_code") or body.get("invite_code") or "DEMO2026"
        ).strip().upper()

        if not username or not password:
            raise APIError(400, "请输入账号和密码")

        with db_session(self.server.db_path) as conn:
            tenant_row = conn.execute(
                "SELECT * FROM tenants WHERE UPPER(invite_code) = ?", (company_code,)
            ).fetchone()
            if not tenant_row:
                raise APIError(401, f"企业代码 {company_code} 不存在")

            user_row = conn.execute(
                "SELECT * FROM users WHERE tenant_id = ? AND username = ? AND deleted = 0",
                (tenant_row["id"], username),
            ).fetchone()
            if not user_row or not verify_password(password, user_row["password_hash"]):
                raise APIError(401, "账号或密码错误")
            if user_row["status"] != "active":
                raise APIError(403, "账号已被停用，请联系老板管理员")

            user = sanitize_user(user_row)
            tenant = dict(tenant_row)
            stores = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC",
                    (tenant["id"],),
                ).fetchall()
            ]

        token = create_token(user, secret=self.server.jwt_secret)
        self._send_json(
            200,
            {
                "token": token,
                "user": user,
                "tenant": tenant,
                "stores": stores,
            },
        )

    def _handle_me(self) -> None:
        with db_session(self.server.db_path) as conn:
            user, tenant = self._require_auth(conn)
            stores = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC",
                    (tenant["id"],),
                ).fetchall()
            ]
        self._send_json(200, {"user": user, "tenant": tenant, "stores": stores})

    def _handle_update_tenant(self) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, tenant = self._require_auth(conn)
            self._require_boss(user)
            company_name = (body.get("company_name") or tenant["company_name"]).strip()
            receipt_title = (body.get("receipt_title") or tenant["receipt_title"]).strip()
            receipt_footer = (body.get("receipt_footer") or tenant["receipt_footer"]).strip()
            contact_phone = (
                body.get("contact_phone")
                if "contact_phone" in body
                else tenant["contact_phone"]
            )
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE tenants
                SET company_name = ?, receipt_title = ?, receipt_footer = ?,
                    contact_phone = ?, updated_at = ?
                WHERE id = ?
                """,
                (company_name, receipt_title, receipt_footer, str(contact_phone or "").strip(), now, tenant["id"]),
            )
            updated = dict(
                conn.execute("SELECT * FROM tenants WHERE id = ?", (tenant["id"],)).fetchone()
            )
        self._send_json(200, {"tenant": updated})

    # ---- Stores ----

    def _handle_list_stores(self) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            rows = conn.execute(
                "SELECT * FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC",
                (user["tenant_id"],),
            ).fetchall()
        self._send_json(200, {"stores": [dict(r) for r in rows]})

    def _handle_create_store(self) -> None:
        body = self._read_json()
        name = (body.get("name") or "").strip()
        if not name:
            raise APIError(400, "门店名称不能为空")
        address = (body.get("address") or "").strip()
        phone = (body.get("phone") or "").strip()
        status = (body.get("status") or "active").strip()
        now = utc_now_iso()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            sid = gen_id("st")
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                INSERT INTO stores (id, tenant_id, name, address, phone, status, version, updated_at, deleted)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (sid, user["tenant_id"], name, address, phone, status, ver, now),
            )
            store = dict(conn.execute("SELECT * FROM stores WHERE id = ?", (sid,)).fetchone())
        self._send_json(201, {"store": store})

    def _handle_update_store(self, store_id: str) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM stores WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (store_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "门店不存在")

            name = (body.get("name") if "name" in body else row["name"]).strip()
            if not name:
                raise APIError(400, "门店名称不能为空")
            address = (body.get("address") if "address" in body else row["address"]).strip()
            phone = (body.get("phone") if "phone" in body else row["phone"]).strip()
            status = (body.get("status") if "status" in body else row["status"]).strip()
            if status not in ("active", "disabled"):
                raise APIError(400, "门店状态仅支持 active 或 disabled")

            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE stores SET name=?, address=?, phone=?, status=?, version=?, updated_at=?
                WHERE id = ? AND tenant_id = ?
                """,
                (name, address, phone, status, ver, now, store_id, user["tenant_id"]),
            )
            store = dict(conn.execute("SELECT * FROM stores WHERE id = ?", (store_id,)).fetchone())
        self._send_json(200, {"store": store})

    # ---- Users ----

    def _handle_list_users(self) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            rows = conn.execute(
                "SELECT * FROM users WHERE tenant_id = ? AND deleted = 0 ORDER BY role ASC, username ASC",
                (user["tenant_id"],),
            ).fetchall()
        self._send_json(200, {"users": [sanitize_user(r) for r in rows]})

    def _handle_create_user(self) -> None:
        body = self._read_json()
        username = (body.get("username") or "").strip()
        password = str(body.get("password") or "")
        display_name = (body.get("display_name") or username).strip()
        phone = (body.get("phone") or "").strip()
        role = (body.get("role") or "sales").strip()
        store_id = (body.get("store_id") or "").strip()
        status = (body.get("status") or "active").strip()

        if not username:
            raise APIError(400, "员工登录账号不能为空")
        if len(password) < 4:
            raise APIError(400, "初始密码长度至少 4 位")
        if role not in ("boss", "sales"):
            raise APIError(400, "角色仅支持 boss 或 sales")

        perms = normalize_permissions(role, body.get("permissions"))
        now = utc_now_iso()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            dup = conn.execute(
                "SELECT 1 FROM users WHERE tenant_id = ? AND username = ?",
                (user["tenant_id"], username),
            ).fetchone()
            if dup:
                raise APIError(409, f"账号 {username} 已存在")

            if store_id:
                st = conn.execute(
                    "SELECT 1 FROM stores WHERE id = ? AND tenant_id = ? AND deleted = 0",
                    (store_id, user["tenant_id"]),
                ).fetchone()
                if not st:
                    raise APIError(400, "指定的门店不存在")
            else:
                first_st = conn.execute(
                    "SELECT id FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 1",
                    (user["tenant_id"],),
                ).fetchone()
                store_id = first_st["id"] if first_st else ""

            uid = gen_id("usr")
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                INSERT INTO users (
                    id, tenant_id, store_id, username, password_hash, display_name, phone,
                    role, permissions_json, status, version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    uid,
                    user["tenant_id"],
                    store_id,
                    username,
                    hash_password(password),
                    display_name,
                    phone,
                    role,
                    json.dumps(perms, ensure_ascii=False),
                    status,
                    ver,
                    now,
                    now,
                ),
            )
            created = sanitize_user(
                conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            )
        self._send_json(201, {"user": created})

    def _handle_update_user(self, target_uid: str) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM users WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (target_uid, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "员工不存在")

            role = (body.get("role") or row["role"]).strip()
            if role not in ("boss", "sales"):
                raise APIError(400, "角色仅支持 boss 或 sales")
            display_name = (body.get("display_name") or row["display_name"]).strip()
            phone = (body.get("phone") if "phone" in body else row["phone"]).strip()
            store_id = (body.get("store_id") if "store_id" in body else row["store_id"]).strip()
            status = (body.get("status") or row["status"]).strip()
            if status not in ("active", "disabled"):
                raise APIError(400, "账号状态仅支持 active 或 disabled")

            if store_id:
                st = conn.execute(
                    "SELECT 1 FROM stores WHERE id = ? AND tenant_id = ? AND deleted = 0",
                    (store_id, user["tenant_id"]),
                ).fetchone()
                if not st:
                    raise APIError(400, "指定的门店不存在")

            raw_perms = body.get("permissions") if "permissions" in body else row["permissions_json"]
            perms = normalize_permissions(role, raw_perms)

            new_pwd = body.get("password")
            pwd_hash = row["password_hash"]
            if new_pwd is not None and str(new_pwd) != "":
                if len(str(new_pwd)) < 4:
                    raise APIError(400, "重置密码长度至少 4 位")
                pwd_hash = hash_password(str(new_pwd))

            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE users
                SET store_id=?, password_hash=?, display_name=?, phone=?, role=?,
                    permissions_json=?, status=?, version=?, updated_at=?
                WHERE id = ? AND tenant_id = ?
                """,
                (
                    store_id,
                    pwd_hash,
                    display_name,
                    phone,
                    role,
                    json.dumps(perms, ensure_ascii=False),
                    status,
                    ver,
                    now,
                    target_uid,
                    user["tenant_id"],
                ),
            )
            updated = sanitize_user(
                conn.execute("SELECT * FROM users WHERE id = ?", (target_uid,)).fetchone()
            )
        self._send_json(200, {"user": updated})

    # ---- Zones ----

    def _handle_list_zones(self) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            rows = conn.execute(
                "SELECT * FROM zones WHERE tenant_id = ? AND deleted = 0 ORDER BY sort_order ASC, id ASC",
                (user["tenant_id"],),
            ).fetchall()
        self._send_json(200, {"zones": [dict(r) for r in rows]})

    def _handle_create_zone(self) -> None:
        body = self._read_json()
        name = (body.get("name") or "").strip()
        if not name:
            raise APIError(400, "货区名称不能为空")
        subtitle = (body.get("subtitle") or "").strip()
        color_index = int(body.get("color_index", 0)) % 8
        now = utc_now_iso()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            dup = conn.execute(
                "SELECT 1 FROM zones WHERE tenant_id = ? AND name = ? AND deleted = 0",
                (user["tenant_id"], name),
            ).fetchone()
            if dup:
                raise APIError(409, f"货区「{name}」已存在")

            max_sort = conn.execute(
                "SELECT COALESCE(MAX(sort_order), -1) AS m FROM zones WHERE tenant_id = ? AND deleted = 0",
                (user["tenant_id"],),
            ).fetchone()["m"]
            sort_order = int(body.get("sort_order", int(max_sort) + 1))

            zid = gen_id("zn")
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                INSERT INTO zones (id, tenant_id, name, subtitle, color_index, sort_order, version, updated_at, deleted)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (zid, user["tenant_id"], name, subtitle, color_index, sort_order, ver, now),
            )
            zone = dict(conn.execute("SELECT * FROM zones WHERE id = ?", (zid,)).fetchone())
        self._send_json(201, {"zone": zone})

    def _handle_update_zone(self, zone_id: str) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM zones WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (zone_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "货区不存在")

            old_name = row["name"]
            new_name = (body.get("name") if "name" in body else old_name).strip()
            if not new_name:
                raise APIError(400, "货区名称不能为空")
            subtitle = (body.get("subtitle") if "subtitle" in body else row["subtitle"]).strip()
            color_index = int(body.get("color_index", row["color_index"])) % 8
            sort_order = int(body.get("sort_order", row["sort_order"]))

            if new_name != old_name:
                dup = conn.execute(
                    "SELECT 1 FROM zones WHERE tenant_id = ? AND name = ? AND id != ? AND deleted = 0",
                    (user["tenant_id"], new_name, zone_id),
                ).fetchone()
                if dup:
                    raise APIError(409, f"目标货区名「{new_name}」已存在")

            now = utc_now_iso()
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                UPDATE zones SET name=?, subtitle=?, color_index=?, sort_order=?, version=?, updated_at=?
                WHERE id = ? AND tenant_id = ?
                """,
                (new_name, subtitle, color_index, sort_order, ver, now, zone_id, user["tenant_id"]),
            )

            cascaded_records = 0
            if new_name != old_name:
                rec_rows = conn.execute(
                    "SELECT id FROM records WHERE tenant_id = ? AND zone = ? AND deleted = 0",
                    (user["tenant_id"], old_name),
                ).fetchall()
                for rr in rec_rows:
                    rver = next_version(conn, user["tenant_id"])
                    conn.execute(
                        "UPDATE records SET zone=?, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                        (new_name, rver, now, user["tenant_id"], rr["id"]),
                    )
                    cascaded_records += 1

                strat_rows = conn.execute(
                    "SELECT id FROM pricing_strategies WHERE tenant_id = ? AND zone_name = ? AND deleted = 0",
                    (user["tenant_id"], old_name),
                ).fetchall()
                for sr in strat_rows:
                    sver = next_version(conn, user["tenant_id"])
                    conn.execute(
                        "UPDATE pricing_strategies SET zone_name=?, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                        (new_name, sver, now, user["tenant_id"], sr["id"]),
                    )

            zone = dict(conn.execute("SELECT * FROM zones WHERE id = ?", (zone_id,)).fetchone())
        self._send_json(200, {"zone": zone, "cascaded_records": cascaded_records})

    def _handle_delete_zone(self, zone_id: str, qs: Dict[str, List[str]]) -> None:
        reassign_to = self._query_param(qs, "reassign_to")
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM zones WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (zone_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "货区不存在")

            active_zones = conn.execute(
                "SELECT id, name FROM zones WHERE tenant_id = ? AND deleted = 0 ORDER BY sort_order ASC",
                (user["tenant_id"],),
            ).fetchall()
            if len(active_zones) <= 1:
                raise APIError(400, "至少保留 1 个货区，无法删除最后一个货区")

            old_name = row["name"]
            affected_recs = conn.execute(
                "SELECT id FROM records WHERE tenant_id = ? AND zone = ? AND deleted = 0",
                (user["tenant_id"], old_name),
            ).fetchall()

            if reassign_to:
                target = conn.execute(
                    "SELECT name FROM zones WHERE tenant_id = ? AND name = ? AND id != ? AND deleted = 0",
                    (user["tenant_id"], reassign_to, zone_id),
                ).fetchone()
                if not target:
                    raise APIError(400, f"转移目标货区「{reassign_to}」不存在")
            elif affected_recs:
                raise APIError(400, "该货区存在历史收货记录，请通过 reassign_to 指定转移目标货区")

            now = utc_now_iso()
            reassigned_records = 0
            if reassign_to:
                for rr in affected_recs:
                    rver = next_version(conn, user["tenant_id"])
                    conn.execute(
                        "UPDATE records SET zone=?, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                        (reassign_to, rver, now, user["tenant_id"], rr["id"]),
                    )
                    reassigned_records += 1

                strat_rows = conn.execute(
                    "SELECT id FROM pricing_strategies WHERE tenant_id = ? AND zone_name = ? AND deleted = 0",
                    (user["tenant_id"], old_name),
                ).fetchall()
                for sr in strat_rows:
                    sver = next_version(conn, user["tenant_id"])
                    conn.execute(
                        "UPDATE pricing_strategies SET zone_name=?, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                        (reassign_to, sver, now, user["tenant_id"], sr["id"]),
                    )

            zver = next_version(conn, user["tenant_id"])
            conn.execute(
                "UPDATE zones SET deleted=1, version=?, updated_at=? WHERE id=? AND tenant_id=?",
                (zver, now, zone_id, user["tenant_id"]),
            )
        self._send_json(
            200,
            {
                "deleted_id": zone_id,
                "reassigned_to": reassign_to,
                "reassigned_records": reassigned_records,
            },
        )

    # ---- Pricing Strategies ----

    def _handle_list_strategies(self) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            if is_boss(user):
                rows = conn.execute(
                    "SELECT * FROM pricing_strategies WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC",
                    (user["tenant_id"],),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM pricing_strategies WHERE tenant_id = ? AND deleted = 0 AND enabled = 1 ORDER BY id ASC",
                    (user["tenant_id"],),
                ).fetchall()
        strategies = [sanitize_strategy_for_user(dict(r), user) for r in rows]
        self._send_json(200, {"strategies": strategies})

    def _handle_create_strategy(self) -> None:
        body = self._read_json()
        name = (body.get("name") or "").strip()
        metal_symbol = (body.get("metal_symbol") or "AU0").strip().upper()
        if not name:
            raise APIError(400, "策略名称不能为空")
        if metal_symbol not in ("AU0", "AG0", "CU0", "PD0"):
            raise APIError(400, "挂钩品种仅支持 AU0 / AG0 / CU0 / PD0")
        calc_mode = (body.get("calc_mode") or "grade_linked").strip()
        if calc_mode not in ("grade_linked", "direct_discount"):
            raise APIError(400, "计算模式仅支持 grade_linked 或 direct_discount")
        grade_unit = (
            body.get("grade_unit") or ("pct" if metal_symbol == "CU0" else "g_per_kg")
        ).strip()
        if grade_unit not in ("g_per_kg", "pct"):
            raise APIError(400, "品位单位仅支持 g_per_kg 或 pct")

        now = utc_now_iso()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            sid = gen_id("ps")
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                INSERT INTO pricing_strategies (
                    id, tenant_id, name, metal_symbol, zone_name, calc_mode, grade_unit,
                    default_grade, coeff, deduct_per_metal_unit, process_fee_per_kg,
                    vip_bonus_pct, floor_price_per_kg, enabled, notes, version, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    sid,
                    user["tenant_id"],
                    name,
                    metal_symbol,
                    (body.get("zone_name") or "").strip(),
                    calc_mode,
                    grade_unit,
                    float(body.get("default_grade") or 0.0),
                    float(body.get("coeff") if body.get("coeff") is not None else 0.9),
                    float(body.get("deduct_per_metal_unit") or 0.0),
                    float(body.get("process_fee_per_kg") or 0.0),
                    float(body.get("vip_bonus_pct") or 0.0),
                    float(body.get("floor_price_per_kg") or 0.0),
                    1 if int(body.get("enabled", 1)) else 0,
                    (body.get("notes") or "").strip(),
                    ver,
                    now,
                ),
            )
            created = dict(
                conn.execute("SELECT * FROM pricing_strategies WHERE id = ?", (sid,)).fetchone()
            )
        self._send_json(201, {"strategy": created})

    def _handle_update_strategy(self, strat_id: str) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM pricing_strategies WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (strat_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "价格策略不存在")

            metal_symbol = (body.get("metal_symbol") or row["metal_symbol"]).strip().upper()
            if metal_symbol not in ("AU0", "AG0", "CU0", "PD0"):
                raise APIError(400, "挂钩品种仅支持 AU0 / AG0 / CU0 / PD0")
            calc_mode = (body.get("calc_mode") or row["calc_mode"]).strip()
            if calc_mode not in ("grade_linked", "direct_discount"):
                raise APIError(400, "计算模式仅支持 grade_linked 或 direct_discount")
            grade_unit = (body.get("grade_unit") or row["grade_unit"]).strip()
            if grade_unit not in ("g_per_kg", "pct"):
                raise APIError(400, "品位单位仅支持 g_per_kg 或 pct")

            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE pricing_strategies SET
                    name=?, metal_symbol=?, zone_name=?, calc_mode=?, grade_unit=?,
                    default_grade=?, coeff=?, deduct_per_metal_unit=?, process_fee_per_kg=?,
                    vip_bonus_pct=?, floor_price_per_kg=?, enabled=?, notes=?, version=?, updated_at=?
                WHERE id = ? AND tenant_id = ?
                """,
                (
                    (body.get("name") or row["name"]).strip(),
                    metal_symbol,
                    (body.get("zone_name") if "zone_name" in body else row["zone_name"]).strip(),
                    calc_mode,
                    grade_unit,
                    float(body.get("default_grade", row["default_grade"])),
                    float(body.get("coeff", row["coeff"])),
                    float(body.get("deduct_per_metal_unit", row["deduct_per_metal_unit"])),
                    float(body.get("process_fee_per_kg", row["process_fee_per_kg"])),
                    float(body.get("vip_bonus_pct", row["vip_bonus_pct"])),
                    float(body.get("floor_price_per_kg", row["floor_price_per_kg"])),
                    1 if int(body.get("enabled", row["enabled"])) else 0,
                    (body.get("notes") if "notes" in body else row["notes"]).strip(),
                    ver,
                    now,
                    strat_id,
                    user["tenant_id"],
                ),
            )
            updated = dict(
                conn.execute("SELECT * FROM pricing_strategies WHERE id = ?", (strat_id,)).fetchone()
            )
        self._send_json(200, {"strategy": updated})

    def _handle_delete_strategy(self, strat_id: str) -> None:
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT id FROM pricing_strategies WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (strat_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "价格策略不存在")
            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                "UPDATE pricing_strategies SET deleted=1, version=?, updated_at=? WHERE id=? AND tenant_id=?",
                (ver, now, strat_id, user["tenant_id"]),
            )
        self._send_json(200, {"deleted_id": strat_id})

    def _handle_calculate_strategy(self) -> None:
        body = self._read_json()
        strat_id = (body.get("strategy_id") or "").strip()
        if not strat_id:
            raise APIError(400, "缺少 strategy_id")

        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            row = conn.execute(
                "SELECT * FROM pricing_strategies WHERE id = ? AND tenant_id = ? AND deleted = 0",
                (strat_id, user["tenant_id"]),
            ).fetchone()
            if not row:
                raise APIError(404, "价格策略不存在")
            strat = dict(row)

        quote_map = self.server.market_service.get_quote_map(force_refresh=False)
        sym = strat["metal_symbol"].upper()
        quote = quote_map.get(sym)
        if not quote:
            raise APIError(503, f"暂无 {sym} 行情数据")

        if "weight_kg" in body and body["weight_kg"] is not None:
            weight_kg = float(body["weight_kg"])
        elif "weight_value" in body:
            weight_kg = normalize_weight_kg(
                float(body.get("weight_value") or 0.0),
                str(body.get("weight_unit") or "kg"),
            )
        else:
            weight_kg = 1.0

        metal_grade = body.get("metal_grade")
        client_tier = str(body.get("client_tier") or "normal")
        perms = effective_permissions(user)
        include_cost = is_boss(user) or bool(perms.get("can_view_cost_strategy"))

        calc = calculate_price(
            strategy=strat,
            quote=quote,
            metal_grade=metal_grade,
            weight_kg=weight_kg,
            client_tier=client_tier,
            include_cost_breakdown=include_cost,
        )
        self._send_json(200, calc)

    # ---- Records ----

    def _handle_list_records(self, qs: Dict[str, List[str]]) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            clauses = ["tenant_id = ?", "deleted = 0"]
            params: List[Any] = [user["tenant_id"]]

            if is_boss(user):
                store_id = self._query_param(qs, "store_id")
                if store_id:
                    clauses.append("store_id = ?")
                    params.append(store_id)
                sp_id = self._query_param(qs, "salesperson_id")
                if sp_id:
                    clauses.append("salesperson_id = ?")
                    params.append(sp_id)
            else:
                perms = effective_permissions(user)
                if perms.get("view_scope") == "store":
                    clauses.append("store_id = ?")
                    params.append(user.get("store_id") or "")
                else:
                    clauses.append("salesperson_id = ?")
                    params.append(user["id"])

            for field in ("zone", "stock_status", "settle_status"):
                val = self._query_param(qs, field)
                if val:
                    clauses.append(f"{field} = ?")
                    params.append(val)

            date_from = self._query_param(qs, "date_from")
            if date_from:
                clauses.append("receive_date >= ?")
                params.append(date_from)
            date_to = self._query_param(qs, "date_to")
            if date_to:
                clauses.append("receive_date <= ?")
                params.append(date_to)

            q = self._query_param(qs, "q")
            if q:
                like = f"%{q}%"
                clauses.append(
                    "(id LIKE ? OR item_name LIKE ? OR client_name LIKE ? OR client_phone LIKE ? OR notes LIKE ? OR salesperson_name LIKE ?)"
                )
                params.extend([like, like, like, like, like, like])

            sql = f"SELECT * FROM records WHERE {' AND '.join(clauses)} ORDER BY receive_date DESC, created_at DESC"
            rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
        self._send_json(200, {"records": rows, "total": len(rows)})

    def _handle_create_record(self) -> None:
        body = self._read_json()
        item_name = (body.get("item_name") or "").strip()
        if not item_name:
            raise APIError(400, "货品名称不能为空")
        receive_date = (body.get("receive_date") or today_cn_str()).strip()
        zone = (body.get("zone") or "下炉料").strip()
        weight_value = float(body.get("weight_value") or 0.0)
        weight_unit = (body.get("weight_unit") or "kg").strip()
        weight_kg = (
            float(body["weight_kg"])
            if body.get("weight_kg") is not None and weight_value == 0
            else normalize_weight_kg(weight_value, weight_unit)
        )
        unit_price = round(float(body.get("unit_price_per_kg") or 0.0), 2)
        if body.get("amount") is not None and str(body.get("amount")).strip() != "":
            amount = round(float(body["amount"]), 2)
        else:
            amount = round(weight_kg * unit_price, 2)

        initial_paid = round(max(0.0, float(body.get("paid_amount") or 0.0)), 2)
        now = utc_now_iso()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)

            # Bind store_id & salesperson according to RBAC
            if is_boss(user):
                store_id = (body.get("store_id") or user.get("store_id") or "").strip()
                salesperson_id = (body.get("salesperson_id") or user["id"]).strip()
                salesperson_name = (body.get("salesperson_name") or "").strip()
                if not salesperson_name:
                    sp_row = conn.execute(
                        "SELECT display_name FROM users WHERE id = ? AND tenant_id = ?",
                        (salesperson_id, user["tenant_id"]),
                    ).fetchone()
                    salesperson_name = sp_row["display_name"] if sp_row else user["display_name"]
            else:
                store_id = user.get("store_id") or ""
                salesperson_id = user["id"]
                salesperson_name = user["display_name"]

            if not store_id:
                first_st = conn.execute(
                    "SELECT id FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 1",
                    (user["tenant_id"],),
                ).fetchone()
                store_id = first_st["id"] if first_st else ""

            rid = (body.get("id") or "").strip() or gen_record_id(receive_date)
            ver = next_version(conn, user["tenant_id"])
            init_status = "待核算" if amount <= 0 else "未结算"
            conn.execute(
                """
                INSERT INTO records (
                    id, tenant_id, store_id, salesperson_id, salesperson_name, receive_date,
                    zone, item_name, weight_value, weight_unit, weight_kg, strategy_id,
                    strategy_snapshot, metal_grade, unit_price_per_kg, amount, paid_amount,
                    debt_amount, client_name, client_phone, client_tier, settle_status,
                    stock_status, due_date, notes, version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    rid,
                    user["tenant_id"],
                    store_id,
                    salesperson_id,
                    salesperson_name,
                    receive_date,
                    zone,
                    item_name,
                    weight_value,
                    weight_unit,
                    weight_kg,
                    (body.get("strategy_id") or "").strip(),
                    (body.get("strategy_snapshot") or "").strip(),
                    float(body.get("metal_grade") or 0.0),
                    unit_price,
                    amount,
                    amount,
                    (body.get("client_name") or "").strip(),
                    (body.get("client_phone") or "").strip(),
                    (body.get("client_tier") or "normal").strip().lower(),
                    init_status,
                    (body.get("stock_status") or "在库").strip(),
                    (body.get("due_date") or "").strip(),
                    (body.get("notes") or "").strip(),
                    ver,
                    now,
                    now,
                ),
            )

            # If initial payment supplied on creation, create matching payment record to preserve audit integrity
            if initial_paid > 0:
                perms = effective_permissions(user)
                if not (is_boss(user) or perms.get("can_record_payment")):
                    raise APIError(403, "权限不足：当前账号不可登记付款")
                ptype = (
                    body.get("initial_pay_type")
                    or ("full" if initial_paid >= amount and amount > 0 else "deposit")
                )
                pmethod = (body.get("initial_pay_method") or "微信转账").strip()
                pid = gen_payment_id(receive_date)
                pver = next_version(conn, user["tenant_id"])
                conn.execute(
                    """
                    INSERT INTO payments (
                        id, tenant_id, store_id, record_id, client_name, direction, pay_type,
                        amount, pay_method, pay_date, operator_id, operator_name, notes,
                        version, created_at, updated_at, deleted
                    ) VALUES (?, ?, ?, ?, ?, 'payable_out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        pid,
                        user["tenant_id"],
                        store_id,
                        rid,
                        (body.get("client_name") or "").strip(),
                        ptype,
                        initial_paid,
                        pmethod,
                        receive_date,
                        user["id"],
                        user["display_name"],
                        "建单同步首笔付款",
                        pver,
                        now,
                        now,
                    ),
                )
                recompute_record_payment_state(conn, user["tenant_id"], rid, bump_version=False)

            rec = dict(
                conn.execute(
                    "SELECT * FROM records WHERE tenant_id = ? AND id = ?",
                    (user["tenant_id"], rid),
                ).fetchone()
            )
        self._send_json(201, {"record": rec})

    def _handle_update_record(self, record_id: str) -> None:
        body = self._read_json()
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            row = conn.execute(
                "SELECT * FROM records WHERE tenant_id = ? AND id = ? AND deleted = 0",
                (user["tenant_id"], record_id),
            ).fetchone()
            if not row:
                raise APIError(404, "收货单不存在")
            existing = dict(row)
            if not can_edit_record(user, existing):
                raise APIError(403, "权限不足：业务员仅可修改本人经手且未结清的单据")

            weight_value = float(body.get("weight_value", existing["weight_value"]))
            weight_unit = (body.get("weight_unit") or existing["weight_unit"]).strip()
            weight_kg = normalize_weight_kg(weight_value, weight_unit)
            unit_price = round(float(body.get("unit_price_per_kg", existing["unit_price_per_kg"])), 2)

            if "amount" in body and body["amount"] is not None:
                amount = round(float(body["amount"]), 2)
            elif "weight_value" in body or "weight_unit" in body or "unit_price_per_kg" in body:
                amount = round(weight_kg * unit_price, 2)
            else:
                amount = round(float(existing["amount"]), 2)

            store_id = (
                (body.get("store_id") or existing["store_id"]).strip()
                if is_boss(user)
                else existing["store_id"]
            )
            salesperson_id = (
                (body.get("salesperson_id") or existing["salesperson_id"]).strip()
                if is_boss(user)
                else existing["salesperson_id"]
            )
            salesperson_name = (
                (body.get("salesperson_name") or existing["salesperson_name"]).strip()
                if is_boss(user)
                else existing["salesperson_name"]
            )

            now = utc_now_iso()
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                UPDATE records SET
                    store_id=?, salesperson_id=?, salesperson_name=?, receive_date=?,
                    zone=?, item_name=?, weight_value=?, weight_unit=?, weight_kg=?,
                    strategy_id=?, strategy_snapshot=?, metal_grade=?, unit_price_per_kg=?,
                    amount=?, client_name=?, client_phone=?, client_tier=?,
                    stock_status=?, due_date=?, notes=?, version=?, updated_at=?
                WHERE tenant_id = ? AND id = ?
                """,
                (
                    store_id,
                    salesperson_id,
                    salesperson_name,
                    (body.get("receive_date") or existing["receive_date"]).strip(),
                    (body.get("zone") or existing["zone"]).strip(),
                    (body.get("item_name") or existing["item_name"]).strip(),
                    weight_value,
                    weight_unit,
                    weight_kg,
                    (body.get("strategy_id") if "strategy_id" in body else existing["strategy_id"]).strip(),
                    (body.get("strategy_snapshot") if "strategy_snapshot" in body else existing["strategy_snapshot"]).strip(),
                    float(body.get("metal_grade", existing["metal_grade"])),
                    unit_price,
                    amount,
                    (body.get("client_name") if "client_name" in body else existing["client_name"]).strip(),
                    (body.get("client_phone") if "client_phone" in body else existing["client_phone"]).strip(),
                    (body.get("client_tier") or existing["client_tier"]).strip().lower(),
                    (body.get("stock_status") or existing["stock_status"]).strip(),
                    (body.get("due_date") if "due_date" in body else existing["due_date"]).strip(),
                    (body.get("notes") if "notes" in body else existing["notes"]).strip(),
                    ver,
                    now,
                    user["tenant_id"],
                    record_id,
                ),
            )
            updated = recompute_record_payment_state(
                conn, user["tenant_id"], record_id, bump_version=False
            )
        self._send_json(200, {"record": updated})

    def _handle_delete_record(self, record_id: str) -> None:
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT id FROM records WHERE tenant_id = ? AND id = ? AND deleted = 0",
                (user["tenant_id"], record_id),
            ).fetchone()
            if not row:
                raise APIError(404, "收货单不存在")
            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                "UPDATE records SET deleted=1, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                (ver, now, user["tenant_id"], record_id),
            )
        self._send_json(200, {"deleted_id": record_id})

    def _handle_import_legacy(self) -> None:
        raw = self._read_body_bytes()
        ctype = (self.headers.get("Content-Type") or "").lower()
        xml_text = ""
        store_id = ""
        if "application/json" in ctype:
            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
            except Exception as exc:
                raise APIError(400, f"JSON 解析失败: {exc}") from exc
            xml_text = str(body.get("xml_content") or body.get("content") or body.get("xml") or "")
            store_id = str(body.get("store_id") or "").strip()
        else:
            xml_text = raw.decode("utf-8", errors="replace")

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            if not store_id:
                store_id = user.get("store_id") or ""
            if not store_id:
                first_st = conn.execute(
                    "SELECT id FROM stores WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 1",
                    (user["tenant_id"],),
                ).fetchone()
                store_id = first_st["id"] if first_st else ""

            summary = import_legacy_xml(conn, user["tenant_id"], store_id, user, xml_text)
        self._send_json(200, summary)

    # ---- Payments & Debts ----

    def _handle_list_payments(self, qs: Dict[str, List[str]]) -> None:
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            clauses = ["tenant_id = ?", "deleted = 0"]
            params: List[Any] = [user["tenant_id"]]

            if is_boss(user):
                store_id = self._query_param(qs, "store_id")
                if store_id:
                    clauses.append("store_id = ?")
                    params.append(store_id)
            else:
                perms = effective_permissions(user)
                if perms.get("view_scope") == "store":
                    clauses.append("store_id = ?")
                    params.append(user.get("store_id") or "")
                else:
                    clauses.append(
                        "(operator_id = ? OR record_id IN (SELECT id FROM records WHERE tenant_id = ? AND salesperson_id = ? AND deleted = 0))"
                    )
                    params.extend([user["id"], user["tenant_id"], user["id"]])

            for field in ("record_id", "direction", "pay_type"):
                val = self._query_param(qs, field)
                if val:
                    clauses.append(f"{field} = ?")
                    params.append(val)

            cname = self._query_param(qs, "client_name")
            if cname:
                clauses.append("client_name LIKE ?")
                params.append(f"%{cname}%")

            date_from = self._query_param(qs, "date_from")
            if date_from:
                clauses.append("pay_date >= ?")
                params.append(date_from)
            date_to = self._query_param(qs, "date_to")
            if date_to:
                clauses.append("pay_date <= ?")
                params.append(date_to)

            sql = f"SELECT * FROM payments WHERE {' AND '.join(clauses)} ORDER BY pay_date DESC, created_at DESC"
            rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
        self._send_json(200, {"payments": rows, "total": len(rows)})

    def _handle_create_payment(self) -> None:
        body = self._read_json()
        amount = round(float(body.get("amount") or 0.0), 2)
        if amount <= 0:
            raise APIError(400, "收付款金额必须大于 0")
        direction = (body.get("direction") or "payable_out").strip()
        if direction not in ("payable_out", "receivable_in"):
            raise APIError(400, "direction 仅支持 payable_out 或 receivable_in")
        pay_type = (
            body.get("pay_type")
            or ("collection" if direction == "receivable_in" else "installment")
        ).strip()
        if pay_type not in ("deposit", "installment", "full", "collection"):
            raise APIError(400, "pay_type 仅支持 deposit / installment / full / collection")

        record_id = (body.get("record_id") or "").strip()
        pay_date = (body.get("pay_date") or today_cn_str()).strip()
        pay_method = (body.get("pay_method") or "微信转账").strip()
        notes = (body.get("notes") or "").strip()
        now = utc_now_iso()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            perms = effective_permissions(user)
            if not (is_boss(user) or perms.get("can_record_payment")):
                raise APIError(403, "权限不足：当前账号未开通收付款登记权限")

            store_id = (body.get("store_id") or user.get("store_id") or "").strip()
            client_name = (body.get("client_name") or "").strip()

            if record_id:
                rec_row = conn.execute(
                    "SELECT * FROM records WHERE tenant_id = ? AND id = ? AND deleted = 0",
                    (user["tenant_id"], record_id),
                ).fetchone()
                if not rec_row:
                    raise APIError(404, f"关联收货单 {record_id} 不存在")
                rec_dict = dict(rec_row)
                if not can_view_record(user, rec_dict):
                    raise APIError(403, "权限不足：不可为他人收货单登记付款")
                if not store_id or not is_boss(user):
                    store_id = rec_dict["store_id"]
                if not client_name:
                    client_name = rec_dict["client_name"]
            elif not is_boss(user):
                store_id = user.get("store_id") or store_id

            pid = (body.get("id") or "").strip() or gen_payment_id(pay_date)
            ver = next_version(conn, user["tenant_id"])
            conn.execute(
                """
                INSERT INTO payments (
                    id, tenant_id, store_id, record_id, client_name, direction, pay_type,
                    amount, pay_method, pay_date, operator_id, operator_name, notes,
                    version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    pid,
                    user["tenant_id"],
                    store_id,
                    record_id,
                    client_name,
                    direction,
                    pay_type,
                    amount,
                    pay_method,
                    pay_date,
                    user["id"],
                    user["display_name"],
                    notes,
                    ver,
                    now,
                    now,
                ),
            )

            updated_rec = None
            if record_id and direction == "payable_out":
                updated_rec = recompute_record_payment_state(
                    conn, user["tenant_id"], record_id, bump_version=True
                )

            payment = dict(
                conn.execute(
                    "SELECT * FROM payments WHERE tenant_id = ? AND id = ?",
                    (user["tenant_id"], pid),
                ).fetchone()
            )
        self._send_json(201, {"payment": payment, "record": updated_rec})

    def _handle_delete_payment(self, payment_id: str) -> None:
        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            self._require_boss(user)
            row = conn.execute(
                "SELECT * FROM payments WHERE tenant_id = ? AND id = ? AND deleted = 0",
                (user["tenant_id"], payment_id),
            ).fetchone()
            if not row:
                raise APIError(404, "收付款流水不存在")

            ver = next_version(conn, user["tenant_id"])
            now = utc_now_iso()
            conn.execute(
                "UPDATE payments SET deleted=1, version=?, updated_at=? WHERE tenant_id=? AND id=?",
                (ver, now, user["tenant_id"], payment_id),
            )
            updated_rec = None
            if row["record_id"] and row["direction"] == "payable_out":
                updated_rec = recompute_record_payment_state(
                    conn, user["tenant_id"], row["record_id"], bump_version=True
                )
        self._send_json(200, {"deleted_id": payment_id, "record": updated_rec})

    def _handle_debts_summary(self, qs: Dict[str, List[str]]) -> None:
        store_id = self._query_param(qs, "store_id") or None
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            summary = build_debts_summary(conn, user, store_id=store_id)
        self._send_json(200, summary)

    # ---- Incremental Sync ----

    def _handle_sync_pull(self, qs: Dict[str, List[str]]) -> None:
        try:
            since_version = int(self._query_param(qs, "since_version", "0") or "0")
        except ValueError:
            raise APIError(400, "since_version 必须为整数")

        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            tid = user["tenant_id"]
            perms = effective_permissions(user)
            del_filter = "" if since_version > 0 else " AND deleted = 0"

            stores = [
                dict(r)
                for r in conn.execute(
                    f"SELECT * FROM stores WHERE tenant_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, since_version),
                ).fetchall()
            ]
            zones = [
                dict(r)
                for r in conn.execute(
                    f"SELECT * FROM zones WHERE tenant_id = ? AND version > ?{del_filter} ORDER BY sort_order ASC, version ASC",
                    (tid, since_version),
                ).fetchall()
            ]

            strat_rows = conn.execute(
                f"SELECT * FROM pricing_strategies WHERE tenant_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                (tid, since_version),
            ).fetchall()
            strategies = []
            for sr in strat_rows:
                sd = dict(sr)
                if not is_boss(user) and sd["enabled"] == 0 and sd["deleted"] == 0:
                    continue
                strategies.append(sanitize_strategy_for_user(sd, user))

            if is_boss(user):
                rec_rows = conn.execute(
                    f"SELECT * FROM records WHERE tenant_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, since_version),
                ).fetchall()
                pay_rows = conn.execute(
                    f"SELECT * FROM payments WHERE tenant_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, since_version),
                ).fetchall()
            elif perms.get("view_scope") == "store":
                sid = user.get("store_id") or ""
                rec_rows = conn.execute(
                    f"SELECT * FROM records WHERE tenant_id = ? AND store_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, sid, since_version),
                ).fetchall()
                pay_rows = conn.execute(
                    f"SELECT * FROM payments WHERE tenant_id = ? AND store_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, sid, since_version),
                ).fetchall()
            else:
                rec_rows = conn.execute(
                    f"SELECT * FROM records WHERE tenant_id = ? AND salesperson_id = ? AND version > ?{del_filter} ORDER BY version ASC",
                    (tid, user["id"], since_version),
                ).fetchall()
                pay_rows = conn.execute(
                    f"""
                    SELECT * FROM payments
                    WHERE tenant_id = ? AND version > ?{del_filter}
                      AND (operator_id = ? OR record_id IN (SELECT id FROM records WHERE tenant_id = ? AND salesperson_id = ?))
                    ORDER BY version ASC
                    """,
                    (tid, since_version, user["id"], tid, user["id"]),
                ).fetchall()

            srv_ver = current_version(conn, tid)

        self._send_json(
            200,
            {
                "stores": stores,
                "zones": zones,
                "strategies": strategies,
                "records": [dict(r) for r in rec_rows],
                "payments": [dict(p) for p in pay_rows],
                "server_version": srv_ver,
                "server_time": utc_now_iso(),
            },
        )

    def _handle_sync_push(self) -> None:
        body = self._read_json()
        applied: List[Dict[str, Any]] = []
        conflicts: List[Dict[str, Any]] = []
        rejected: List[Dict[str, Any]] = []
        affected_record_ids = set()

        with db_session(self.server.db_path, write=True) as conn:
            user, _ = self._require_auth(conn)
            tid = user["tenant_id"]
            perms = effective_permissions(user)
            boss = is_boss(user)
            now = utc_now_iso()

            # 1. Zones (Boss only)
            for item in body.get("zones") or []:
                zid = str(item.get("id") or gen_id("zn")).strip()
                if not boss:
                    rejected.append({"entity": "zone", "id": zid, "reason": "forbidden"})
                    continue
                existing = conn.execute(
                    "SELECT * FROM zones WHERE id = ? AND tenant_id = ?", (zid, tid)
                ).fetchone()
                cver = int(item.get("client_version", item.get("version", 0)) or 0)
                if existing and int(existing["version"]) > cver:
                    conflicts.append(
                        {
                            "entity": "zone",
                            "id": zid,
                            "reason": "version_conflict",
                            "client_version": cver,
                            "server_version": int(existing["version"]),
                            "server_data": dict(existing),
                        }
                    )
                    continue
                ver = next_version(conn, tid)
                deleted = 1 if int(item.get("deleted", 0)) else 0
                if existing:
                    conn.execute(
                        """
                        UPDATE zones SET name=?, subtitle=?, color_index=?, sort_order=?, deleted=?, version=?, updated_at=?
                        WHERE id=? AND tenant_id=?
                        """,
                        (
                            str(item.get("name") or existing["name"]).strip(),
                            str(item.get("subtitle", existing["subtitle"])).strip(),
                            int(item.get("color_index", existing["color_index"])) % 8,
                            int(item.get("sort_order", existing["sort_order"])),
                            deleted,
                            ver,
                            now,
                            zid,
                            tid,
                        ),
                    )
                else:
                    conn.execute(
                        """
                        INSERT INTO zones (id, tenant_id, name, subtitle, color_index, sort_order, version, updated_at, deleted)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            zid,
                            tid,
                            str(item.get("name") or "未命名货区").strip(),
                            str(item.get("subtitle") or "").strip(),
                            int(item.get("color_index", 0)) % 8,
                            int(item.get("sort_order", 0)),
                            ver,
                            now,
                            deleted,
                        ),
                    )
                applied.append({"entity": "zone", "id": zid, "version": ver})

            # 2. Strategies (Boss only)
            for item in body.get("strategies") or []:
                sid = str(item.get("id") or gen_id("ps")).strip()
                if not boss:
                    rejected.append({"entity": "strategy", "id": sid, "reason": "forbidden"})
                    continue
                existing = conn.execute(
                    "SELECT * FROM pricing_strategies WHERE id = ? AND tenant_id = ?", (sid, tid)
                ).fetchone()
                cver = int(item.get("client_version", item.get("version", 0)) or 0)
                if existing and int(existing["version"]) > cver:
                    conflicts.append(
                        {
                            "entity": "strategy",
                            "id": sid,
                            "reason": "version_conflict",
                            "client_version": cver,
                            "server_version": int(existing["version"]),
                            "server_data": dict(existing),
                        }
                    )
                    continue
                ver = next_version(conn, tid)
                deleted = 1 if int(item.get("deleted", 0)) else 0
                metal_symbol = str(item.get("metal_symbol") or (existing["metal_symbol"] if existing else "AU0")).upper()
                if existing:
                    conn.execute(
                        """
                        UPDATE pricing_strategies SET
                            name=?, metal_symbol=?, zone_name=?, calc_mode=?, grade_unit=?,
                            default_grade=?, coeff=?, deduct_per_metal_unit=?, process_fee_per_kg=?,
                            vip_bonus_pct=?, floor_price_per_kg=?, enabled=?, notes=?, deleted=?, version=?, updated_at=?
                        WHERE id=? AND tenant_id=?
                        """,
                        (
                            str(item.get("name") or existing["name"]).strip(),
                            metal_symbol,
                            str(item.get("zone_name", existing["zone_name"])).strip(),
                            str(item.get("calc_mode") or existing["calc_mode"]).strip(),
                            str(item.get("grade_unit") or existing["grade_unit"]).strip(),
                            float(item.get("default_grade", existing["default_grade"])),
                            float(item.get("coeff", existing["coeff"])),
                            float(item.get("deduct_per_metal_unit", existing["deduct_per_metal_unit"])),
                            float(item.get("process_fee_per_kg", existing["process_fee_per_kg"])),
                            float(item.get("vip_bonus_pct", existing["vip_bonus_pct"])),
                            float(item.get("floor_price_per_kg", existing["floor_price_per_kg"])),
                            1 if int(item.get("enabled", existing["enabled"])) else 0,
                            str(item.get("notes", existing["notes"])).strip(),
                            deleted,
                            ver,
                            now,
                            sid,
                            tid,
                        ),
                    )
                else:
                    conn.execute(
                        """
                        INSERT INTO pricing_strategies (
                            id, tenant_id, name, metal_symbol, zone_name, calc_mode, grade_unit,
                            default_grade, coeff, deduct_per_metal_unit, process_fee_per_kg,
                            vip_bonus_pct, floor_price_per_kg, enabled, notes, version, updated_at, deleted
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            sid,
                            tid,
                            str(item.get("name") or "新策略").strip(),
                            metal_symbol,
                            str(item.get("zone_name") or "").strip(),
                            str(item.get("calc_mode") or "grade_linked").strip(),
                            str(item.get("grade_unit") or "g_per_kg").strip(),
                            float(item.get("default_grade") or 0.0),
                            float(item.get("coeff") if item.get("coeff") is not None else 0.9),
                            float(item.get("deduct_per_metal_unit") or 0.0),
                            float(item.get("process_fee_per_kg") or 0.0),
                            float(item.get("vip_bonus_pct") or 0.0),
                            float(item.get("floor_price_per_kg") or 0.0),
                            1 if int(item.get("enabled", 1)) else 0,
                            str(item.get("notes") or "").strip(),
                            ver,
                            now,
                            deleted,
                        ),
                    )
                applied.append({"entity": "strategy", "id": sid, "version": ver})

            # 3. Records
            for item in body.get("records") or []:
                receive_date = str(item.get("receive_date") or today_cn_str()).strip()
                rid = str(item.get("id") or gen_record_id(receive_date)).strip()
                deleted = 1 if int(item.get("deleted", 0)) else 0
                existing_row = conn.execute(
                    "SELECT * FROM records WHERE tenant_id = ? AND id = ?", (tid, rid)
                ).fetchone()

                if deleted and not boss:
                    rejected.append({"entity": "record", "id": rid, "reason": "forbidden_delete"})
                    continue

                if existing_row:
                    existing = dict(existing_row)
                    if not can_edit_record(user, existing):
                        rejected.append({"entity": "record", "id": rid, "reason": "forbidden"})
                        continue
                    cver = int(item.get("client_version", item.get("version", 0)) or 0)
                    if int(existing["version"]) > cver:
                        conflicts.append(
                            {
                                "entity": "record",
                                "id": rid,
                                "reason": "version_conflict",
                                "client_version": cver,
                                "server_version": int(existing["version"]),
                                "server_data": existing,
                            }
                        )
                        continue

                    weight_value = float(item.get("weight_value", existing["weight_value"]))
                    weight_unit = str(item.get("weight_unit") or existing["weight_unit"]).strip()
                    weight_kg = normalize_weight_kg(weight_value, weight_unit)
                    unit_price = round(float(item.get("unit_price_per_kg", existing["unit_price_per_kg"])), 2)
                    amount = (
                        round(float(item["amount"]), 2)
                        if "amount" in item and item["amount"] is not None
                        else round(weight_kg * unit_price, 2)
                    )
                    ver = next_version(conn, tid)
                    conn.execute(
                        """
                        UPDATE records SET
                            receive_date=?, zone=?, item_name=?, weight_value=?, weight_unit=?,
                            weight_kg=?, strategy_id=?, strategy_snapshot=?, metal_grade=?,
                            unit_price_per_kg=?, amount=?, client_name=?, client_phone=?,
                            client_tier=?, stock_status=?, due_date=?, notes=?,
                            deleted=?, version=?, updated_at=?
                        WHERE tenant_id=? AND id=?
                        """,
                        (
                            receive_date,
                            str(item.get("zone") or existing["zone"]).strip(),
                            str(item.get("item_name") or existing["item_name"]).strip(),
                            weight_value,
                            weight_unit,
                            weight_kg,
                            str(item.get("strategy_id", existing["strategy_id"])).strip(),
                            str(item.get("strategy_snapshot", existing["strategy_snapshot"])).strip(),
                            float(item.get("metal_grade", existing["metal_grade"])),
                            unit_price,
                            amount,
                            str(item.get("client_name", existing["client_name"])).strip(),
                            str(item.get("client_phone", existing["client_phone"])).strip(),
                            str(item.get("client_tier") or existing["client_tier"]).strip().lower(),
                            str(item.get("stock_status") or existing["stock_status"]).strip(),
                            str(item.get("due_date", existing["due_date"])).strip(),
                            str(item.get("notes", existing["notes"])).strip(),
                            deleted,
                            ver,
                            now,
                            tid,
                            rid,
                        ),
                    )
                    affected_record_ids.add(rid)
                    applied.append({"entity": "record", "id": rid, "version": ver})
                else:
                    weight_value = float(item.get("weight_value") or 0.0)
                    weight_unit = str(item.get("weight_unit") or "kg").strip()
                    weight_kg = normalize_weight_kg(weight_value, weight_unit)
                    unit_price = round(float(item.get("unit_price_per_kg") or 0.0), 2)
                    amount = (
                        round(float(item["amount"]), 2)
                        if item.get("amount") is not None
                        else round(weight_kg * unit_price, 2)
                    )
                    store_id = (
                        str(item.get("store_id") or user.get("store_id") or "").strip()
                        if boss
                        else (user.get("store_id") or "")
                    )
                    sp_id = str(item.get("salesperson_id") or user["id"]).strip() if boss else user["id"]
                    sp_name = str(item.get("salesperson_name") or user["display_name"]).strip() if boss else user["display_name"]
                    ver = next_version(conn, tid)
                    init_status = "待核算" if amount <= 0 else "未结算"
                    conn.execute(
                        """
                        INSERT INTO records (
                            id, tenant_id, store_id, salesperson_id, salesperson_name, receive_date,
                            zone, item_name, weight_value, weight_unit, weight_kg, strategy_id,
                            strategy_snapshot, metal_grade, unit_price_per_kg, amount, paid_amount,
                            debt_amount, client_name, client_phone, client_tier, settle_status,
                            stock_status, due_date, notes, version, created_at, updated_at, deleted
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            rid,
                            tid,
                            store_id,
                            sp_id,
                            sp_name,
                            receive_date,
                            str(item.get("zone") or "下炉料").strip(),
                            str(item.get("item_name") or "离线收货单").strip(),
                            weight_value,
                            weight_unit,
                            weight_kg,
                            str(item.get("strategy_id") or "").strip(),
                            str(item.get("strategy_snapshot") or "").strip(),
                            float(item.get("metal_grade") or 0.0),
                            unit_price,
                            amount,
                            amount,
                            str(item.get("client_name") or "").strip(),
                            str(item.get("client_phone") or "").strip(),
                            str(item.get("client_tier") or "normal").strip().lower(),
                            init_status,
                            str(item.get("stock_status") or "在库").strip(),
                            str(item.get("due_date") or "").strip(),
                            str(item.get("notes") or "").strip(),
                            ver,
                            now,
                            now,
                            deleted,
                        ),
                    )
                    applied.append({"entity": "record", "id": rid, "version": ver})

            # 4. Payments
            for item in body.get("payments") or []:
                pay_date = str(item.get("pay_date") or today_cn_str()).strip()
                pid = str(item.get("id") or gen_payment_id(pay_date)).strip()
                deleted = 1 if int(item.get("deleted", 0)) else 0
                if not (boss or perms.get("can_record_payment")):
                    rejected.append({"entity": "payment", "id": pid, "reason": "forbidden"})
                    continue
                if deleted and not boss:
                    rejected.append({"entity": "payment", "id": pid, "reason": "forbidden_delete"})
                    continue

                existing_p = conn.execute(
                    "SELECT * FROM payments WHERE tenant_id = ? AND id = ?", (tid, pid)
                ).fetchone()
                cver = int(item.get("client_version", item.get("version", 0)) or 0)
                if existing_p and int(existing_p["version"]) > cver:
                    conflicts.append(
                        {
                            "entity": "payment",
                            "id": pid,
                            "reason": "version_conflict",
                            "client_version": cver,
                            "server_version": int(existing_p["version"]),
                            "server_data": dict(existing_p),
                        }
                    )
                    continue

                record_id = str(item.get("record_id") or (existing_p["record_id"] if existing_p else "")).strip()
                if record_id and not boss:
                    rec_check = conn.execute(
                        "SELECT * FROM records WHERE tenant_id = ? AND id = ?", (tid, record_id)
                    ).fetchone()
                    if not rec_check or not can_view_record(user, dict(rec_check)):
                        rejected.append({"entity": "payment", "id": pid, "reason": "forbidden_record"})
                        continue

                direction = str(item.get("direction") or "payable_out").strip()
                pay_type = str(item.get("pay_type") or "installment").strip()
                amount = round(float(item.get("amount") or 0.0), 2)
                if amount <= 0 and not deleted:
                    rejected.append({"entity": "payment", "id": pid, "reason": "invalid_amount"})
                    continue

                store_id = (
                    str(item.get("store_id") or user.get("store_id") or "").strip()
                    if boss
                    else (user.get("store_id") or "")
                )
                ver = next_version(conn, tid)
                if existing_p:
                    conn.execute(
                        """
                        UPDATE payments SET
                            amount=?, pay_method=?, pay_date=?, pay_type=?, notes=?, deleted=?, version=?, updated_at=?
                        WHERE tenant_id=? AND id=?
                        """,
                        (
                            amount,
                            str(item.get("pay_method") or existing_p["pay_method"]).strip(),
                            pay_date,
                            pay_type,
                            str(item.get("notes", existing_p["notes"])).strip(),
                            deleted,
                            ver,
                            now,
                            tid,
                            pid,
                        ),
                    )
                else:
                    conn.execute(
                        """
                        INSERT INTO payments (
                            id, tenant_id, store_id, record_id, client_name, direction, pay_type,
                            amount, pay_method, pay_date, operator_id, operator_name, notes,
                            version, created_at, updated_at, deleted
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            pid,
                            tid,
                            store_id,
                            record_id,
                            str(item.get("client_name") or "").strip(),
                            direction,
                            pay_type,
                            amount,
                            str(item.get("pay_method") or "微信转账").strip(),
                            pay_date,
                            user["id"],
                            user["display_name"],
                            str(item.get("notes") or "").strip(),
                            ver,
                            now,
                            now,
                            deleted,
                        ),
                    )
                if record_id and direction == "payable_out":
                    affected_record_ids.add(record_id)
                applied.append({"entity": "payment", "id": pid, "version": ver})

            for rid in sorted(affected_record_ids):
                recompute_record_payment_state(conn, tid, rid, bump_version=True)

            srv_ver = current_version(conn, tid)

        self._send_json(
            200,
            {
                "applied": applied,
                "conflicts": conflicts,
                "rejected": rejected,
                "server_version": srv_ver,
                "server_time": utc_now_iso(),
            },
        )

    # ---- Reports & Export ----

    def _handle_report_summary(self, qs: Dict[str, List[str]]) -> None:
        date_from = self._query_param(qs, "date_from") or None
        date_to = self._query_param(qs, "date_to") or None
        store_id = self._query_param(qs, "store_id") or None
        with db_session(self.server.db_path) as conn:
            user, _ = self._require_auth(conn)
            summary = build_summary(
                conn, user, date_from=date_from, date_to=date_to, store_id=store_id
            )
        self._send_json(200, summary)

    def _handle_report_export(self, qs: Dict[str, List[str]]) -> None:
        fmt = (self._query_param(qs, "format", "csv") or "csv").lower()
        if fmt not in ("csv", "xls"):
            raise APIError(400, "导出格式仅支持 csv 或 xls")
        date_from = self._query_param(qs, "date_from") or None
        date_to = self._query_param(qs, "date_to") or None
        store_id = self._query_param(qs, "store_id") or None

        with db_session(self.server.db_path) as conn:
            user, tenant = self._require_auth(conn)
            perms = effective_permissions(user)
            if not (is_boss(user) or perms.get("can_export")):
                raise APIError(403, "权限不足：当前账号未开通全量报表导出权限")

            records = fetch_scoped_records(
                conn, user, date_from=date_from, date_to=date_to, store_id=store_id
            )
            store_names = get_store_name_map(conn, user["tenant_id"])

            if fmt == "csv":
                data = export_csv_bytes(records, store_names)
                fname = f"贵金属收货台账_{today_cn_str()}.csv"
                self._send_bytes(200, data, "text/csv; charset=utf-8", filename=fname)
                return

            payments = fetch_scoped_payments(
                conn, user, date_from=date_from, date_to=date_to, store_id=store_id
            )
            debts = build_debts_summary(conn, user, store_id=store_id)
            summary = build_summary(
                conn, user, date_from=date_from, date_to=date_to, store_id=store_id
            )
            data = export_excel_xls_bytes(
                company_name=tenant["company_name"],
                records=records,
                payments=payments,
                debts_clients=debts["clients"],
                store_summary=summary["by_store"],
                store_names=store_names,
            )
            fname = f"贵金属收货财务报表_{today_cn_str()}.xls"
            self._send_bytes(200, data, "application/vnd.ms-excel; charset=utf-8", filename=fname)


def create_server(
    host: str = "0.0.0.0",
    port: int = 8080,
    db_path: Optional[str] = None,
    jwt_secret: Optional[str] = None,
    market_service: Optional[MarketService] = None,
    seed_demo: bool = True,
) -> ERPServer:
    resolved_db = db_path or os.environ.get(
        "DB_PATH", os.path.join(BACKEND_DIR, "data", "precious_metal_erp.db")
    )
    init_db(resolved_db, seed_demo=seed_demo)
    return ERPServer(
        (host, int(port)),
        db_path=resolved_db,
        jwt_secret=jwt_secret,
        market_service=market_service,
    )


def main() -> int:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8080"))
    db_path = os.environ.get(
        "DB_PATH", os.path.join(BACKEND_DIR, "data", "precious_metal_erp.db")
    )
    server = create_server(host=host, port=port, db_path=db_path)
    print(f"PreciousMetalERP v{APP_VERSION} listening on http://{host}:{port}")
    print(f"Database: {db_path}")
    print("Demo login: company_code=DEMO2026 | boss/123456 | sales1/123456 | sales2/123456")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
