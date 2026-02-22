import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import List, Optional, Tuple
from backend.api.models import (
    BacktestConfig, ColumnMapping, BacktestResponse, BacktestSummary,
    TradeRecord, EquityPoint
)
from backend.engine.execution_pricing import (
    get_fill_price, get_straddle_entry_cost, get_straddle_exit_value, spread_warning
)
from backend.engine.metrics import compute_summary, build_equity_curve


def _safe_float(val, default=None) -> Optional[float]:
    if val is None:
        return default
    if isinstance(val, float) and np.isnan(val):
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def _parse_timestamp(val) -> Optional[datetime]:
    if val is None:
        return None
    if isinstance(val, (int, float)) and not np.isnan(val):
        v = int(val)
        if v > 1e12:
            v = v // 1000
        if 1e9 < v < 2e10:
            try:
                return datetime.utcfromtimestamp(v)
            except Exception:
                return None
    s = str(val).strip()
    for fmt in [
        "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d",
        "%m/%d/%Y %H:%M:%S", "%m/%d/%Y %H:%M", "%m/%d/%Y",
        "%Y%m%d", "%Y-%m-%dT%H:%M:%S",
    ]:
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _parse_date(val) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, (int, float)) and not np.isnan(val):
        v = int(val)
        if v > 1e12:
            v = v // 1000
        if 1e9 < v < 2e10:
            try:
                return datetime.utcfromtimestamp(v).strftime("%Y-%m-%d")
            except Exception:
                pass
    s = str(val).strip()
    for fmt in ["%Y-%m-%d", "%m/%d/%Y", "%Y%m%d"]:
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"]:
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _time_decimal_to_hhmm(val) -> Optional[str]:
    try:
        f = float(val)
        h = int(f)
        m = int((f - h) * 60)
        return f"{h:02d}:{m:02d}"
    except (ValueError, TypeError):
        return None


def _get_col(row, col_name, col_set):
    if not col_name or col_name not in col_set:
        return None
    val = row.get(col_name)
    if val is None:
        return None
    if isinstance(val, float) and np.isnan(val):
        return None
    return val


def run_backtest(
    df: pd.DataFrame, mapping: ColumnMapping,
    config: BacktestConfig, symbol: str
) -> BacktestResponse:
    warnings: List[str] = []
    trades: List[TradeRecord] = []

    df = df.copy()
    df.columns = [c.strip() for c in df.columns]
    col_set = set(df.columns.tolist())

    ts_col = mapping.timestamp
    expiry_col = mapping.expiry
    strike_col = mapping.strike
    underlying_col = mapping.underlyingPrice
    dte_col = mapping.dte
    c_bid_col = mapping.callBid
    c_ask_col = mapping.callAsk
    p_bid_col = mapping.putBid
    p_ask_col = mapping.putAsk

    for required_col_name, col_val in [("timestamp", ts_col), ("expiry", expiry_col), ("strike", strike_col)]:
        if not col_val or col_val not in col_set:
            return BacktestResponse(
                summary=_empty_summary(), trades=[], equityCurve=[],
                warnings=[f"Required column '{required_col_name}' (mapped to '{col_val}') not found."]
            )

    time_hours_col = None
    for candidate in ["QUOTE_TIME_HOURS", "TIME_HOURS", "QUOTE_TIME"]:
        if candidate in col_set:
            time_hours_col = candidate
            break

    date_col = None
    for candidate in ["QUOTE_DATE", "DATE"]:
        if candidate in col_set:
            date_col = candidate
            break

    readtime_col = None
    for candidate in ["QUOTE_READTIME", "READTIME"]:
        if candidate in col_set:
            readtime_col = candidate
            break

    records = []
    for idx in range(len(df)):
        row = df.iloc[idx]
        ts_raw = _get_col(row, ts_col, col_set)
        ts_dt = _parse_timestamp(ts_raw)
        if ts_dt is None:
            if readtime_col:
                ts_dt = _parse_timestamp(_get_col(row, readtime_col, col_set))
            if ts_dt is None:
                continue

        expiry_raw = _get_col(row, expiry_col, col_set)
        expiry_str = _parse_date(expiry_raw)

        strike = _safe_float(_get_col(row, strike_col, col_set))
        underlying = _safe_float(_get_col(row, underlying_col, col_set))
        dte = _safe_float(_get_col(row, dte_col, col_set))
        c_bid = _safe_float(_get_col(row, c_bid_col, col_set))
        c_ask = _safe_float(_get_col(row, c_ask_col, col_set))
        p_bid = _safe_float(_get_col(row, p_bid_col, col_set))
        p_ask = _safe_float(_get_col(row, p_ask_col, col_set))

        if strike is None or strike <= 0:
            continue

        if time_hours_col:
            th = _safe_float(_get_col(row, time_hours_col, col_set))
            if th is not None:
                time_hours = th
            else:
                time_hours = ts_dt.hour + ts_dt.minute / 60.0
        elif readtime_col:
            rt = _parse_timestamp(_get_col(row, readtime_col, col_set))
            if rt:
                time_hours = rt.hour + rt.minute / 60.0
            else:
                time_hours = ts_dt.hour + ts_dt.minute / 60.0
        else:
            time_hours = ts_dt.hour + ts_dt.minute / 60.0

        if date_col:
            d = _parse_date(_get_col(row, date_col, col_set))
            row_date = d if d else ts_dt.strftime("%Y-%m-%d")
        elif readtime_col:
            rt = _parse_timestamp(_get_col(row, readtime_col, col_set))
            row_date = rt.strftime("%Y-%m-%d") if rt else ts_dt.strftime("%Y-%m-%d")
        else:
            row_date = ts_dt.strftime("%Y-%m-%d")

        records.append({
            "idx": idx,
            "ts": ts_dt,
            "date": row_date,
            "time_hours": time_hours,
            "expiry": expiry_str,
            "strike": strike,
            "underlying": underlying,
            "dte": dte,
            "c_bid": c_bid,
            "c_ask": c_ask,
            "p_bid": p_bid,
            "p_ask": p_ask,
        })

    if not records:
        return BacktestResponse(
            summary=_empty_summary(), trades=[], equityCurve=[],
            warnings=["No valid data rows found after parsing."]
        )

    rdf = pd.DataFrame(records)
    warnings.append(f"Parsed {len(rdf)} valid option rows from {len(df)} total rows.")

    entry_hour, entry_minute = _parse_entry_time(config.entryTime)
    entry_time_decimal = entry_hour + entry_minute / 60.0

    unique_dates = sorted(rdf["date"].unique())
    if config.startDate:
        unique_dates = [d for d in unique_dates if d >= config.startDate]
    if config.endDate:
        unique_dates = [d for d in unique_dates if d <= config.endDate]

    if not unique_dates:
        return BacktestResponse(
            summary=_empty_summary(), trades=[], equityCurve=[],
            warnings=warnings + ["No trading dates found in the configured date range."]
        )

    trade_id = 0
    active_trade = None
    skip_until_expiry = None

    for date_str in unique_dates:
        day_data = rdf[rdf["date"] == date_str]

        if active_trade is not None:
            exit_result = _try_exit(
                active_trade, day_data, config, date_str, col_set
            )
            if exit_result is not None:
                trades.append(exit_result)
                active_trade = None
            continue

        if skip_until_expiry and date_str < skip_until_expiry:
            continue
        skip_until_expiry = None

        entry_rows = _filter_near_time(day_data, entry_time_decimal)
        if entry_rows.empty:
            continue

        target_dte = config.targetDte
        dte_tol = config.dteTolerance

        candidates = entry_rows.copy()
        if "dte" in candidates.columns and candidates["dte"].notna().any():
            dte_filter = candidates[
                (candidates["dte"] >= target_dte - dte_tol) &
                (candidates["dte"] <= target_dte + dte_tol)
            ]
            if not dte_filter.empty:
                candidates = dte_filter
            else:
                if candidates["dte"].notna().any():
                    candidates["dte_diff"] = (candidates["dte"] - target_dte).abs()
                    min_diff = candidates["dte_diff"].min()
                    if min_diff > dte_tol * 3:
                        warnings.append(f"{date_str}: No expiry within DTE tolerance ({target_dte}±{dte_tol}). Closest DTE diff: {min_diff:.0f}")
                        continue
                    candidates = candidates[candidates["dte_diff"] == min_diff]

        if "expiry" in candidates.columns and candidates["expiry"].notna().any():
            expiries = candidates["expiry"].dropna().unique()
            if len(expiries) > 1:
                best_expiry = None
                best_diff = float("inf")
                for exp in expiries:
                    exp_rows = candidates[candidates["expiry"] == exp]
                    if exp_rows["dte"].notna().any():
                        avg_dte = exp_rows["dte"].mean()
                        diff = abs(avg_dte - target_dte)
                        if diff < best_diff:
                            best_diff = diff
                            best_expiry = exp
                if best_expiry:
                    candidates = candidates[candidates["expiry"] == best_expiry]

        if candidates.empty:
            continue

        underlying_price = candidates["underlying"].dropna().iloc[0] if candidates["underlying"].notna().any() else None
        if underlying_price is None:
            warnings.append(f"{date_str}: No underlying price available, cannot determine ATM strike.")
            continue

        candidates = candidates.copy()
        candidates["strike_diff"] = (candidates["strike"] - underlying_price).abs()
        atm_diff = candidates["strike_diff"].min()
        atm_rows = candidates[candidates["strike_diff"] == atm_diff]
        atm_row = atm_rows.iloc[0]

        c_bid_val = atm_row.get("c_bid")
        c_ask_val = atm_row.get("c_ask")
        p_bid_val = atm_row.get("p_bid")
        p_ask_val = atm_row.get("p_ask")

        call_price = get_fill_price(c_bid_val, c_ask_val, config.fillMethod, config.slippage, "buy")
        put_price = get_fill_price(p_bid_val, p_ask_val, config.fillMethod, config.slippage, "buy")

        if call_price is None or put_price is None or call_price <= 0 or put_price <= 0:
            warnings.append(f"{date_str}: Cannot price ATM straddle at strike {atm_row['strike']}. Call={call_price}, Put={put_price}")
            continue

        entry_cost = get_straddle_entry_cost(call_price, put_price, config.quantity, config.multiplier, config.commission)

        sw = spread_warning(c_bid_val, c_ask_val)
        if sw:
            warnings.append(f"{date_str} Call: {sw}")
        sw = spread_warning(p_bid_val, p_ask_val)
        if sw:
            warnings.append(f"{date_str} Put: {sw}")

        trade_id += 1
        entry_ts = atm_row["ts"]
        active_trade = {
            "id": trade_id,
            "entry_ts": entry_ts,
            "entry_ts_str": entry_ts.strftime("%Y-%m-%d %H:%M"),
            "symbol": symbol or "UNK",
            "expiry": atm_row.get("expiry", ""),
            "strike": atm_row["strike"],
            "entry_call": call_price,
            "entry_put": put_price,
            "entry_cost": entry_cost,
            "underlying": underlying_price,
            "entry_dte": atm_row.get("dte"),
            "entry_date": date_str,
        }

    if active_trade is not None:
        trade_rec = _force_close_trade(active_trade, "EndOfData", config)
        trades.append(trade_rec)
        warnings.append(f"Trade #{active_trade['id']}: Forced close at end of data.")

    summary = compute_summary(trades)
    equity_curve = build_equity_curve(trades) if trades else []

    return BacktestResponse(
        summary=summary,
        trades=trades,
        equityCurve=equity_curve,
        warnings=warnings
    )


def _empty_summary() -> BacktestSummary:
    return BacktestSummary(
        netPnl=0.0, totalReturnPct=0.0, numberOfTrades=0,
        winRate=0.0, avgWin=0.0, avgLoss=0.0,
        maxDrawdown=0.0, avgHoldingDays=0.0
    )


def _parse_entry_time(entry_time: str) -> Tuple[int, int]:
    try:
        parts = entry_time.split(":")
        return int(parts[0]), int(parts[1]) if len(parts) > 1 else 0
    except Exception:
        return 10, 0


def _filter_near_time(day_data: pd.DataFrame, target_time: float) -> pd.DataFrame:
    if day_data.empty:
        return day_data
    day_data = day_data.copy()
    day_data["time_diff"] = (day_data["time_hours"] - target_time).abs()
    min_diff = day_data["time_diff"].min()
    if min_diff > 2.0:
        return pd.DataFrame()
    return day_data[day_data["time_diff"] == min_diff]


def _try_exit(
    trade: dict, day_data: pd.DataFrame, config: BacktestConfig,
    current_date: str, col_set: set
) -> Optional[TradeRecord]:
    if day_data.empty:
        return None

    strike = trade["strike"]
    expiry = trade.get("expiry")
    entry_date = trade["entry_date"]

    matching = day_data
    if expiry:
        exp_match = matching[matching["expiry"] == expiry]
        if not exp_match.empty:
            matching = exp_match

    strike_match = matching[(matching["strike"] - strike).abs() < 0.01]
    if strike_match.empty:
        closest_idx = (matching["strike"] - strike).abs().idxmin() if not matching.empty else None
        if closest_idx is not None:
            strike_match = matching.loc[[closest_idx]]
        else:
            return None
    if strike_match.empty:
        return None

    row = strike_match.iloc[-1]

    c_bid = row.get("c_bid")
    c_ask = row.get("c_ask")
    p_bid = row.get("p_bid")
    p_ask = row.get("p_ask")

    call_exit = get_fill_price(c_bid, c_ask, config.fillMethod, config.slippage, "sell")
    put_exit = get_fill_price(p_bid, p_ask, config.fillMethod, config.slippage, "sell")

    if call_exit is None or put_exit is None:
        return None

    exit_value = get_straddle_exit_value(call_exit, put_exit, config.quantity, config.multiplier, config.commission)

    should_exit = False
    exit_reason = ""

    if config.exitMode == "HoldDays":
        try:
            entry_dt = datetime.strptime(entry_date, "%Y-%m-%d")
            current_dt = datetime.strptime(current_date, "%Y-%m-%d")
            days_held = (current_dt - entry_dt).days
            if days_held >= config.exitValue:
                should_exit = True
                exit_reason = f"HoldDays({int(config.exitValue)}): held {days_held}d"
        except Exception:
            pass

    elif config.exitMode == "TakeProfitPct":
        pnl_pct = ((exit_value - trade["entry_cost"]) / trade["entry_cost"]) * 100 if trade["entry_cost"] > 0 else 0
        if pnl_pct >= config.exitValue:
            should_exit = True
            exit_reason = f"TakeProfit({config.exitValue}%): actual {pnl_pct:.1f}%"

    elif config.exitMode == "StopLossPct":
        pnl_pct = ((exit_value - trade["entry_cost"]) / trade["entry_cost"]) * 100 if trade["entry_cost"] > 0 else 0
        if pnl_pct <= -config.exitValue:
            should_exit = True
            exit_reason = f"StopLoss(-{config.exitValue}%): actual {pnl_pct:.1f}%"

    elif config.exitMode == "DteThreshold":
        dte_val = row.get("dte")
        if dte_val is not None and dte_val <= config.exitValue:
            should_exit = True
            exit_reason = f"DteThreshold({config.exitValue}): DTE={dte_val:.0f}"

    if expiry and current_date >= expiry:
        should_exit = True
        exit_reason = f"Expiry({expiry})"

    if not should_exit:
        return None

    pnl = round(exit_value - trade["entry_cost"], 2)
    pnl_pct = round((pnl / trade["entry_cost"]) * 100, 2) if trade["entry_cost"] > 0 else 0.0

    exit_ts = row["ts"]
    underlying_exit = row.get("underlying")

    return TradeRecord(
        id=trade["id"],
        entryTimestamp=trade["entry_ts_str"],
        exitTimestamp=exit_ts.strftime("%Y-%m-%d %H:%M"),
        underlyingSymbol=trade["symbol"],
        expiry=trade.get("expiry", ""),
        strike=trade["strike"],
        strategy="LongStraddle",
        entryCallPrice=trade["entry_call"],
        entryPutPrice=trade["entry_put"],
        exitCallPrice=call_exit,
        exitPutPrice=put_exit,
        entryCost=trade["entry_cost"],
        exitValue=exit_value,
        pnl=pnl,
        pnlPct=pnl_pct,
        exitReason=exit_reason,
        entryUnderlyingPrice=trade["underlying"],
        exitUnderlyingPrice=_safe_float(underlying_exit),
        entryDte=trade.get("entry_dte"),
        quantity=config.quantity,
        multiplier=config.multiplier,
    )


def _force_close_trade(trade: dict, reason: str, config: BacktestConfig) -> TradeRecord:
    return TradeRecord(
        id=trade["id"],
        entryTimestamp=trade["entry_ts_str"],
        exitTimestamp=None,
        underlyingSymbol=trade["symbol"],
        expiry=trade.get("expiry", ""),
        strike=trade["strike"],
        strategy="LongStraddle",
        entryCallPrice=trade["entry_call"],
        entryPutPrice=trade["entry_put"],
        exitCallPrice=None,
        exitPutPrice=None,
        entryCost=trade["entry_cost"],
        exitValue=None,
        pnl=None,
        pnlPct=None,
        exitReason=reason,
        entryUnderlyingPrice=trade["underlying"],
        exitUnderlyingPrice=None,
        entryDte=trade.get("entry_dte"),
        quantity=config.quantity,
        multiplier=config.multiplier,
    )
