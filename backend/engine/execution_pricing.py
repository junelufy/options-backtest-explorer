from typing import Optional


def get_fill_price(
    bid: Optional[float],
    ask: Optional[float],
    fill_method: str,
    slippage: float = 0.0,
    side: str = "buy"
) -> Optional[float]:
    if bid is None and ask is None:
        return None

    if bid is not None and ask is not None and bid > 0 and ask > 0:
        mid = (bid + ask) / 2.0

        if fill_method == "Mid":
            price = mid
        elif fill_method == "BidAskRealistic":
            if side == "buy":
                price = ask + slippage
            else:
                price = bid - slippage
        elif fill_method == "MidSlippage":
            if side == "buy":
                price = mid + slippage
            else:
                price = mid - slippage
        else:
            price = mid

        return round(max(price, 0.0), 4)

    if side == "buy" and ask is not None and ask > 0:
        return round(ask + slippage, 4)
    if side == "sell" and bid is not None and bid > 0:
        return round(max(bid - slippage, 0.0), 4)

    return None


def get_straddle_entry_cost(
    call_price: float,
    put_price: float,
    quantity: int,
    multiplier: int,
    commission: float = 0.0
) -> float:
    per_contract = (call_price + put_price) * multiplier
    total = per_contract * quantity
    total_commission = commission * 2 * quantity
    return round(total + total_commission, 2)


def get_straddle_exit_value(
    call_price: float,
    put_price: float,
    quantity: int,
    multiplier: int,
    commission: float = 0.0
) -> float:
    per_contract = (call_price + put_price) * multiplier
    total = per_contract * quantity
    total_commission = commission * 2 * quantity
    return round(total - total_commission, 2)


def spread_warning(bid: Optional[float], ask: Optional[float], threshold_pct: float = 0.10) -> Optional[str]:
    if bid is None or ask is None:
        return None
    if bid <= 0 and ask <= 0:
        return None
    mid = (bid + ask) / 2.0
    if mid <= 0:
        return None
    spread_pct = (ask - bid) / mid
    if spread_pct > threshold_pct:
        return f"Wide spread: bid={bid:.2f} ask={ask:.2f} ({spread_pct:.1%})"
    return None
