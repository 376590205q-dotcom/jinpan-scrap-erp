"""Pricing strategy calculation engine linked to domestic futures quotes."""

from typing import Any, Dict, Optional

from auth import effective_permissions, is_boss

SENSITIVE_STRATEGY_FIELDS = (
    "coeff",
    "deduct_per_metal_unit",
    "process_fee_per_kg",
    "floor_price_per_kg",
    "vip_bonus_pct",
)


def sanitize_strategy_for_user(
    strategy: Dict[str, Any], user: Optional[Dict[str, Any]]
) -> Dict[str, Any]:
    """Redact cost/floor parameters for sales users without `can_view_cost_strategy`."""
    item = dict(strategy)
    if user is None or is_boss(user):
        item["cost_hidden"] = False
        return item
    perms = effective_permissions(user)
    if perms.get("can_view_cost_strategy"):
        item["cost_hidden"] = False
        return item

    for field in SENSITIVE_STRATEGY_FIELDS:
        item[field] = None
    item["notes"] = "内部保密定价策略，可直接选择用于对外报价测算"
    item["cost_hidden"] = True
    return item


def calculate_price(
    strategy: Dict[str, Any],
    quote: Dict[str, Any],
    metal_grade: Optional[float] = None,
    weight_kg: float = 1.0,
    client_tier: str = "normal",
    include_cost_breakdown: bool = True,
) -> Dict[str, Any]:
    """Calculate suggested unit_price_per_kg and total amount per contract 1.6."""
    symbol = str(strategy.get("metal_symbol") or quote.get("symbol") or "AU0").upper()
    calc_mode = str(strategy.get("calc_mode") or "grade_linked")
    grade_unit = str(strategy.get("grade_unit") or ("pct" if symbol == "CU0" else "g_per_kg"))

    if metal_grade is None or str(metal_grade).strip() == "":
        grade = float(strategy.get("default_grade") or 0.0)
    else:
        grade = float(metal_grade)

    weight = max(0.0, float(weight_kg or 0.0))
    coeff = float(strategy.get("coeff") if strategy.get("coeff") is not None else 1.0)
    deduct = float(strategy.get("deduct_per_metal_unit") or 0.0)
    process_fee = float(strategy.get("process_fee_per_kg") or 0.0)
    vip_bonus_pct = float(strategy.get("vip_bonus_pct") or 0.0)
    floor_price = float(strategy.get("floor_price_per_kg") or 0.0)

    quote_price = float(quote.get("price") or 0.0)
    per_gram = float(quote.get("per_gram") or 0.0)
    per_kg = float(quote.get("per_kg") or 0.0)

    if calc_mode == "direct_discount":
        raw_unit_price = per_kg * coeff - process_fee
        base_unit_price = max(floor_price, raw_unit_price)
        effective_metal_unit_price = round(per_kg * coeff, 4)
    else:
        # grade_linked
        if symbol in ("AU0", "AG0", "PD0"):
            grade_in_g_per_kg = grade * 10.0 if grade_unit == "pct" else grade
            effective_metal_price_per_g = max(0.0, per_gram * coeff - deduct)
            raw_unit_price = grade_in_g_per_kg * effective_metal_price_per_g - process_fee
            base_unit_price = max(floor_price, raw_unit_price)
            effective_metal_unit_price = round(effective_metal_price_per_g, 4)
        else:
            # CU0 (per ton -> /1000 per kg)
            grade_pct = grade / 10.0 if grade_unit == "g_per_kg" else grade
            effective_cu_per_kg = max(0.0, (quote_price / 1000.0) * coeff - deduct)
            raw_unit_price = (grade_pct / 100.0) * effective_cu_per_kg - process_fee
            base_unit_price = max(floor_price, raw_unit_price)
            effective_metal_unit_price = round(effective_cu_per_kg, 4)

    tier_norm = (client_tier or "normal").strip().lower()
    vip_applied = tier_norm == "vip" and vip_bonus_pct > 0
    final_unit_price = base_unit_price * (1.0 + vip_bonus_pct / 100.0) if vip_applied else base_unit_price
    unit_price_per_kg = round(max(0.0, final_unit_price), 2)
    amount = round(unit_price_per_kg * weight, 2)

    unit_label = "%" if grade_unit == "pct" else "g/kg"
    if include_cost_breakdown:
        if calc_mode == "direct_discount":
            snapshot = f"{symbol}@{quote_price:.2f} ×{coeff:g} 直折"
        else:
            snapshot = f"{symbol}@{quote_price:.2f} ×{coeff:g} 品位{grade:g}{unit_label}"
    else:
        if calc_mode == "direct_discount":
            snapshot = f"{symbol}@{quote_price:.2f} 策略报价"
        else:
            snapshot = f"{symbol}@{quote_price:.2f} 品位{grade:g}{unit_label}"

    if vip_applied:
        snapshot += " [VIP]"

    result: Dict[str, Any] = {
        "strategy_id": strategy.get("id", ""),
        "strategy_name": strategy.get("name", ""),
        "metal_symbol": symbol,
        "calc_mode": calc_mode,
        "grade_unit": grade_unit,
        "metal_grade": grade,
        "weight_kg": round(weight, 4),
        "client_tier": tier_norm,
        "quote_price": quote_price,
        "quote_unit": quote.get("unit", ""),
        "quote_per_gram": per_gram,
        "quote_per_kg": per_kg,
        "unit_price_per_kg": unit_price_per_kg,
        "amount": amount,
        "vip_applied": vip_applied,
        "floor_triggered": raw_unit_price < floor_price,
        "strategy_snapshot": snapshot,
    }
    if include_cost_breakdown:
        result["breakdown"] = {
            "coeff": coeff,
            "deduct_per_metal_unit": deduct,
            "process_fee_per_kg": process_fee,
            "floor_price_per_kg": floor_price,
            "vip_bonus_pct": vip_bonus_pct,
            "effective_metal_unit_price": effective_metal_unit_price,
            "raw_unit_price_per_kg": round(raw_unit_price, 2),
        }
    return result
