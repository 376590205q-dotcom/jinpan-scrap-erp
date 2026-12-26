"""Multi-dimensional reporting, debt summary, UTF-8 BOM CSV, and 4-sheet SpreadsheetML XLS export."""

import csv
import io
import sqlite3
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape as xml_escape

from auth import effective_permissions, is_boss
from db import today_cn_str


def _scope_clauses(
    user: Dict[str, Any],
    table_alias: str = "",
    store_id: Optional[str] = None,
    is_payment: bool = False,
) -> Tuple[List[str], List[Any]]:
    prefix = f"{table_alias}." if table_alias else ""
    clauses: List[str] = [f"{prefix}tenant_id = ?", f"{prefix}deleted = 0"]
    params: List[Any] = [user["tenant_id"]]

    if is_boss(user):
        if store_id:
            clauses.append(f"{prefix}store_id = ?")
            params.append(store_id)
    else:
        perms = effective_permissions(user)
        if perms.get("view_scope") == "store":
            clauses.append(f"{prefix}store_id = ?")
            params.append(user.get("store_id") or "")
        else:
            if is_payment:
                clauses.append(
                    f"({prefix}operator_id = ? OR {prefix}record_id IN "
                    f"(SELECT id FROM records WHERE tenant_id = ? AND salesperson_id = ? AND deleted = 0))"
                )
                params.extend([user["id"], user["tenant_id"], user["id"]])
            else:
                clauses.append(f"{prefix}salesperson_id = ?")
                params.append(user["id"])
    return clauses, params


def fetch_scoped_records(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    store_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    clauses, params = _scope_clauses(user, store_id=store_id, is_payment=False)
    if date_from:
        clauses.append("receive_date >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("receive_date <= ?")
        params.append(date_to)
    sql = f"SELECT * FROM records WHERE {' AND '.join(clauses)} ORDER BY receive_date DESC, created_at DESC"
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


def fetch_scoped_payments(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    store_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    clauses, params = _scope_clauses(user, store_id=store_id, is_payment=True)
    if date_from:
        clauses.append("pay_date >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("pay_date <= ?")
        params.append(date_to)
    sql = f"SELECT * FROM payments WHERE {' AND '.join(clauses)} ORDER BY pay_date DESC, created_at DESC"
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


def get_store_name_map(conn: sqlite3.Connection, tenant_id: str) -> Dict[str, str]:
    rows = conn.execute(
        "SELECT id, name FROM stores WHERE tenant_id = ?", (tenant_id,)
    ).fetchall()
    return {r["id"]: r["name"] for r in rows}


def build_debts_summary(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    store_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Aggregate payable/paid/debt/overdue metrics per client."""
    records = fetch_scoped_records(conn, user, store_id=store_id)
    today = today_cn_str()

    clients: Dict[str, Dict[str, Any]] = {}
    for r in records:
        cname = (r.get("client_name") or "散户/未命名客户").strip()
        entry = clients.get(cname)
        if not entry:
            entry = {
                "client_name": cname,
                "client_phone": r.get("client_phone") or "",
                "client_tier": r.get("client_tier") or "normal",
                "total_amount": 0.0,
                "paid_amount": 0.0,
                "debt_amount": 0.0,
                "record_count": 0,
                "unsettled_count": 0,
                "overdue_count": 0,
                "records": [],
            }
            clients[cname] = entry
        if not entry["client_phone"] and r.get("client_phone"):
            entry["client_phone"] = r["client_phone"]
        if r.get("client_tier") == "vip":
            entry["client_tier"] = "vip"

        amt = float(r.get("amount") or 0.0)
        paid = float(r.get("paid_amount") or 0.0)
        debt = float(r.get("debt_amount") or 0.0)
        due_date = (r.get("due_date") or "").strip()
        is_overdue = bool(debt > 0.009 and due_date and due_date < today)

        entry["total_amount"] += amt
        entry["paid_amount"] += paid
        entry["debt_amount"] += debt
        entry["record_count"] += 1
        if debt > 0.009 or r.get("settle_status") != "已结清":
            entry["unsettled_count"] += 1
        if is_overdue:
            entry["overdue_count"] += 1
        entry["records"].append(
            {
                "id": r["id"],
                "receive_date": r["receive_date"],
                "item_name": r["item_name"],
                "zone": r["zone"],
                "weight_kg": round(float(r.get("weight_kg") or 0.0), 3),
                "amount": round(amt, 2),
                "paid_amount": round(paid, 2),
                "debt_amount": round(debt, 2),
                "settle_status": r["settle_status"],
                "due_date": due_date,
                "overdue": is_overdue,
            }
        )

    client_list = []
    for c in clients.values():
        c["total_amount"] = round(c["total_amount"], 2)
        c["paid_amount"] = round(c["paid_amount"], 2)
        c["debt_amount"] = round(c["debt_amount"], 2)
        client_list.append(c)

    client_list.sort(key=lambda x: (-x["debt_amount"], -x["total_amount"], x["client_name"]))

    return {
        "as_of_date": today,
        "totals": {
            "client_count": len(client_list),
            "debt_client_count": sum(1 for c in client_list if c["debt_amount"] > 0.009),
            "total_amount": round(sum(c["total_amount"] for c in client_list), 2),
            "paid_amount": round(sum(c["paid_amount"] for c in client_list), 2),
            "debt_amount": round(sum(c["debt_amount"] for c in client_list), 2),
            "overdue_count": sum(c["overdue_count"] for c in client_list),
        },
        "clients": client_list,
    }


def build_summary(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    store_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Build multi-dimensional management summary."""
    records = fetch_scoped_records(conn, user, date_from=date_from, date_to=date_to, store_id=store_id)
    payments = fetch_scoped_payments(conn, user, date_from=date_from, date_to=date_to, store_id=store_id)
    store_names = get_store_name_map(conn, user["tenant_id"])
    today = today_cn_str()

    total_weight_kg = 0.0
    total_amount = 0.0
    total_paid = 0.0
    total_debt = 0.0
    in_stock_count = 0
    in_stock_weight_kg = 0.0
    in_stock_amount = 0.0
    unsettled_count = 0

    by_store: Dict[str, Dict[str, Any]] = {}
    by_sales: Dict[str, Dict[str, Any]] = {}
    by_zone: Dict[str, Dict[str, Any]] = {}
    daily: Dict[str, Dict[str, Any]] = {}
    by_client: Dict[str, Dict[str, Any]] = {}

    for r in records:
        w = float(r.get("weight_kg") or 0.0)
        amt = float(r.get("amount") or 0.0)
        paid = float(r.get("paid_amount") or 0.0)
        debt = float(r.get("debt_amount") or 0.0)

        total_weight_kg += w
        total_amount += amt
        total_paid += paid
        total_debt += debt

        if r.get("stock_status") == "在库":
            in_stock_count += 1
            in_stock_weight_kg += w
            in_stock_amount += amt
        if debt > 0.009 or r.get("settle_status") != "已结清":
            unsettled_count += 1

        # Store bucket
        sid = r.get("store_id") or ""
        sb = by_store.setdefault(
            sid,
            {
                "store_id": sid,
                "store_name": store_names.get(sid, sid or "未分配门店"),
                "record_count": 0,
                "weight_kg": 0.0,
                "amount": 0.0,
                "paid_amount": 0.0,
                "debt_amount": 0.0,
                "collection_amount": 0.0,
            },
        )
        sb["record_count"] += 1
        sb["weight_kg"] += w
        sb["amount"] += amt
        sb["paid_amount"] += paid
        sb["debt_amount"] += debt

        # Salesperson bucket
        sp_id = r.get("salesperson_id") or ""
        sp_name = r.get("salesperson_name") or "未指定"
        spb = by_sales.setdefault(
            sp_id or sp_name,
            {
                "salesperson_id": sp_id,
                "salesperson_name": sp_name,
                "record_count": 0,
                "weight_kg": 0.0,
                "amount": 0.0,
                "paid_amount": 0.0,
                "debt_amount": 0.0,
            },
        )
        spb["record_count"] += 1
        spb["weight_kg"] += w
        spb["amount"] += amt
        spb["paid_amount"] += paid
        spb["debt_amount"] += debt

        # Zone bucket
        zn = r.get("zone") or "未分类"
        zb = by_zone.setdefault(
            zn,
            {
                "zone": zn,
                "record_count": 0,
                "weight_kg": 0.0,
                "amount": 0.0,
                "paid_amount": 0.0,
                "debt_amount": 0.0,
            },
        )
        zb["record_count"] += 1
        zb["weight_kg"] += w
        zb["amount"] += amt
        zb["paid_amount"] += paid
        zb["debt_amount"] += debt

        # Daily trend bucket
        d = r.get("receive_date") or ""
        db_b = daily.setdefault(
            d,
            {
                "date": d,
                "record_count": 0,
                "weight_kg": 0.0,
                "amount": 0.0,
                "paid_amount": 0.0,
            },
        )
        db_b["record_count"] += 1
        db_b["weight_kg"] += w
        db_b["amount"] += amt
        db_b["paid_amount"] += paid

        # Client debt bucket
        cname = (r.get("client_name") or "散户/未命名客户").strip()
        cb = by_client.setdefault(
            cname,
            {
                "client_name": cname,
                "client_phone": r.get("client_phone") or "",
                "record_count": 0,
                "total_amount": 0.0,
                "paid_amount": 0.0,
                "debt_amount": 0.0,
                "overdue_count": 0,
            },
        )
        cb["record_count"] += 1
        cb["total_amount"] += amt
        cb["paid_amount"] += paid
        cb["debt_amount"] += debt
        due_date = (r.get("due_date") or "").strip()
        if debt > 0.009 and due_date and due_date < today:
            cb["overdue_count"] += 1

    total_collection = 0.0
    total_payout_flow = 0.0
    for p in payments:
        p_amt = float(p.get("amount") or 0.0)
        if p.get("direction") == "receivable_in":
            total_collection += p_amt
            sid = p.get("store_id") or ""
            if sid in by_store:
                by_store[sid]["collection_amount"] += p_amt
            elif sid:
                by_store[sid] = {
                    "store_id": sid,
                    "store_name": store_names.get(sid, sid),
                    "record_count": 0,
                    "weight_kg": 0.0,
                    "amount": 0.0,
                    "paid_amount": 0.0,
                    "debt_amount": 0.0,
                    "collection_amount": p_amt,
                }
        else:
            total_payout_flow += p_amt

    def _round_bucket(items: List[Dict[str, Any]], keys: Tuple[str, ...]) -> List[Dict[str, Any]]:
        for it in items:
            for k in keys:
                if k in it:
                    it[k] = round(float(it[k]), 2 if k != "weight_kg" else 3)
        return items

    store_list = _round_bucket(
        list(by_store.values()),
        ("weight_kg", "amount", "paid_amount", "debt_amount", "collection_amount"),
    )
    store_list.sort(key=lambda x: -x["amount"])

    sales_list = _round_bucket(
        list(by_sales.values()),
        ("weight_kg", "amount", "paid_amount", "debt_amount"),
    )
    sales_list.sort(key=lambda x: -x["amount"])

    zone_list = _round_bucket(
        list(by_zone.values()),
        ("weight_kg", "amount", "paid_amount", "debt_amount"),
    )
    zone_list.sort(key=lambda x: -x["amount"])

    daily_list = _round_bucket(
        list(daily.values()),
        ("weight_kg", "amount", "paid_amount"),
    )
    daily_list.sort(key=lambda x: x["date"])

    top_debt_clients = _round_bucket(
        [c for c in by_client.values() if c["debt_amount"] > 0.009],
        ("total_amount", "paid_amount", "debt_amount"),
    )
    top_debt_clients.sort(key=lambda x: (-x["debt_amount"], -x["total_amount"]))

    return {
        "filters": {
            "date_from": date_from or "",
            "date_to": date_to or "",
            "store_id": store_id or "",
        },
        "overview": {
            "record_count": len(records),
            "total_weight_kg": round(total_weight_kg, 3),
            "total_amount": round(total_amount, 2),
            "total_paid": round(total_paid, 2),
            "total_debt": round(total_debt, 2),
            "total_collection": round(total_collection, 2),
            "total_payout_flow": round(total_payout_flow, 2),
            "net_cashflow": round(total_collection - total_payout_flow, 2),
            "in_stock_count": in_stock_count,
            "in_stock_weight_kg": round(in_stock_weight_kg, 3),
            "in_stock_amount": round(in_stock_amount, 2),
            "unsettled_count": unsettled_count,
        },
        "by_store": store_list,
        "by_salesperson": sales_list,
        "by_zone": zone_list,
        "daily_trend": daily_list,
        "top_debt_clients": top_debt_clients[:20],
    }


def export_csv_bytes(records: List[Dict[str, Any]], store_names: Dict[str, str]) -> bytes:
    """Generate UTF-8 BOM CSV bytes of receiving records."""
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(
        [
            "单号",
            "收货日期",
            "门店",
            "业务员",
            "货区分类",
            "货品名称",
            "重量数值",
            "单位",
            "折合公斤(kg)",
            "金属品位",
            "单价(元/kg)",
            "货款金额(元)",
            "已付金额(元)",
            "未结欠款(元)",
            "客户姓名",
            "客户电话",
            "客户等级",
            "结算状态",
            "库存状态",
            "约定结款日",
            "策略快照",
            "备注",
        ]
    )
    for r in records:
        writer.writerow(
            [
                r.get("id", ""),
                r.get("receive_date", ""),
                store_names.get(r.get("store_id", ""), r.get("store_id", "")),
                r.get("salesperson_name", ""),
                r.get("zone", ""),
                r.get("item_name", ""),
                f"{float(r.get('weight_value') or 0):.3f}".rstrip("0").rstrip("."),
                r.get("weight_unit", "kg"),
                f"{float(r.get('weight_kg') or 0):.3f}",
                f"{float(r.get('metal_grade') or 0):g}",
                f"{float(r.get('unit_price_per_kg') or 0):.2f}",
                f"{float(r.get('amount') or 0):.2f}",
                f"{float(r.get('paid_amount') or 0):.2f}",
                f"{float(r.get('debt_amount') or 0):.2f}",
                r.get("client_name", ""),
                r.get("client_phone", ""),
                r.get("client_tier", "normal"),
                r.get("settle_status", ""),
                r.get("stock_status", ""),
                r.get("due_date", ""),
                r.get("strategy_snapshot", ""),
                r.get("notes", ""),
            ]
        )
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def _xls_cell(val: Any, cell_type: str = "String", style_id: str = "sCell") -> str:
    if cell_type == "Number":
        try:
            num_str = f"{float(val):.2f}"
        except Exception:
            num_str = "0.00"
        return f'<Cell ss:StyleID="{style_id}"><Data ss:Type="Number">{num_str}</Data></Cell>'
    text = xml_escape("" if val is None else str(val))
    return f'<Cell ss:StyleID="{style_id}"><Data ss:Type="String">{text}</Data></Cell>'


def _xls_sheet(
    sheet_name: str,
    headers: List[str],
    rows: List[List[Tuple[Any, str]]],
) -> str:
    lines: List[str] = [f'<Worksheet ss:Name="{xml_escape(sheet_name)}">', "<Table>"]
    # Header row
    lines.append("<Row>")
    for h in headers:
        lines.append(_xls_cell(h, "String", "sHeader"))
    lines.append("</Row>")
    # Data rows
    for row in rows:
        lines.append("<Row>")
        for val, ctype in row:
            style = "sNum" if ctype == "Number" else "sCell"
            lines.append(_xls_cell(val, ctype, style))
        lines.append("</Row>")
    lines.append("</Table>")
    lines.append("</Worksheet>")
    return "\n".join(lines)


def export_excel_xls_bytes(
    company_name: str,
    records: List[Dict[str, Any]],
    payments: List[Dict[str, Any]],
    debts_clients: List[Dict[str, Any]],
    store_summary: List[Dict[str, Any]],
    store_names: Dict[str, str],
) -> bytes:
    """Build multi-worksheet Excel SpreadsheetML (.xls) with 4 sheets."""
    direction_map = {"payable_out": "收货付款(支出)", "receivable_in": "出货回款(收入)"}
    pay_type_map = {
        "deposit": "定金",
        "installment": "分期结款",
        "full": "一次结清",
        "collection": "出货回款",
    }

    sheet1_rows: List[List[Tuple[Any, str]]] = []
    for r in records:
        sheet1_rows.append(
            [
                (r.get("id", ""), "String"),
                (r.get("receive_date", ""), "String"),
                (store_names.get(r.get("store_id", ""), r.get("store_id", "")), "String"),
                (r.get("salesperson_name", ""), "String"),
                (r.get("zone", ""), "String"),
                (r.get("item_name", ""), "String"),
                (r.get("weight_kg", 0), "Number"),
                (r.get("unit_price_per_kg", 0), "Number"),
                (r.get("amount", 0), "Number"),
                (r.get("paid_amount", 0), "Number"),
                (r.get("debt_amount", 0), "Number"),
                (r.get("client_name", ""), "String"),
                (r.get("settle_status", ""), "String"),
                (r.get("stock_status", ""), "String"),
                (r.get("notes", ""), "String"),
            ]
        )

    sheet2_rows: List[List[Tuple[Any, str]]] = []
    for p in payments:
        sheet2_rows.append(
            [
                (p.get("id", ""), "String"),
                (p.get("pay_date", ""), "String"),
                (store_names.get(p.get("store_id", ""), p.get("store_id", "")), "String"),
                (p.get("record_id", ""), "String"),
                (p.get("client_name", ""), "String"),
                (direction_map.get(p.get("direction", ""), p.get("direction", "")), "String"),
                (pay_type_map.get(p.get("pay_type", ""), p.get("pay_type", "")), "String"),
                (p.get("amount", 0), "Number"),
                (p.get("pay_method", ""), "String"),
                (p.get("operator_name", ""), "String"),
                (p.get("notes", ""), "String"),
            ]
        )

    sheet3_rows: List[List[Tuple[Any, str]]] = []
    for c in debts_clients:
        sheet3_rows.append(
            [
                (c.get("client_name", ""), "String"),
                (c.get("client_phone", ""), "String"),
                (c.get("client_tier", "normal"), "String"),
                (c.get("record_count", 0), "Number"),
                (c.get("unsettled_count", 0), "Number"),
                (c.get("overdue_count", 0), "Number"),
                (c.get("total_amount", 0), "Number"),
                (c.get("paid_amount", 0), "Number"),
                (c.get("debt_amount", 0), "Number"),
            ]
        )

    sheet4_rows: List[List[Tuple[Any, str]]] = []
    for s in store_summary:
        sheet4_rows.append(
            [
                (s.get("store_name", ""), "String"),
                (s.get("record_count", 0), "Number"),
                (s.get("weight_kg", 0), "Number"),
                (s.get("amount", 0), "Number"),
                (s.get("paid_amount", 0), "Number"),
                (s.get("debt_amount", 0), "Number"),
                (s.get("collection_amount", 0), "Number"),
            ]
        )

    sheets = "\n".join(
        [
            _xls_sheet(
                "收货明细",
                [
                    "单号",
                    "收货日期",
                    "门店",
                    "业务员",
                    "货区",
                    "货品名称",
                    "折合公斤(kg)",
                    "单价(元/kg)",
                    "货款金额(元)",
                    "已付金额(元)",
                    "未结欠款(元)",
                    "客户姓名",
                    "结算状态",
                    "库存状态",
                    "备注",
                ],
                sheet1_rows,
            ),
            _xls_sheet(
                "收付款流水",
                [
                    "流水号",
                    "日期",
                    "门店",
                    "关联收货单",
                    "客户/往来方",
                    "收支方向",
                    "款项类型",
                    "金额(元)",
                    "支付方式",
                    "经办人",
                    "备注",
                ],
                sheet2_rows,
            ),
            _xls_sheet(
                "客户欠款对账",
                [
                    "客户姓名",
                    "联系电话",
                    "客户等级",
                    "总单数",
                    "未结单数",
                    "逾期单数",
                    "应付总额(元)",
                    "已付总额(元)",
                    "欠款余额(元)",
                ],
                sheet3_rows,
            ),
            _xls_sheet(
                "门店汇总",
                [
                    "门店名称",
                    "收货单数",
                    "总重量(kg)",
                    "收货总额(元)",
                    "已付总额(元)",
                    "未结欠款(元)",
                    "出货回款(元)",
                ],
                sheet4_rows,
            ),
        ]
    )

    xml_doc = f"""<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
  <Author>{xml_escape(company_name or '金算盘贵金属ERP')}</Author>
 </DocumentProperties>
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Microsoft YaHei" ss:Size="10"/>
  </Style>
  <Style ss:ID="sHeader">
   <Font ss:FontName="Microsoft YaHei" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A5F" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
   </Borders>
  </Style>
  <Style ss:ID="sCell">
   <Font ss:FontName="Microsoft YaHei" ss:Size="10"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="sNum">
   <Font ss:FontName="Microsoft YaHei" ss:Size="10"/>
   <NumberFormat ss:Format="#,##0.00"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
 </Styles>
 {sheets}
</Workbook>
"""
    return xml_doc.encode("utf-8")
