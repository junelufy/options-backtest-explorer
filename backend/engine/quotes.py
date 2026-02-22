import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Optional, List, Tuple
from backend.core.parsing import safe_float, parse_timestamp, parse_date, get_col
from backend.engine.position_models import LegSpec, QuoteMatchDetail
from backend.engine.execution_pricing import get_fill_price


def build_option_records(df: pd.DataFrame, mapping: dict) -> pd.DataFrame:
    df = df.copy()
    df.columns = [c.strip() for c in df.columns]
    col_set = set(df.columns.tolist())

    ts_col = mapping.get("timestamp", "")
    expiry_col = mapping.get("expiry", "")
    strike_col = mapping.get("strike", "")
    underlying_col = mapping.get("underlyingPrice", "")
    dte_col = mapping.get("dte", "")
    c_bid_col = mapping.get("callBid", "")
    c_ask_col = mapping.get("callAsk", "")
    p_bid_col = mapping.get("putBid", "")
    p_ask_col = mapping.get("putAsk", "")

    readtime_col = None
    for candidate in ["QUOTE_READTIME", "READTIME"]:
        if candidate in col_set:
            readtime_col = candidate
            break

    records = []
    for idx in range(len(df)):
        row = df.iloc[idx]

        ts_raw = get_col(row, ts_col, col_set)
        ts_dt = parse_timestamp(ts_raw)
        if ts_dt is None and readtime_col:
            ts_dt = parse_timestamp(get_col(row, readtime_col, col_set))
        if ts_dt is None:
            continue

        expiry_raw = get_col(row, expiry_col, col_set)
        expiry_str = parse_date(expiry_raw)
        strike = safe_float(get_col(row, strike_col, col_set))
        underlying = safe_float(get_col(row, underlying_col, col_set))
        dte = safe_float(get_col(row, dte_col, col_set))
        c_bid = safe_float(get_col(row, c_bid_col, col_set))
        c_ask = safe_float(get_col(row, c_ask_col, col_set))
        p_bid = safe_float(get_col(row, p_bid_col, col_set))
        p_ask = safe_float(get_col(row, p_ask_col, col_set))

        if strike is None or strike <= 0:
            continue

        records.append({
            "ts": ts_dt,
            "ts_str": ts_dt.strftime("%Y-%m-%d %H:%M"),
            "expiry": expiry_str,
            "strike": strike,
            "underlying": underlying,
            "dte": dte,
            "c_bid": c_bid, "c_ask": c_ask,
            "p_bid": p_bid, "p_ask": p_ask,
        })

    if not records:
        return pd.DataFrame()

    result = pd.DataFrame(records)
    result["ts"] = pd.to_datetime(result["ts"])
    return result


def get_available_timestamps(rdf: pd.DataFrame) -> List[str]:
    if rdf.empty:
        return []
    return sorted(rdf["ts_str"].unique().tolist())


def get_available_dates(rdf: pd.DataFrame) -> List[str]:
    if rdf.empty:
        return []
    dates = set()
    for ts in rdf["ts"]:
        dates.add(ts.strftime("%Y-%m-%d"))
    return sorted(dates)


def lookup_quote(
    rdf: pd.DataFrame,
    leg: LegSpec,
    timestamp_str: str,
    fill_method: str = "Mid",
    slippage: float = 0.0,
    side: str = "buy",
    tolerance_minutes: float = 15.0,
    no_lookahead: bool = True,
) -> QuoteMatchDetail:
    target_dt = parse_timestamp(timestamp_str)
    if target_dt is None:
        return QuoteMatchDetail(
            legId=leg.legId, optionType=leg.optionType, strike=leg.strike,
            expiry=leg.expiry, requestedTimestamp=timestamp_str,
            matchType="none", warnings=["Could not parse requested timestamp"]
        )

    target_pd = pd.Timestamp(target_dt)

    filtered = rdf

    if leg.expiry:
        exp_match = filtered[filtered["expiry"] == leg.expiry]
        if not exp_match.empty:
            filtered = exp_match

    strike_match = filtered[(filtered["strike"] - leg.strike).abs() < 0.01]
    if strike_match.empty:
        return QuoteMatchDetail(
            legId=leg.legId, optionType=leg.optionType, strike=leg.strike,
            expiry=leg.expiry, requestedTimestamp=timestamp_str,
            matchType="none",
            warnings=[f"No rows found for strike {leg.strike} expiry {leg.expiry}"]
        )
    filtered = strike_match

    delta_vals = (filtered["ts"] - target_pd).dt.total_seconds().values
    abs_delta = np.abs(delta_vals)

    if no_lookahead:
        past_mask = delta_vals <= 0
        if past_mask.any():
            past_indices = np.where(past_mask)[0]
            best_idx = past_indices[np.argmin(abs_delta[past_mask])]
            future_warning = False
        else:
            future_indices = np.where(~past_mask)[0]
            if len(future_indices) == 0:
                return QuoteMatchDetail(
                    legId=leg.legId, optionType=leg.optionType, strike=leg.strike,
                    expiry=leg.expiry, requestedTimestamp=timestamp_str,
                    matchType="none",
                    warnings=[f"No quotes found for strike {leg.strike} expiry {leg.expiry}"]
                )
            best_idx = future_indices[np.argmin(abs_delta[~past_mask])]
            future_warning = True
    else:
        best_idx = int(np.argmin(abs_delta))
        future_warning = False

    best = filtered.iloc[best_idx]
    delta_seconds = float(abs_delta[best_idx])

    if delta_seconds > tolerance_minutes * 60:
        return QuoteMatchDetail(
            legId=leg.legId, optionType=leg.optionType, strike=leg.strike,
            expiry=leg.expiry, requestedTimestamp=timestamp_str,
            matchedTimestamp=best["ts"].strftime("%Y-%m-%d %H:%M"),
            timeDeltaSeconds=delta_seconds,
            matchType="none",
            warnings=[f"Nearest quote is {delta_seconds/60:.0f} min away, exceeds {tolerance_minutes:.0f} min tolerance"]
        )

    if leg.optionType == "call":
        bid = safe_float(best.get("c_bid"))
        ask = safe_float(best.get("c_ask"))
    else:
        bid = safe_float(best.get("p_bid"))
        ask = safe_float(best.get("p_ask"))

    mid = None
    if bid is not None and ask is not None and bid > 0 and ask > 0:
        mid = round((bid + ask) / 2, 4)

    fill_price = get_fill_price(bid, ask, fill_method, slippage, side)

    warnings = []
    match_type = "exact" if delta_seconds < 1 else "nearest"

    if future_warning:
        warnings.append(f"Used future quote (lookahead): matched {best['ts'].strftime('%Y-%m-%d %H:%M')}")
    if delta_seconds > 60 and match_type == "nearest":
        warnings.append(f"Quote is {delta_seconds/60:.1f} min from requested time")
    if bid is not None and ask is not None and bid > ask:
        warnings.append(f"Inverted bid/ask: bid={bid} > ask={ask}")
    if bid is None and ask is None:
        warnings.append("Missing bid and ask data")
    elif bid is None:
        warnings.append("Missing bid data")
    elif ask is None:
        warnings.append("Missing ask data")
    if fill_price is None:
        warnings.append("Could not compute fill price")

    return QuoteMatchDetail(
        legId=leg.legId,
        optionType=leg.optionType,
        strike=leg.strike,
        expiry=leg.expiry,
        requestedTimestamp=timestamp_str,
        matchedTimestamp=best["ts"].strftime("%Y-%m-%d %H:%M"),
        timeDeltaSeconds=round(delta_seconds, 1),
        matchType=match_type,
        bid=bid, ask=ask, mid=mid,
        fillPrice=fill_price,
        warnings=warnings
    )


def get_underlying_at(rdf: pd.DataFrame, timestamp_str: str, tolerance_minutes: float = 15.0) -> Optional[float]:
    target_dt = parse_timestamp(timestamp_str)
    if target_dt is None or rdf.empty:
        return None

    target_pd = pd.Timestamp(target_dt)
    delta_vals = (rdf["ts"] - target_pd).dt.total_seconds().values
    abs_delta = np.abs(delta_vals)

    past_mask = delta_vals <= 0
    if past_mask.any():
        past_indices = np.where(past_mask)[0]
        best_idx = past_indices[np.argmin(abs_delta[past_mask])]
    else:
        best_idx = int(np.argmin(abs_delta))

    if abs_delta[best_idx] > tolerance_minutes * 60:
        return None

    return safe_float(rdf.iloc[best_idx].get("underlying"))
