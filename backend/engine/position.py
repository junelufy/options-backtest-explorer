import numpy as np
from typing import List, Optional, Tuple
from backend.engine.position_models import (
    LegSpec, LegEntry, PositionSpec, PositionEntry,
    QuoteMatchDetail, EvalResult, PayoffPoint, PositionPayoffResponse
)
from backend.engine.quotes import lookup_quote, get_underlying_at
import pandas as pd


def build_position_entry(
    rdf: pd.DataFrame,
    position: PositionSpec,
) -> PositionEntry:
    leg_entries: List[LegEntry] = []
    total_cost = 0.0
    warnings: List[str] = []

    underlying = get_underlying_at(rdf, position.entryTimestamp)

    for leg in position.legs:
        quote = lookup_quote(
            rdf, leg, position.entryTimestamp,
            fill_method=position.entryFillMethod,
            slippage=position.slippage,
            side=leg.open_side,
        )

        multiplier = leg.multiplierOverride if leg.multiplierOverride is not None else position.multiplier
        fill = quote.fillPrice

        if fill is not None:
            leg_cost = fill * leg.quantity * multiplier * leg.direction_sign
            total_cost += leg_cost
            commission_cost = position.commission * leg.quantity
            total_cost += commission_cost

        if quote.warnings:
            for w in quote.warnings:
                warnings.append(f"Leg {leg.legId} ({leg.optionType} {leg.strike}): {w}")

        leg_entries.append(LegEntry(
            legId=leg.legId,
            direction=leg.direction,
            optionType=leg.optionType,
            strike=leg.strike,
            expiry=leg.expiry,
            quantity=leg.quantity,
            multiplier=multiplier,
            entryBid=quote.bid,
            entryAsk=quote.ask,
            entryMid=quote.mid,
            entryFill=fill,
            fillMethod=position.entryFillMethod,
        ))

    return PositionEntry(
        legs=leg_entries,
        totalEntryCost=round(total_cost, 2),
        underlyingPriceAtEntry=underlying if underlying else 0.0,
        entryTimestamp=position.entryTimestamp,
        symbol=position.symbol,
        warnings=warnings,
    )


def mark_to_market(
    rdf: pd.DataFrame,
    position: PositionSpec,
    entry: PositionEntry,
    eval_timestamp: str,
) -> EvalResult:
    leg_marks: List[QuoteMatchDetail] = []
    total_mark = 0.0
    total_entry = 0.0
    all_complete = True
    warnings: List[str] = []

    underlying_eval = get_underlying_at(rdf, eval_timestamp)

    for leg_spec, leg_entry in zip(position.legs, entry.legs):
        quote = lookup_quote(
            rdf, leg_spec, eval_timestamp,
            fill_method=position.evalMarkMethod,
            slippage=position.slippage,
            side=leg_spec.close_side,
        )

        leg_marks.append(quote)

        multiplier = leg_spec.multiplierOverride if leg_spec.multiplierOverride is not None else position.multiplier

        if quote.fillPrice is not None and leg_entry.entryFill is not None:
            mark_value = quote.fillPrice * leg_spec.quantity * multiplier * leg_spec.direction_sign
            entry_value = leg_entry.entryFill * leg_spec.quantity * multiplier * leg_spec.direction_sign
            commission = position.commission * leg_spec.quantity
            total_mark += mark_value - commission
            total_entry += entry_value + commission
        else:
            all_complete = False
            warnings.append(f"Leg {leg_spec.legId} ({leg_spec.optionType} {leg_spec.strike}): missing mark price at {eval_timestamp}")

        if quote.warnings:
            for w in quote.warnings:
                warnings.append(f"Leg {leg_spec.legId}: {w}")

    total_pnl = round(total_mark - total_entry, 2) if all_complete else None
    total_pnl_pct = None
    if total_pnl is not None and abs(total_entry) > 0:
        total_pnl_pct = round((total_pnl / abs(total_entry)) * 100, 2)

    return EvalResult(
        legMarks=leg_marks,
        totalMarkValue=round(total_mark, 2) if all_complete else None,
        totalPnl=total_pnl,
        totalPnlPct=total_pnl_pct,
        evalTimestamp=eval_timestamp,
        underlyingPriceAtEval=underlying_eval,
        isComplete=all_complete,
        warnings=warnings,
    )


def compute_expiry_payoff(
    position: PositionSpec,
    entry: PositionEntry,
    underlying_center: float,
    range_pct: float = 0.2,
    num_points: int = 150,
) -> Tuple[List[PayoffPoint], List[float], Optional[float], Optional[str]]:
    prices = np.linspace(
        underlying_center * (1 - range_pct),
        underlying_center * (1 + range_pct),
        num_points
    )

    curve: List[PayoffPoint] = []
    min_pnl = float("inf")
    max_pnl = float("-inf")

    for S in prices:
        total_pnl = 0.0
        for leg_spec, leg_entry in zip(position.legs, entry.legs):
            if leg_entry.entryFill is None:
                continue

            multiplier = leg_spec.multiplierOverride if leg_spec.multiplierOverride is not None else position.multiplier

            if leg_spec.optionType == "call":
                intrinsic = max(0.0, S - leg_spec.strike)
            else:
                intrinsic = max(0.0, leg_spec.strike - S)

            leg_pnl = (intrinsic - leg_entry.entryFill) * leg_spec.direction_sign * leg_spec.quantity * multiplier
            commission = position.commission * leg_spec.quantity * 2
            leg_pnl -= commission * leg_spec.direction_sign
            total_pnl += leg_pnl

        total_pnl = round(total_pnl, 2)
        curve.append(PayoffPoint(underlyingPrice=round(S, 2), pnl=total_pnl))
        min_pnl = min(min_pnl, total_pnl)
        max_pnl = max(max_pnl, total_pnl)

    break_evens = _find_break_evens(curve)

    max_loss = round(min_pnl, 2) if min_pnl != float("inf") else None

    all_short = all(l.direction == "short" for l in position.legs)
    all_long = all(l.direction == "long" for l in position.legs)
    has_calls = any(l.optionType == "call" for l in position.legs)

    if all_long and has_calls:
        max_profit_str = "Unlimited"
    elif all_short and has_calls:
        max_profit_str = "Unlimited risk"
    else:
        max_profit_str = f"${round(max_pnl, 2)}"

    return curve, break_evens, max_loss, max_profit_str


def compute_eval_curve(
    rdf: pd.DataFrame,
    position: PositionSpec,
    entry: PositionEntry,
    eval_timestamp: str,
    underlying_center: float,
    range_pct: float = 0.2,
    num_points: int = 150,
) -> Optional[List[PayoffPoint]]:
    eval_result = mark_to_market(rdf, position, entry, eval_timestamp)
    if not eval_result.isComplete:
        return None

    mark_prices = {}
    for qm in eval_result.legMarks:
        if qm.fillPrice is not None:
            mark_prices[qm.legId] = qm.fillPrice

    if len(mark_prices) != len(position.legs):
        return None

    prices = np.linspace(
        underlying_center * (1 - range_pct),
        underlying_center * (1 + range_pct),
        num_points
    )

    curve: List[PayoffPoint] = []
    for S in prices:
        total_pnl = 0.0
        for leg_spec, leg_entry in zip(position.legs, entry.legs):
            if leg_entry.entryFill is None:
                continue

            multiplier = leg_spec.multiplierOverride if leg_spec.multiplierOverride is not None else position.multiplier
            current_mark = mark_prices.get(leg_spec.legId)
            if current_mark is None:
                continue

            underlying_eval = eval_result.underlyingPriceAtEval or underlying_center
            if underlying_eval > 0:
                price_ratio = S / underlying_eval
            else:
                price_ratio = 1.0

            if leg_spec.optionType == "call":
                intrinsic_at_eval = max(0.0, underlying_eval - leg_spec.strike)
                intrinsic_at_S = max(0.0, S - leg_spec.strike)
                time_value = max(0.0, current_mark - intrinsic_at_eval)
                estimated_price = intrinsic_at_S + time_value
            else:
                intrinsic_at_eval = max(0.0, leg_spec.strike - underlying_eval)
                intrinsic_at_S = max(0.0, leg_spec.strike - S)
                time_value = max(0.0, current_mark - intrinsic_at_eval)
                estimated_price = intrinsic_at_S + time_value

            leg_pnl = (estimated_price - leg_entry.entryFill) * leg_spec.direction_sign * leg_spec.quantity * multiplier
            total_pnl += leg_pnl

        curve.append(PayoffPoint(underlyingPrice=round(S, 2), pnl=round(total_pnl, 2)))

    return curve


def _find_break_evens(curve: List[PayoffPoint]) -> List[float]:
    break_evens = []
    for i in range(len(curve) - 1):
        if curve[i].pnl * curve[i+1].pnl < 0:
            p1, p2 = curve[i].underlyingPrice, curve[i+1].underlyingPrice
            v1, v2 = curve[i].pnl, curve[i+1].pnl
            if v2 - v1 != 0:
                be = p1 + (0 - v1) * (p2 - p1) / (v2 - v1)
                break_evens.append(round(be, 2))
        elif curve[i].pnl == 0:
            break_evens.append(curve[i].underlyingPrice)
    return break_evens
