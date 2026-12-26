"""Multi-tenant SQLite database layer with WAL mode, foreign keys, sync_seq, and DEMO2026 seeding."""

import datetime
import json
import os
import secrets
import sqlite3
import string
import threading
from contextlib import contextmanager
from typing import Any, Dict, Iterator, List, Optional, Tuple

from auth import BOSS_PERMISSIONS, DEFAULT_SALES_PERMISSIONS, hash_password, normalize_permissions

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    company_name TEXT NOT NULL,
    receipt_title TEXT NOT NULL,
    receipt_footer TEXT NOT NULL,
    contact_phone TEXT NOT NULL DEFAULT '',
    invite_code TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_seq (
    tenant_id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stores (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    store_id TEXT NOT NULL DEFAULT '',
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'sales',
    permissions_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    UNIQUE(tenant_id, username),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS zones (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    color_index INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pricing_strategies (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    metal_symbol TEXT NOT NULL,
    zone_name TEXT NOT NULL DEFAULT '',
    calc_mode TEXT NOT NULL DEFAULT 'grade_linked',
    grade_unit TEXT NOT NULL DEFAULT 'g_per_kg',
    default_grade REAL NOT NULL DEFAULT 0,
    coeff REAL NOT NULL DEFAULT 0.9,
    deduct_per_metal_unit REAL NOT NULL DEFAULT 0,
    process_fee_per_kg REAL NOT NULL DEFAULT 0,
    vip_bonus_pct REAL NOT NULL DEFAULT 0,
    floor_price_per_kg REAL NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS records (
    id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    store_id TEXT NOT NULL,
    salesperson_id TEXT NOT NULL DEFAULT '',
    salesperson_name TEXT NOT NULL DEFAULT '',
    receive_date TEXT NOT NULL,
    zone TEXT NOT NULL,
    item_name TEXT NOT NULL,
    weight_value REAL NOT NULL DEFAULT 0,
    weight_unit TEXT NOT NULL DEFAULT 'kg',
    weight_kg REAL NOT NULL DEFAULT 0,
    strategy_id TEXT NOT NULL DEFAULT '',
    strategy_snapshot TEXT NOT NULL DEFAULT '',
    metal_grade REAL NOT NULL DEFAULT 0,
    unit_price_per_kg REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    debt_amount REAL NOT NULL DEFAULT 0,
    client_name TEXT NOT NULL DEFAULT '',
    client_phone TEXT NOT NULL DEFAULT '',
    client_tier TEXT NOT NULL DEFAULT 'normal',
    settle_status TEXT NOT NULL DEFAULT '未结算',
    stock_status TEXT NOT NULL DEFAULT '在库',
    due_date TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    store_id TEXT NOT NULL DEFAULT '',
    record_id TEXT NOT NULL DEFAULT '',
    client_name TEXT NOT NULL DEFAULT '',
    direction TEXT NOT NULL DEFAULT 'payable_out',
    pay_type TEXT NOT NULL DEFAULT 'installment',
    amount REAL NOT NULL DEFAULT 0,
    pay_method TEXT NOT NULL DEFAULT '银行转账',
    pay_date TEXT NOT NULL,
    operator_id TEXT NOT NULL DEFAULT '',
    operator_name TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_stores_tenant_ver ON stores(tenant_id, version);
CREATE INDEX IF NOT EXISTS idx_users_tenant_ver ON users(tenant_id, version);
CREATE INDEX IF NOT EXISTS idx_zones_tenant_ver ON zones(tenant_id, version);
CREATE INDEX IF NOT EXISTS idx_strategies_tenant_ver ON pricing_strategies(tenant_id, version);
CREATE INDEX IF NOT EXISTS idx_records_tenant_ver ON records(tenant_id, version);
CREATE INDEX IF NOT EXISTS idx_records_tenant_date ON records(tenant_id, receive_date);
CREATE INDEX IF NOT EXISTS idx_records_tenant_store ON records(tenant_id, store_id);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_rec ON payments(tenant_id, record_id);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_ver ON payments(tenant_id, version);
"""

_DB_WRITE_LOCK = threading.RLock()


def utc_now_iso() -> str:
    return (
        datetime.datetime.now(datetime.timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def today_cn_str() -> str:
    tz_cn = datetime.timezone(datetime.timedelta(hours=8))
    return datetime.datetime.now(tz_cn).strftime("%Y-%m-%d")


def gen_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


def gen_record_id(receive_date: Optional[str] = None) -> str:
    day = (receive_date or today_cn_str()).replace("-", "")
    if len(day) != 8 or not day.isdigit():
        day = today_cn_str().replace("-", "")
    suffix = secrets.token_hex(3).upper()
    return f"SH{day}{suffix}"


def gen_payment_id(pay_date: Optional[str] = None) -> str:
    day = (pay_date or today_cn_str()).replace("-", "")
    if len(day) != 8 or not day.isdigit():
        day = today_cn_str().replace("-", "")
    suffix = secrets.token_hex(3).upper()
    return f"PAY{day}{suffix}"


def gen_invite_code(conn: sqlite3.Connection) -> str:
    alphabet = string.ascii_uppercase + string.digits
    for _ in range(32):
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        row = conn.execute("SELECT 1 FROM tenants WHERE invite_code = ?", (code,)).fetchone()
        if not row:
            return code
    return "CO" + secrets.token_hex(3).upper()


def normalize_weight_kg(weight_value: float, weight_unit: str) -> float:
    val = float(weight_value or 0.0)
    unit = (weight_unit or "kg").strip().lower()
    if unit == "g":
        return round(val / 1000.0, 6)
    if unit in ("t", "ton"):
        return round(val * 1000.0, 6)
    if unit in ("jin", "斤"):
        return round(val * 0.5, 6)
    return round(val, 6)


def connect(db_path: str) -> sqlite3.Connection:
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


@contextmanager
def db_session(db_path: str, write: bool = False) -> Iterator[sqlite3.Connection]:
    if write:
        with _DB_WRITE_LOCK:
            conn = connect(db_path)
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()
    else:
        conn = connect(db_path)
        try:
            yield conn
        finally:
            conn.close()


def next_version(conn: sqlite3.Connection, tenant_id: str) -> int:
    conn.execute(
        "INSERT OR IGNORE INTO sync_seq (tenant_id, seq) VALUES (?, 0)",
        (tenant_id,),
    )
    conn.execute(
        "UPDATE sync_seq SET seq = seq + 1 WHERE tenant_id = ?",
        (tenant_id,),
    )
    row = conn.execute(
        "SELECT seq FROM sync_seq WHERE tenant_id = ?", (tenant_id,)
    ).fetchone()
    return int(row["seq"]) if row else 1


def current_version(conn: sqlite3.Connection, tenant_id: str) -> int:
    row = conn.execute(
        "SELECT seq FROM sync_seq WHERE tenant_id = ?", (tenant_id,)
    ).fetchone()
    return int(row["seq"]) if row else 0


def recompute_record_payment_state(
    conn: sqlite3.Connection,
    tenant_id: str,
    record_id: str,
    bump_version: bool = True,
) -> Optional[Dict[str, Any]]:
    """Recalculate paid_amount, debt_amount, and settle_status from active payable_out payments."""
    if not record_id:
        return None
    rec = conn.execute(
        "SELECT * FROM records WHERE tenant_id = ? AND id = ?",
        (tenant_id, record_id),
    ).fetchone()
    if not rec:
        return None

    rows = conn.execute(
        """
        SELECT amount, pay_type FROM payments
        WHERE tenant_id = ? AND record_id = ? AND direction = 'payable_out' AND deleted = 0
        """,
        (tenant_id, record_id),
    ).fetchall()

    total_paid = round(sum(float(r["amount"]) for r in rows), 2)
    amount = round(float(rec["amount"]), 2)
    debt = round(max(0.0, amount - total_paid), 2)

    if amount <= 0 and total_paid <= 0:
        status = "待核算"
    elif total_paid <= 0:
        status = "未结算"
    elif total_paid >= amount and amount > 0:
        status = "已结清"
        debt = 0.0
    else:
        if len(rows) == 1 and rows[0]["pay_type"] == "deposit":
            status = "已付定金"
        else:
            status = "部分结款"

    now = utc_now_iso()
    ver = next_version(conn, tenant_id) if bump_version else int(rec["version"])
    conn.execute(
        """
        UPDATE records
        SET paid_amount = ?, debt_amount = ?, settle_status = ?, version = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
        """,
        (total_paid, debt, status, ver, now, tenant_id, record_id),
    )
    updated = conn.execute(
        "SELECT * FROM records WHERE tenant_id = ? AND id = ?",
        (tenant_id, record_id),
    ).fetchone()
    return dict(updated) if updated else None


def create_default_zones(
    conn: sqlite3.Connection, tenant_id: str, include_extra_demo_zone: bool = False
) -> List[Dict[str, Any]]:
    defaults: List[Tuple[str, str, int, int]] = [
        ("下炉料", "熔炼入炉", 0, 0),
        ("非下炉料", "拆解/分选", 1, 1),
        ("分金料", "提纯精炼", 2, 2),
    ]
    if include_extra_demo_zone:
        defaults.append(("钯银专线", "催化剂/银浆", 4, 3))
    now = utc_now_iso()
    created: List[Dict[str, Any]] = []
    for name, subtitle, color_idx, sort_order in defaults:
        zid = f"zn_demo_{sort_order + 1}" if tenant_id == "ten_demo2026" else gen_id("zn")
        ver = next_version(conn, tenant_id)
        conn.execute(
            """
            INSERT INTO zones (id, tenant_id, name, subtitle, color_index, sort_order, version, updated_at, deleted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (zid, tenant_id, name, subtitle, color_idx, sort_order, ver, now),
        )
        created.append(
            {
                "id": zid,
                "tenant_id": tenant_id,
                "name": name,
                "subtitle": subtitle,
                "color_index": color_idx,
                "sort_order": sort_order,
                "version": ver,
                "updated_at": now,
                "deleted": 0,
            }
        )
    return created


def create_default_strategies(
    conn: sqlite3.Connection, tenant_id: str, demo_mode: bool = False
) -> List[Dict[str, Any]]:
    silver_zone = "钯银专线" if demo_mode else "分金料"
    specs = [
        {
            "id": "ps_demo_au" if demo_mode else gen_id("ps"),
            "name": "镀金IC芯片 · 沪金联动策略",
            "metal_symbol": "AU0",
            "zone_name": "分金料",
            "calc_mode": "grade_linked",
            "grade_unit": "g_per_kg",
            "default_grade": 2.2,
            "coeff": 0.94,
            "deduct_per_metal_unit": 5.0,
            "process_fee_per_kg": 15.0,
            "vip_bonus_pct": 1.0,
            "floor_price_per_kg": 120.0,
            "notes": "沪金主连×系数0.94扣5元/g，按克/公斤含量折算公斤单价",
        },
        {
            "id": "ps_demo_ag" if demo_mode else gen_id("ps"),
            "name": "废银浆/银触点 · 沪银联动策略",
            "metal_symbol": "AG0",
            "zone_name": silver_zone,
            "calc_mode": "grade_linked",
            "grade_unit": "g_per_kg",
            "default_grade": 350.0,
            "coeff": 0.92,
            "deduct_per_metal_unit": 0.15,
            "process_fee_per_kg": 25.0,
            "vip_bonus_pct": 1.5,
            "floor_price_per_kg": 80.0,
            "notes": "沪银主连折合元/克×系数0.92扣0.15元/g，扣加工费25元/kg",
        },
        {
            "id": "ps_demo_cu" if demo_mode else gen_id("ps"),
            "name": "高纯紫铜线/覆铜板 · 沪铜联动策略",
            "metal_symbol": "CU0",
            "zone_name": "下炉料",
            "calc_mode": "grade_linked",
            "grade_unit": "pct",
            "default_grade": 85.0,
            "coeff": 0.91,
            "deduct_per_metal_unit": 1.2,
            "process_fee_per_kg": 3.0,
            "vip_bonus_pct": 1.0,
            "floor_price_per_kg": 30.0,
            "notes": "沪铜主连(元/吨÷1000)×系数0.91扣1.2元/kg，按含铜%折算",
        },
        {
            "id": "ps_demo_pd" if demo_mode else gen_id("ps"),
            "name": "MLCC钯银电容/钯碳 · 广期钯联动策略",
            "metal_symbol": "PD0",
            "zone_name": silver_zone,
            "calc_mode": "grade_linked",
            "grade_unit": "g_per_kg",
            "default_grade": 4.5,
            "coeff": 0.88,
            "deduct_per_metal_unit": 6.0,
            "process_fee_per_kg": 30.0,
            "vip_bonus_pct": 1.2,
            "floor_price_per_kg": 100.0,
            "notes": "广期钯主连×系数0.88扣6元/g，按钯含量g/kg折算公斤单价",
        },
    ]
    now = utc_now_iso()
    created: List[Dict[str, Any]] = []
    for sp in specs:
        ver = next_version(conn, tenant_id)
        conn.execute(
            """
            INSERT INTO pricing_strategies (
                id, tenant_id, name, metal_symbol, zone_name, calc_mode, grade_unit,
                default_grade, coeff, deduct_per_metal_unit, process_fee_per_kg,
                vip_bonus_pct, floor_price_per_kg, enabled, notes, version, updated_at, deleted
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0)
            """,
            (
                sp["id"],
                tenant_id,
                sp["name"],
                sp["metal_symbol"],
                sp["zone_name"],
                sp["calc_mode"],
                sp["grade_unit"],
                sp["default_grade"],
                sp["coeff"],
                sp["deduct_per_metal_unit"],
                sp["process_fee_per_kg"],
                sp["vip_bonus_pct"],
                sp["floor_price_per_kg"],
                sp["notes"],
                ver,
                now,
            ),
        )
        row = dict(sp)
        row.update({"tenant_id": tenant_id, "enabled": 1, "version": ver, "updated_at": now, "deleted": 0})
        created.append(row)
    return created


def seed_demo_tenant(conn: sqlite3.Connection) -> None:
    """Seed the built-in DEMO2026 tenant with 3 stores, 3 users, 4 zones, 4 strategies, 12 records, 8 payments."""
    exists = conn.execute(
        "SELECT id FROM tenants WHERE invite_code = 'DEMO2026'"
    ).fetchone()
    if exists:
        return

    tid = "ten_demo2026"
    now = utc_now_iso()

    conn.execute(
        """
        INSERT INTO tenants (
            id, company_name, receipt_title, receipt_footer, contact_phone,
            invite_code, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            tid,
            "宏盛贵金属回收有限公司",
            "贵金属废料收货入库凭证",
            "宏盛贵金属废料回收 | 联系电话：138-0000-8888 | 持光谱仪上门 · 当场结款",
            "13800008888",
            "DEMO2026",
            now,
            now,
        ),
    )
    conn.execute("INSERT OR IGNORE INTO sync_seq (tenant_id, seq) VALUES (?, 0)", (tid,))

    # 3 Stores
    stores = [
        ("st_demo_sz", "深圳华强总店", "深圳市福田区华强北电子城A座108", "13800008888"),
        ("st_demo_dg", "东莞长安分店", "东莞市长安镇振安东路88号", "13800008802"),
        ("st_demo_gz", "广州番禺分店", "广州市番禺区沙湾珠宝工业园B区12号", "13800008803"),
    ]
    for sid, name, addr, phone in stores:
        ver = next_version(conn, tid)
        conn.execute(
            """
            INSERT INTO stores (id, tenant_id, name, address, phone, status, version, updated_at, deleted)
            VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 0)
            """,
            (sid, tid, name, addr, phone, ver, now),
        )

    # 3 Users (password: 123456)
    pwd_hash = hash_password("123456")
    users = [
        (
            "usr_demo_boss",
            "st_demo_sz",
            "boss",
            "王总",
            "13800008888",
            "boss",
            BOSS_PERMISSIONS,
        ),
        (
            "usr_demo_sales1",
            "st_demo_sz",
            "sales1",
            "李明",
            "13800008811",
            "sales",
            DEFAULT_SALES_PERMISSIONS,
        ),
        (
            "usr_demo_sales2",
            "st_demo_dg",
            "sales2",
            "陈强",
            "13800008822",
            "sales",
            DEFAULT_SALES_PERMISSIONS,
        ),
    ]
    for uid, sid, uname, dname, phone, role, perms in users:
        ver = next_version(conn, tid)
        conn.execute(
            """
            INSERT INTO users (
                id, tenant_id, store_id, username, password_hash, display_name,
                phone, role, permissions_json, status, version, created_at, updated_at, deleted
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 0)
            """,
            (
                uid,
                tid,
                sid,
                uname,
                pwd_hash,
                dname,
                phone,
                role,
                json.dumps(normalize_permissions(role, perms), ensure_ascii=False),
                ver,
                now,
                now,
            ),
        )

    # 4 Zones & 4 Pricing Strategies
    create_default_zones(conn, tid, include_extra_demo_zone=True)
    create_default_strategies(conn, tid, demo_mode=True)

    # 12 realistic industry receiving records
    demo_records = [
        {
            "id": "SH202612150001",
            "store_id": "st_demo_sz",
            "salesperson_id": "usr_demo_sales1",
            "salesperson_name": "李明",
            "receive_date": "2026-12-15",
            "zone": "分金料",
            "item_name": "BGA镀金IC芯片",
            "weight_value": 42.5,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_au",
            "strategy_snapshot": "AU0@787.50 ×0.94 品位2.2g/kg [VIP]",
            "metal_grade": 2.2,
            "unit_price_per_kg": 1617.06,
            "amount": 68725.05,
            "client_name": "深圳华强林老板",
            "client_phone": "13912345678",
            "client_tier": "vip",
            "stock_status": "在库",
            "due_date": "2026-12-20",
            "notes": "BGA镀金芯片，手持光谱实测金2.2g/kg，干料无杂质",
        },
        {
            "id": "SH202612160002",
            "store_id": "st_demo_sz",
            "salesperson_id": "usr_demo_sales1",
            "salesperson_name": "李明",
            "receive_date": "2026-12-16",
            "zone": "下炉料",
            "item_name": "通信基站镀金主板",
            "weight_value": 185.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_au",
            "strategy_snapshot": "AU0@787.50 ×0.94 品位0.45g/kg",
            "metal_grade": 0.45,
            "unit_price_per_kg": 315.86,
            "amount": 58434.10,
            "client_name": "宝安兴旺电子回收",
            "client_phone": "13922334455",
            "client_tier": "normal",
            "stock_status": "已出库",
            "due_date": "2026-12-22",
            "notes": "拆机基站板，已去散热铝块，整批入炉",
        },
        {
            "id": "SH202612170003",
            "store_id": "st_demo_dg",
            "salesperson_id": "usr_demo_sales2",
            "salesperson_name": "陈强",
            "receive_date": "2026-12-17",
            "zone": "钯银专线",
            "item_name": "光伏正银废银浆",
            "weight_value": 18.4,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_ag",
            "strategy_snapshot": "AG0@10281.00 ×0.92 品位620g/kg [VIP]",
            "metal_grade": 620.0,
            "unit_price_per_kg": 5832.16,
            "amount": 107311.74,
            "client_name": "东莞新能源周总",
            "client_phone": "13688881122",
            "client_tier": "vip",
            "stock_status": "已出库",
            "due_date": "2026-12-25",
            "notes": "原封罐装银浆，烧失后实测含银62%",
        },
        {
            "id": "SH202612180004",
            "store_id": "st_demo_dg",
            "salesperson_id": "usr_demo_sales2",
            "salesperson_name": "陈强",
            "receive_date": "2026-12-18",
            "zone": "下炉料",
            "item_name": "高纯紫铜线缆边料",
            "weight_value": 0.62,
            "weight_unit": "t",
            "strategy_id": "ps_demo_cu",
            "strategy_snapshot": "CU0@93590.00 ×0.91 品位94%",
            "metal_grade": 94.0,
            "unit_price_per_kg": 75.93,
            "amount": 47076.60,
            "client_name": "虎门顺达五金行",
            "client_phone": "13533445566",
            "client_tier": "normal",
            "stock_status": "已出库",
            "due_date": "2026-12-20",
            "notes": "剥皮光亮紫铜，折合620kg",
        },
        {
            "id": "SH202612190005",
            "store_id": "st_demo_gz",
            "salesperson_id": "usr_demo_boss",
            "salesperson_name": "王总",
            "receive_date": "2026-12-19",
            "zone": "钯银专线",
            "item_name": "MLCC多层贴片电容",
            "weight_value": 36.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_pd",
            "strategy_snapshot": "PD0@226.00 ×0.88 品位5.2g/kg [VIP]",
            "metal_grade": 5.2,
            "unit_price_per_kg": 984.33,
            "amount": 35435.88,
            "client_name": "番禺金鼎元器件厂",
            "client_phone": "13799001122",
            "client_tier": "vip",
            "stock_status": "在库",
            "due_date": "2026-12-24",
            "notes": "高容值钯银端头电容，钯实测5.2g/kg",
        },
        {
            "id": "SH202612200006",
            "store_id": "st_demo_sz",
            "salesperson_id": "usr_demo_boss",
            "salesperson_name": "王总",
            "receive_date": "2026-12-20",
            "zone": "分金料",
            "item_name": "半导体绑定金线废丝",
            "weight_value": 1250.0,
            "weight_unit": "g",
            "strategy_id": "ps_demo_au",
            "strategy_snapshot": "AU0@787.50 ×0.94 品位28g/kg [VIP]",
            "metal_grade": 28.0,
            "unit_price_per_kg": 20776.68,
            "amount": 25970.85,
            "client_name": "龙岗封装厂赵工",
            "client_phone": "13823456789",
            "client_tier": "vip",
            "stock_status": "在库",
            "due_date": "2026-12-23",
            "notes": "键合机剪脚料，1250g折合1.25kg",
        },
        {
            "id": "SH202612210007",
            "store_id": "st_demo_dg",
            "salesperson_id": "usr_demo_sales2",
            "salesperson_name": "陈强",
            "receive_date": "2026-12-21",
            "zone": "非下炉料",
            "item_name": "服务器金手指内存条",
            "weight_value": 28.5,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_au",
            "strategy_snapshot": "AU0@787.50 ×0.94 品位1.45g/kg",
            "metal_grade": 1.45,
            "unit_price_per_kg": 1051.11,
            "amount": 29956.64,
            "client_name": "长安凯旋机房回收",
            "client_phone": "13966778899",
            "client_tier": "normal",
            "stock_status": "在库",
            "due_date": "2026-12-29",
            "notes": "DDR4纯金手指条，已去马甲散热片",
        },
        {
            "id": "SH202612220008",
            "store_id": "st_demo_gz",
            "salesperson_id": "usr_demo_boss",
            "salesperson_name": "王总",
            "receive_date": "2026-12-22",
            "zone": "钯银专线",
            "item_name": "工业镀银继电器触点",
            "weight_value": 52.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_ag",
            "strategy_snapshot": "AG0@10281.00 ×0.92 品位280g/kg",
            "metal_grade": 280.0,
            "unit_price_per_kg": 2581.39,
            "amount": 134232.28,
            "client_name": "顺德电气刘老板",
            "client_phone": "13877665544",
            "client_tier": "normal",
            "stock_status": "已出库",
            "due_date": "2026-12-28",
            "notes": "氧化银镉触点，已去铜脚",
        },
        {
            "id": "SH202612230009",
            "store_id": "st_demo_sz",
            "salesperson_id": "usr_demo_sales1",
            "salesperson_name": "李明",
            "receive_date": "2026-12-23",
            "zone": "非下炉料",
            "item_name": "废镀银航空接插件",
            "weight_value": 95.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_ag",
            "strategy_snapshot": "AG0@10281.00 ×0.92 品位32g/kg",
            "metal_grade": 32.0,
            "unit_price_per_kg": 272.87,
            "amount": 25922.65,
            "client_name": "深圳华强林老板",
            "client_phone": "13912345678",
            "client_tier": "vip",
            "stock_status": "在库",
            "due_date": "2026-12-30",
            "notes": "军工拆机镀银插针，底材黄铜",
        },
        {
            "id": "SH202612240010",
            "store_id": "st_demo_dg",
            "salesperson_id": "usr_demo_sales2",
            "salesperson_name": "陈强",
            "receive_date": "2026-12-24",
            "zone": "下炉料",
            "item_name": "覆铜板铣边料",
            "weight_value": 420.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_cu",
            "strategy_snapshot": "CU0@93590.00 ×0.91 品位68%",
            "metal_grade": 68.0,
            "unit_price_per_kg": 54.09,
            "amount": 22717.80,
            "client_name": "厚街线路板厂吴生",
            "client_phone": "13611223344",
            "client_tier": "normal",
            "stock_status": "在库",
            "due_date": "2026-12-31",
            "notes": "双面FR4边角料，含铜率68%",
        },
        {
            "id": "SH202612250011",
            "store_id": "st_demo_gz",
            "salesperson_id": "usr_demo_boss",
            "salesperson_name": "王总",
            "receive_date": "2026-12-25",
            "zone": "钯银专线",
            "item_name": "化工废钯碳催化剂",
            "weight_value": 24.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_pd",
            "strategy_snapshot": "PD0@226.00 ×0.88 品位15g/kg [VIP]",
            "metal_grade": 15.0,
            "unit_price_per_kg": 2897.57,
            "amount": 69541.68,
            "client_name": "南沙精细化工徐总",
            "client_phone": "13955667788",
            "client_tier": "vip",
            "stock_status": "在库",
            "due_date": "2027-01-03",
            "notes": "干基含钯1.5%(15g/kg)，含水率已扣除",
        },
        {
            "id": "SH202612260012",
            "store_id": "st_demo_sz",
            "salesperson_id": "usr_demo_sales1",
            "salesperson_name": "李明",
            "receive_date": "2026-12-26",
            "zone": "分金料",
            "item_name": "手机主板镀金屏蔽罩",
            "weight_value": 64.0,
            "weight_unit": "kg",
            "strategy_id": "ps_demo_au",
            "strategy_snapshot": "AU0@787.50 ×0.94 品位0.95g/kg",
            "metal_grade": 0.95,
            "unit_price_per_kg": 683.49,
            "amount": 43743.36,
            "client_name": "华强北阿辉手机料",
            "client_phone": "13899887766",
            "client_tier": "normal",
            "stock_status": "在库",
            "due_date": "2027-01-02",
            "notes": "拆机镀金焊盘，当日现称入库",
        },
    ]

    for r in demo_records:
        ver = next_version(conn, tid)
        wkg = normalize_weight_kg(r["weight_value"], r["weight_unit"])
        amt = round(float(r["amount"]), 2)
        conn.execute(
            """
            INSERT INTO records (
                id, tenant_id, store_id, salesperson_id, salesperson_name, receive_date,
                zone, item_name, weight_value, weight_unit, weight_kg, strategy_id,
                strategy_snapshot, metal_grade, unit_price_per_kg, amount, paid_amount,
                debt_amount, client_name, client_phone, client_tier, settle_status,
                stock_status, due_date, notes, version, created_at, updated_at, deleted
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '未结算', ?, ?, ?, ?, ?, ?, 0)
            """,
            (
                r["id"],
                tid,
                r["store_id"],
                r["salesperson_id"],
                r["salesperson_name"],
                r["receive_date"],
                r["zone"],
                r["item_name"],
                r["weight_value"],
                r["weight_unit"],
                wkg,
                r["strategy_id"],
                r["strategy_snapshot"],
                r["metal_grade"],
                r["unit_price_per_kg"],
                amt,
                amt,
                r["client_name"],
                r["client_phone"],
                r["client_tier"],
                r["stock_status"],
                r["due_date"],
                r["notes"],
                ver,
                now,
                now,
            ),
        )

    # 8 realistic payment records (deposit, installment, full, collection)
    demo_payments = [
        (
            "PAY202612150001",
            "st_demo_sz",
            "SH202612150001",
            "深圳华强林老板",
            "payable_out",
            "deposit",
            30000.00,
            "微信转账",
            "2026-12-15",
            "usr_demo_boss",
            "王总",
            "BGA镀金芯片首笔定金",
        ),
        (
            "PAY202612170002",
            "st_demo_sz",
            "SH202612160002",
            "宝安兴旺电子回收",
            "payable_out",
            "full",
            58434.10,
            "银行转账",
            "2026-12-17",
            "usr_demo_boss",
            "王总",
            "基站主板一次性结清",
        ),
        (
            "PAY202612180003",
            "st_demo_dg",
            "SH202612170003",
            "东莞新能源周总",
            "payable_out",
            "deposit",
            50000.00,
            "公户转账",
            "2026-12-18",
            "usr_demo_sales2",
            "陈强",
            "光伏银浆预付定金",
        ),
        (
            "PAY202612200004",
            "st_demo_dg",
            "SH202612170003",
            "东莞新能源周总",
            "payable_out",
            "installment",
            35000.00,
            "公户转账",
            "2026-12-20",
            "usr_demo_boss",
            "王总",
            "银浆化验出单后二期结款",
        ),
        (
            "PAY202612190005",
            "st_demo_dg",
            "SH202612180004",
            "虎门顺达五金行",
            "payable_out",
            "full",
            47076.60,
            "银行转账",
            "2026-12-19",
            "usr_demo_sales2",
            "陈强",
            "紫铜线缆当场结清",
        ),
        (
            "PAY202612210006",
            "st_demo_gz",
            "SH202612190005",
            "番禺金鼎元器件厂",
            "payable_out",
            "deposit",
            15000.00,
            "支付宝",
            "2026-12-21",
            "usr_demo_boss",
            "王总",
            "MLCC贴片电容定金",
        ),
        (
            "PAY202612230007",
            "st_demo_gz",
            "SH202612220008",
            "顺德电气刘老板",
            "payable_out",
            "full",
            134232.28,
            "公户转账",
            "2026-12-23",
            "usr_demo_boss",
            "王总",
            "镀银触点复称结清",
        ),
        (
            "PAY202612240008",
            "st_demo_sz",
            "",
            "江西贵溪冶炼厂（下游回款）",
            "receivable_in",
            "collection",
            268000.00,
            "公户转账",
            "2026-12-24",
            "usr_demo_boss",
            "王总",
            "12月中旬批次出货精炼回款",
        ),
    ]

    affected_records = set()
    for (
        pid,
        sid,
        rid,
        cname,
        direction,
        ptype,
        amt,
        method,
        pdate,
        op_id,
        op_name,
        notes,
    ) in demo_payments:
        ver = next_version(conn, tid)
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
                tid,
                sid,
                rid,
                cname,
                direction,
                ptype,
                amt,
                method,
                pdate,
                op_id,
                op_name,
                notes,
                ver,
                now,
                now,
            ),
        )
        if rid and direction == "payable_out":
            affected_records.add(rid)

    for rid in sorted(affected_records):
        recompute_record_payment_state(conn, tid, rid, bump_version=False)


def init_db(db_path: str, seed_demo: bool = True) -> None:
    """Initialize SQLite schema and optionally seed the DEMO2026 demonstration tenant."""
    with db_session(db_path, write=True) as conn:
        conn.executescript(SCHEMA_SQL)
        if seed_demo:
            seed_demo_tenant(conn)
