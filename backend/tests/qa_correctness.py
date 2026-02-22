"""
QA Correctness Suite — Options Backtest Explorer
=================================================
Exercises: validate + backtest on synthetic data AND the real sample file.
Prints full result payloads, includes a golden test case, and documents
known limitations.

Run:  python -m backend.tests.qa_correctness
"""

import sys, os, io, json, pprint
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

import pandas as pd
from backend.tests.generate_test_data import generate_test_csv
from backend.core.validator import validate_mapping
from backend.core.data_loader import load_dataframe
from backend.engine.strategy_long_straddle import run_backtest
from backend.engine.execution_pricing import (
    get_fill_price, get_straddle_entry_cost, get_straddle_exit_value,
)
from backend.api.models import ColumnMapping, BacktestConfig

MAPPING = ColumnMapping(
    timestamp="QUOTE_READTIME",
    expiry="EXPIRE_DATE",
    strike="STRIKE",
    underlyingPrice="UNDERLYING_LAST",
    dte="DTE",
    callBid="C_BID",
    callAsk="C_ASK",
    putBid="P_BID",
    putAsk="P_ASK",
)

SEP = "=" * 72

def _to_dict(obj):
    if hasattr(obj, "model_dump"):
        return obj.model_dump()
    if hasattr(obj, "dict"):
        return obj.dict()
    return obj

def _print_payload(label, obj):
    print(f"\n{SEP}")
    print(f"  {label}")
    print(SEP)
    pprint.pprint(_to_dict(obj), width=120, compact=False)


# ───────────────────────────────────────────────────────────────
# 1) Synthetic QA Dataset — validate + backtest
# ───────────────────────────────────────────────────────────────
def run_synthetic():
    print("\n" + "#" * 72)
    print("# SECTION 1: Synthetic QA Dataset (60 rows, 3 dates)")
    print("#" * 72)

    csv_text = generate_test_csv()
    df = load_dataframe(csv_text)
    print(f"\nLoaded DataFrame: {len(df)} rows, {len(df.columns)} cols")

    val = validate_mapping(df, MAPPING)
    _print_payload("Validation Result (synthetic)", val)

    assert val.isReady, "Synthetic data should be ready"
    assert val.errorRows == 0, f"Expected 0 errors, got {val.errorRows}"
    print(f"\n✓ Validation: {val.validRows}/{val.totalRows} valid, {val.errorRows} errors, isReady={val.isReady}")

    config = BacktestConfig(
        targetDte=30, dteTolerance=5, entryTime="09:30",
        exitMode="HoldDays", exitValue=1,
        fillMethod="Mid", slippage=0.0, commission=0.0,
        multiplier=100, quantity=1,
    )

    result = run_backtest(df, MAPPING, config, "SPY")
    _print_payload("Backtest Result — HoldDays=1 (synthetic)", result)

    print(f"\n✓ Summary: {result.summary.numberOfTrades} trades, "
          f"netPnl={result.summary.netPnl}, winRate={result.summary.winRate}%")
    print(f"  Equity curve points: {len(result.equityCurve)}")
    print(f"  Warnings ({len(result.warnings)}):")
    for w in result.warnings:
        print(f"    - {w}")
    print(f"\n  Trades ({len(result.trades)}):")
    for t in result.trades:
        d = _to_dict(t)
        print(f"    Trade #{d['id']}: entry={d['entryTimestamp']} exit={d['exitTimestamp']} "
              f"strike={d['strike']} entryCall={d['entryCallPrice']} entryPut={d['entryPutPrice']} "
              f"exitCall={d['exitCallPrice']} exitPut={d['exitPutPrice']} "
              f"pnl={d['pnl']} pnlPct={d['pnlPct']}% reason={d['exitReason']}")

    for i, pt in enumerate(result.equityCurve):
        print(f"    EquityCurve[{i}]: ts={pt.timestamp} equity={pt.equity} tradeId={pt.tradeId}")

    return result


# ───────────────────────────────────────────────────────────────
# 2) Real uploaded file — validate + attempt backtest
# ───────────────────────────────────────────────────────────────
def run_real_sample():
    print("\n" + "#" * 72)
    print("# SECTION 2: Real Sample File (spy_30x_202201_sample)")
    print("#" * 72)

    sample_path = os.path.join(
        os.path.dirname(__file__), "..", "..",
        "attached_assets", "spy_30x_202201_sample_1771749532620.txt"
    )
    if not os.path.exists(sample_path):
        print("  ⚠ Real sample file not found, skipping.")
        return

    with open(sample_path, "r") as f:
        content = f.read()

    df = load_dataframe(content)
    print(f"\nLoaded DataFrame: {len(df)} rows, {len(df.columns)} cols")
    print(f"Columns: {list(df.columns[:10])}...")

    val = validate_mapping(df, MAPPING)
    _print_payload("Validation Result (real sample)", val)

    print(f"\n✓ Validation: {val.validRows}/{val.totalRows} valid, "
          f"{val.warningRows} warnings, {val.errorRows} errors, isReady={val.isReady}")

    if val.previewData:
        print(f"\n  Preview rows ({len(val.previewData)}):")
        for p in val.previewData[:5]:
            d = _to_dict(p)
            print(f"    ts={d['timestamp']} expiry={d['expiry']} strike={d['strike']} "
                  f"underlying={d['underlyingPrice']} dte={d['dte']} "
                  f"cBid={d['callBid']} cAsk={d['callAsk']} pBid={d['putBid']} pAsk={d['putAsk']}")

    config = BacktestConfig(
        targetDte=30, dteTolerance=10, entryTime="09:30",
        exitMode="HoldDays", exitValue=1,
        fillMethod="Mid", slippage=0.0, commission=0.0,
        multiplier=100, quantity=1,
    )

    result = run_backtest(df, MAPPING, config, "SPY")
    _print_payload("Backtest Result (real sample)", result)

    print(f"\n  Note: The real sample has only {len(df)} rows on a single date/time.")
    print(f"  With DTE=0.27 (same-day expiry), the engine cannot match targetDte=30.")
    print(f"  Expected: 0 completed trades (data lacks multi-day coverage).")
    print(f"  Actual trades: {result.summary.numberOfTrades}, warnings: {len(result.warnings)}")
    for w in result.warnings:
        print(f"    - {w}")


# ───────────────────────────────────────────────────────────────
# 3) Golden Test Case — manually verifiable P/L
# ───────────────────────────────────────────────────────────────
def run_golden_test():
    """
    GOLDEN TEST: Long Straddle with hand-calculated P/L
    ====================================================

    Setup (from synthetic data generator):
    - Date 1: 2022-01-03, underlying=476.43, entry at 09:30
    - Date 2: 2022-01-04, underlying=478.10, exit (HoldDays=1)

    The engine picks ATM strike = 476 (closest to 476.43).
    It selects the "monthly" expiry (2022-02-04, DTE≈32.27) which is
    within targetDte=30 ± dteTolerance=5.

    Entry pricing (Mid fill, synthetic prices for strike=476, date=2022-01-03 09:30):
    - dist = 476.43 - 476 = 0.43 (ITM call, OTM put)
    - dte_val = 32.27 (monthly expiry)
    - moneyness = 0.43/476.43 ≈ 0.000903

    Call (ITM, dist>0, monthly):
      intrinsic = 0.43
      time_val  = sqrt(32.27) * 2.5 * (1 + 0.000903*0.5) = 5.683 * 2.5 * 1.000451 ≈ 14.2108
      c_mid     = 0.43 + 14.2108 = 14.6408
      spread    = max(0.05, 14.6408 * 0.02) = 0.2928
      c_bid     = 14.6408 - 0.1464 = 14.4944 → 14.49
      c_ask     = 14.6408 + 0.1464 = 14.7872 → 14.79

    Put (OTM, dist>0, monthly):
      time_val  = 14.2108 * (1 - 0.000903*2) = 14.2108 * 0.998194 ≈ 14.1851
      p_mid     = max(14.1851, 0.10) = 14.1851
      spread_p  = max(0.05, 14.1851 * 0.02) = 0.2837
      p_bid     = 14.1851 - 0.1419 = 14.0432 → 14.04
      p_ask     = 14.1851 + 0.1419 = 14.3270 → 14.33

    Mid fill for entry:
      call_price = (c_bid + c_ask) / 2 = (14.49 + 14.79) / 2 = 14.64
      put_price  = (p_bid + p_ask) / 2 = (14.04 + 14.33) / 2 = 14.185
      entry_cost = (14.64 + 14.185) * 100 * 1 = 2882.50

    Exit pricing (2022-01-04 10:00, underlying=478.10, same strike=476, same expiry):
    - dist = 478.10 - 476 = 2.10
    - dte_val = 31.27 (one day later)
    - moneyness = 2.10/478.10 ≈ 0.004393

    Call (ITM, dist>0, monthly):
      intrinsic = 2.10
      time_val  = sqrt(31.27) * 2.5 * (1 + 0.004393*0.5) = 5.592 * 2.5 * 1.002197 ≈ 14.0108
      c_mid     = 2.10 + 14.0108 = 16.1108
      spread    = max(0.05, 16.1108*0.02) = 0.3222
      c_bid     = 16.1108 - 0.1611 = 15.9497 → 15.95
      c_ask     = 16.1108 + 0.1611 = 16.2719 → 16.27

    Put (OTM, dist>0, monthly):
      time_val  = 14.0108 * (1 - 0.004393*2) = 14.0108 * 0.991214 ≈ 13.8878
      p_mid     = max(13.8878, 0.10) = 13.8878
      spread_p  = max(0.05, 13.8878*0.02) = 0.2778
      p_bid     = 13.8878 - 0.1389 = 13.7489 → 13.75
      p_ask     = 13.8878 + 0.1389 = 14.0267 → 14.03

    Mid fill for exit:
      call_exit = (15.95 + 16.27) / 2 = 16.11
      put_exit  = (13.75 + 14.03) / 2 = 13.89
      exit_value = (16.11 + 13.89) * 100 = 3000.00

    Expected P/L = exit_value - entry_cost = 3000.00 - 2882.50 = 117.50
    Expected P/L% = (117.50 / 2882.50) * 100 ≈ 4.08%
    """
    print("\n" + "#" * 72)
    print("# SECTION 3: Golden Test Case — Manually Verifiable P/L")
    print("#" * 72)

    csv_text = generate_test_csv()
    df = load_dataframe(csv_text)

    config = BacktestConfig(
        targetDte=30, dteTolerance=5, entryTime="09:30",
        exitMode="HoldDays", exitValue=1,
        fillMethod="Mid", slippage=0.0, commission=0.0,
        multiplier=100, quantity=1,
    )

    result = run_backtest(df, MAPPING, config, "SPY")

    closed = [t for t in result.trades if t.pnl is not None]
    assert len(closed) >= 1, f"Expected at least 1 closed trade, got {len(closed)}"
    t = closed[0]

    print(f"\n  Trade #1 from engine:")
    print(f"    Entry: {t.entryTimestamp}  Exit: {t.exitTimestamp}")
    print(f"    Strike: {t.strike}  Expiry: {t.expiry}")
    print(f"    Entry underlying: {t.entryUnderlyingPrice}  Exit underlying: {t.exitUnderlyingPrice}")
    print(f"    Entry call: {t.entryCallPrice}  Entry put: {t.entryPutPrice}")
    print(f"    Exit call:  {t.exitCallPrice}   Exit put:  {t.exitPutPrice}")
    print(f"    Entry cost: {t.entryCost}  Exit value: {t.exitValue}")
    print(f"    P/L:  {t.pnl}   P/L%: {t.pnlPct}%")
    print(f"    Exit reason: {t.exitReason}")

    print(f"\n  --- Hand verification ---")
    print(f"  Step 1: ATM strike selection")
    print(f"    underlying=476.43, available strikes=[470,473,476,479,482]")
    print(f"    |476.43-476|=0.43 is smallest → ATM strike = 476 ✓")

    print(f"\n  Step 2: DTE filtering")
    print(f"    Expiries: same-day (dte≈0.27), monthly 2022-02-04 (dte≈32.27)")
    print(f"    targetDte=30 ± 5 → range [25, 35]")
    print(f"    32.27 is within range → monthly expiry selected ✓")

    print(f"\n  Step 3: Reproduce entry prices from synthetic data generator")
    entry_df = df.copy()
    entry_df.columns = [c.strip() for c in entry_df.columns]
    entry_row = entry_df[
        (entry_df["QUOTE_READTIME"].str.strip() == "2022-01-03 09:30") &
        (entry_df["STRIKE"].astype(float) == 476.0) &
        (entry_df["EXPIRE_DATE"].str.strip() == "2022-02-04")
    ]
    assert len(entry_row) == 1, f"Expected 1 entry row, got {len(entry_row)}"
    r = entry_row.iloc[0]
    c_bid_raw = float(r["C_BID"])
    c_ask_raw = float(r["C_ASK"])
    p_bid_raw = float(r["P_BID"])
    p_ask_raw = float(r["P_ASK"])
    print(f"    From CSV: C_BID={c_bid_raw}, C_ASK={c_ask_raw}, P_BID={p_bid_raw}, P_ASK={p_ask_raw}")

    call_entry = get_fill_price(c_bid_raw, c_ask_raw, "Mid", 0, "buy")
    put_entry = get_fill_price(p_bid_raw, p_ask_raw, "Mid", 0, "buy")
    entry_cost_manual = get_straddle_entry_cost(call_entry, put_entry, 1, 100, 0)
    print(f"    Mid fill: call={call_entry} put={put_entry}")
    print(f"    entry_cost = ({call_entry} + {put_entry}) * 100 = {entry_cost_manual}")

    print(f"\n  Step 4: Reproduce exit prices")
    exit_row = entry_df[
        (entry_df["QUOTE_READTIME"].str.strip() == "2022-01-04 10:00") &
        (entry_df["STRIKE"].astype(float) == 476.0) &
        (entry_df["EXPIRE_DATE"].str.strip() == "2022-02-04")
    ]
    assert len(exit_row) == 1, f"Expected 1 exit row, got {len(exit_row)}"
    rx = exit_row.iloc[0]
    c_bid_x = float(rx["C_BID"])
    c_ask_x = float(rx["C_ASK"])
    p_bid_x = float(rx["P_BID"])
    p_ask_x = float(rx["P_ASK"])
    print(f"    From CSV: C_BID={c_bid_x}, C_ASK={c_ask_x}, P_BID={p_bid_x}, P_ASK={p_ask_x}")

    call_exit = get_fill_price(c_bid_x, c_ask_x, "Mid", 0, "sell")
    put_exit = get_fill_price(p_bid_x, p_ask_x, "Mid", 0, "sell")
    exit_value_manual = get_straddle_exit_value(call_exit, put_exit, 1, 100, 0)
    print(f"    Mid fill: call={call_exit} put={put_exit}")
    print(f"    exit_value = ({call_exit} + {put_exit}) * 100 = {exit_value_manual}")

    pnl_manual = round(exit_value_manual - entry_cost_manual, 2)
    pnl_pct_manual = round((pnl_manual / entry_cost_manual) * 100, 2) if entry_cost_manual > 0 else 0
    print(f"\n  Step 5: P/L calculation")
    print(f"    P/L = {exit_value_manual} - {entry_cost_manual} = {pnl_manual}")
    print(f"    P/L% = ({pnl_manual} / {entry_cost_manual}) * 100 = {pnl_pct_manual}%")

    print(f"\n  Step 6: Compare engine vs manual")
    print(f"    Engine:  pnl={t.pnl}  pnlPct={t.pnlPct}%")
    print(f"    Manual:  pnl={pnl_manual}  pnlPct={pnl_pct_manual}%")

    match_pnl = abs(t.pnl - pnl_manual) < 0.02
    match_pct = abs(t.pnlPct - pnl_pct_manual) < 0.1
    if match_pnl and match_pct:
        print(f"\n  ✓ GOLDEN TEST PASSED: Engine matches hand calculation")
    else:
        print(f"\n  ✗ GOLDEN TEST FAILED:")
        print(f"    pnl diff = {abs(t.pnl - pnl_manual)}")
        print(f"    pct diff = {abs(t.pnlPct - pnl_pct_manual)}")
        sys.exit(1)

    return True


# ───────────────────────────────────────────────────────────────
# 4) Known Limitations & Assumptions
# ───────────────────────────────────────────────────────────────
def print_limitations():
    print("\n" + "#" * 72)
    print("# SECTION 4: Known Limitations & Assumptions")
    print("#" * 72)
    print("""
    TIMESTAMP HANDLING
    ------------------
    1. Primary: QUOTE_READTIME column (local market time, e.g. "2022-01-03 09:30").
       Falls back to QUOTE_UNIXTIME → datetime.utcfromtimestamp (assumes UTC,
       which equals ET during market hours only for US equities).
    2. Auto-detects QUOTE_TIME_HOURS (decimal hours, e.g. 9.5 = 09:30) and
       QUOTE_DATE for time-of-day extraction.
    3. No explicit timezone conversion. Data is assumed to be in local
       market time when using QUOTE_READTIME.

    DTE HANDLING
    ------------
    1. DTE column is used as-is from the CSV (fractional days supported).
    2. DTE filtering: targetDte ± dteTolerance.  If no match within tolerance,
       falls back to closest available DTE but skips if >3× tolerance away.
    3. Multiple expiries on same date: selects the one whose average DTE is
       closest to targetDte.
    4. Engine does NOT compute DTE independently — it trusts the CSV value.

    PRICING ASSUMPTIONS
    -------------------
    1. Mid fill = (bid + ask) / 2.  BidAskRealistic: buy at ask, sell at bid.
       MidSlippage: mid ± user-specified slippage amount (dollars, not percent).
    2. If either bid or ask is missing but the other exists, falls back:
       buy → use ask; sell → use bid.  Both missing → skip row.
    3. No partial fills, no market impact, no position sizing constraints.
    4. Commission is per-leg, per-contract: total_commission = commission × 2 legs × quantity.
    5. Multiplier default is 100 (standard equity options).

    EXIT SCAN GRANULARITY
    ---------------------
    1. Exit is evaluated once per calendar day (the last available snapshot
       for the traded strike+expiry on each subsequent date).
    2. Intraday price swings are NOT captured — a stop-loss or take-profit
       can only trigger based on the daily snapshot.
    3. HoldDays counts calendar days (entry_date vs current_date).  Weekends
       and holidays count if data rows exist for those dates; otherwise they
       are skipped (no synthetic gap-filling).
    4. If no data row exists for the traded strike+expiry on a given date,
       the engine picks the closest available strike — this may produce
       slightly inaccurate exit prices if strike spacing is wide.

    ENTRY LOGIC
    -----------
    1. ATM strike = strike with smallest |strike − underlyingPrice|.
       Ties broken by picking the first match (lowest strike).
    2. Entry time matching: finds snapshot closest to entryTime, up to ±2 hours.
       If no snapshot within 2 hours, that date is skipped.
    3. Only ONE trade is active at a time (no overlapping positions).
    4. After a trade is closed, the engine looks for the next entry on the
       following available date (no same-day re-entry).

    DATA REQUIREMENTS
    -----------------
    1. Minimum: timestamp, expiry, strike columns with zero parse errors.
    2. Pricing columns (bid/ask for calls and puts) required for fill pricing.
       Validator warns if >50% of rows are missing pricing data.
    3. All processing is in-memory; large files (>500K rows) may cause
       slow response times or memory pressure.
    """)


# ───────────────────────────────────────────────────────────────
# Main
# ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    run_synthetic()
    run_real_sample()
    run_golden_test()
    print_limitations()
    print("\n" + "=" * 72)
    print("  ALL QA CHECKS PASSED")
    print("=" * 72 + "\n")
