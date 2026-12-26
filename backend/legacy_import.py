"""Legacy importer for C# XmlSerializer ledger.dat / scrap_receiving_data.xml."""

import sqlite3
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Tuple

from db import (
    gen_id,
    gen_payment_id,
    gen_record_id,
    next_version,
    normalize_weight_kg,
    today_cn_str,
    utc_now_iso,
)


def _strip_ns(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def _child_text(elem: ET.Element, name: str, default: str = "") -> str:
    for child in elem:
        if _strip_ns(child.tag) == name:
            return (child.text or "").strip()
    return default


def _safe_float(text: str, default: float = 0.0) -> float:
    try:
        if not text:
            return default
        return float(text.strip())
    except Exception:
        return default


def _safe_int(text: str, default: int = 0) -> int:
    try:
        if not text:
            return default
        return int(float(text.strip()))
    except Exception:
        return default


def parse_legacy_xml(xml_text: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse C# XmlSerializer ReceiveStore XML into (zones, records)."""
    if not xml_text or not xml_text.strip():
        raise ValueError("导入文件内容为空")
    cleaned = xml_text.lstrip("\ufeff").strip()
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError as exc:
        raise ValueError(f"XML 格式解析失败: {exc}") from exc

    if _strip_ns(root.tag) != "ReceiveStore":
        raise ValueError(f"不支持的根节点 <{_strip_ns(root.tag)}>，需要 <ReceiveStore>")

    zones: List[Dict[str, Any]] = []
    records: List[Dict[str, Any]] = []

    for section in root:
        sec_tag = _strip_ns(section.tag)
        if sec_tag == "Zones":
            for z_el in section:
                if _strip_ns(z_el.tag) != "ZoneConfig":
                    continue
                name = _child_text(z_el, "Name")
                if not name:
                    continue
                zones.append(
                    {
                        "name": name,
                        "subtitle": _child_text(z_el, "Subtitle"),
                        "color_index": _safe_int(_child_text(z_el, "ColorIndex"), 0) % 8,
                    }
                )
        elif sec_tag == "Records":
            for r_el in section:
                if _strip_ns(r_el.tag) != "ReceiveRecord":
                    continue
                rec_id = _child_text(r_el, "Id")
                receive_date = _child_text(r_el, "ReceiveDate") or today_cn_str()
                zone = _child_text(r_el, "Zone") or "下炉料"
                item_name = _child_text(r_el, "ItemName") or "未命名货品"
                weight_value = _safe_float(_child_text(r_el, "WeightValue"), 0.0)
                weight_unit = _child_text(r_el, "WeightUnit") or "kg"
                unit_price = _safe_float(_child_text(r_el, "UnitPricePerKg"), 0.0)
                client_name = _child_text(r_el, "ClientName")
                settle_status = _child_text(r_el, "SettleStatus") or "未结算"
                stock_status = _child_text(r_el, "StockStatus") or "在库"
                amount = _safe_float(_child_text(r_el, "Amount"), 0.0)
                notes = _child_text(r_el, "Notes")

                weight_kg = normalize_weight_kg(weight_value, weight_unit)
                if amount <= 0 and weight_kg > 0 and unit_price > 0:
                    amount = round(weight_kg * unit_price, 2)
                else:
                    amount = round(amount, 2)

                records.append(
                    {
                        "id": rec_id or gen_record_id(receive_date),
                        "receive_date": receive_date,
                        "zone": zone,
                        "item_name": item_name,
                        "weight_value": weight_value,
                        "weight_unit": weight_unit,
                        "weight_kg": weight_kg,
                        "unit_price_per_kg": round(unit_price, 2),
                        "client_name": client_name,
                        "settle_status": settle_status,
                        "stock_status": stock_status,
                        "amount": amount,
                        "notes": notes,
                    }
                )

    return zones, records


def import_legacy_xml(
    conn: sqlite3.Connection,
    tenant_id: str,
    store_id: str,
    operator_user: Dict[str, Any],
    xml_text: str,
) -> Dict[str, Any]:
    """Import parsed legacy zones and records with deduplication into a tenant & store."""
    parsed_zones, parsed_records = parse_legacy_xml(xml_text)

    existing_zones = {
        row["name"]
        for row in conn.execute(
            "SELECT name FROM zones WHERE tenant_id = ? AND deleted = 0",
            (tenant_id,),
        ).fetchall()
    }
    max_sort_row = conn.execute(
        "SELECT COALESCE(MAX(sort_order), -1) AS m FROM zones WHERE tenant_id = ? AND deleted = 0",
        (tenant_id,),
    ).fetchone()
    next_sort = int(max_sort_row["m"]) + 1 if max_sort_row else 0

    now = utc_now_iso()
    imported_zones = 0

    # Ensure both declared zones and any zone referenced by records exist
    all_zone_defs = list(parsed_zones)
    declared_names = {z["name"] for z in all_zone_defs}
    for r in parsed_records:
        if r["zone"] and r["zone"] not in declared_names:
            declared_names.add(r["zone"])
            all_zone_defs.append(
                {
                    "name": r["zone"],
                    "subtitle": "旧版导入货区",
                    "color_index": next_sort % 8,
                }
            )

    for z in all_zone_defs:
        if z["name"] in existing_zones:
            continue
        zid = gen_id("zn")
        ver = next_version(conn, tenant_id)
        conn.execute(
            """
            INSERT INTO zones (id, tenant_id, name, subtitle, color_index, sort_order, version, updated_at, deleted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (zid, tenant_id, z["name"], z["subtitle"], z["color_index"], next_sort, ver, now),
        )
        existing_zones.add(z["name"])
        next_sort += 1
        imported_zones += 1

    imported_records = 0
    skipped_duplicates = 0
    imported_ids: List[str] = []

    op_id = operator_user.get("id", "")
    op_name = operator_user.get("display_name") or operator_user.get("username", "")

    for r in parsed_records:
        dup = conn.execute(
            "SELECT id, deleted FROM records WHERE tenant_id = ? AND id = ?",
            (tenant_id, r["id"]),
        ).fetchone()
        if dup and int(dup["deleted"]) == 0:
            skipped_duplicates += 1
            continue

        raw_status = r["settle_status"]
        amount = round(float(r["amount"]), 2)
        if raw_status in ("已结算", "已结清"):
            settle_status = "已结清"
            paid_amount = amount
            debt_amount = 0.0
        elif raw_status in ("部分结算", "部分结款"):
            settle_status = "部分结款"
            paid_amount = 0.0
            debt_amount = amount
        elif raw_status == "已付定金":
            settle_status = "已付定金"
            paid_amount = 0.0
            debt_amount = amount
        else:
            settle_status = "待核算" if amount <= 0 else "未结算"
            paid_amount = 0.0
            debt_amount = amount

        ver = next_version(conn, tenant_id)
        if dup and int(dup["deleted"]) == 1:
            # Re-activate soft-deleted record with legacy data
            conn.execute(
                """
                UPDATE records SET
                    store_id=?, salesperson_id=?, salesperson_name=?, receive_date=?,
                    zone=?, item_name=?, weight_value=?, weight_unit=?, weight_kg=?,
                    strategy_id='', strategy_snapshot='旧版桌面台账迁移', metal_grade=0,
                    unit_price_per_kg=?, amount=?, paid_amount=?, debt_amount=?,
                    client_name=?, client_phone='', client_tier='normal',
                    settle_status=?, stock_status=?, due_date='', notes=?,
                    version=?, updated_at=?, deleted=0
                WHERE tenant_id=? AND id=?
                """,
                (
                    store_id,
                    op_id,
                    op_name,
                    r["receive_date"],
                    r["zone"],
                    r["item_name"],
                    r["weight_value"],
                    r["weight_unit"],
                    r["weight_kg"],
                    r["unit_price_per_kg"],
                    amount,
                    paid_amount,
                    debt_amount,
                    r["client_name"],
                    settle_status,
                    r["stock_status"],
                    r["notes"],
                    ver,
                    now,
                    tenant_id,
                    r["id"],
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO records (
                    id, tenant_id, store_id, salesperson_id, salesperson_name, receive_date,
                    zone, item_name, weight_value, weight_unit, weight_kg, strategy_id,
                    strategy_snapshot, metal_grade, unit_price_per_kg, amount, paid_amount,
                    debt_amount, client_name, client_phone, client_tier, settle_status,
                    stock_status, due_date, notes, version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '旧版桌面台账迁移', 0, ?, ?, ?, ?, ?, '', 'normal', ?, ?, '', ?, ?, ?, ?, 0)
                """,
                (
                    r["id"],
                    tenant_id,
                    store_id,
                    op_id,
                    op_name,
                    r["receive_date"],
                    r["zone"],
                    r["item_name"],
                    r["weight_value"],
                    r["weight_unit"],
                    r["weight_kg"],
                    r["unit_price_per_kg"],
                    amount,
                    paid_amount,
                    debt_amount,
                    r["client_name"],
                    settle_status,
                    r["stock_status"],
                    r["notes"],
                    ver,
                    now,
                    now,
                ),
            )

        # Create a matching full payment entry for already settled legacy records
        if settle_status == "已结清" and amount > 0:
            pid = gen_payment_id(r["receive_date"])
            pver = next_version(conn, tenant_id)
            conn.execute(
                """
                INSERT INTO payments (
                    id, tenant_id, store_id, record_id, client_name, direction, pay_type,
                    amount, pay_method, pay_date, operator_id, operator_name, notes,
                    version, created_at, updated_at, deleted
                ) VALUES (?, ?, ?, ?, ?, 'payable_out', 'full', ?, '旧版迁入结清', ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    pid,
                    tenant_id,
                    store_id,
                    r["id"],
                    r["client_name"],
                    amount,
                    r["receive_date"],
                    op_id,
                    op_name,
                    "旧版台账导入自动补录已结清流水",
                    pver,
                    now,
                    now,
                ),
            )

        imported_records += 1
        imported_ids.append(r["id"])

    return {
        "imported_records": imported_records,
        "skipped_duplicates": skipped_duplicates,
        "imported_zones": imported_zones,
        "total_in_file": len(parsed_records),
        "imported_ids": imported_ids,
    }
