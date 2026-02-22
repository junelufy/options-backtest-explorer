"""
Smoke test for backtest engine using synthetic test data.
Tests: upload, validate, backtest (multiple exit modes), and payload shapes.
"""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import json
import pandas as pd
import io
from backend.tests.generate_test_data import generate_test_csv
from backend.core.data_loader import load_csv_headers, load_csv_full
from backend.core.validator import validate_mapping
from backend.engine.strategy_long_straddle import run_backtest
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

def sep(title):
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}")


def test_headers():
    sep("TEST 1: CSV Headers")
    csv_content = generate_test_csv()
    headers = load_csv_headers(csv_content)
    stripped = [h.strip() for h in headers]
    print(f"  Columns found: {len(stripped)}")
    assert "QUOTE_READTIME" in stripped or " QUOTE_READTIME" in headers, "QUOTE_READTIME not found"
    assert "STRIKE" in stripped or " STRIKE" in headers, "STRIKE not found"
    print("  PASS: All expected columns present")


def test_validation():
    sep("TEST 2: Validation")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)
    result = validate_mapping(df, MAPPING, symbol="SPY")

    print(f"  totalRows: {result.totalRows}")
    print(f"  validRows: {result.validRows}")
    print(f"  warningRows: {result.warningRows}")
    print(f"  errorRows: {result.errorRows}")
    print(f"  isReady: {result.isReady}")
    print(f"  issues count: {len(result.issues)}")
    print(f"  previewData count: {len(result.previewData)}")

    assert result.totalRows == 60, f"Expected 60 rows, got {result.totalRows}"
    assert result.isReady, "Validation should be ready"
    assert result.errorRows == 0, f"Expected 0 error rows, got {result.errorRows}"
    assert len(result.previewData) > 0, "Should have preview data"

    if result.issues:
        print(f"  First 3 issues:")
        for iss in result.issues[:3]:
            print(f"    Row {iss.rowIndex}: [{iss.severity}] {iss.field} - {iss.message}")

    print("  PASS: Validation OK")


def test_backtest_hold_days():
    sep("TEST 3: Backtest - HoldDays exit")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)

    config = BacktestConfig(
        targetDte=30,
        dteTolerance=5,
        entryTime="09:30",
        exitMode="HoldDays",
        exitValue=1,
        fillMethod="Mid",
        slippage=0.0,
        commission=0.0,
        multiplier=100,
        quantity=1,
    )

    result = run_backtest(df, MAPPING, config, "SPY")

    print(f"  Summary:")
    print(f"    netPnl: {result.summary.netPnl}")
    print(f"    totalReturnPct: {result.summary.totalReturnPct}%")
    print(f"    numberOfTrades: {result.summary.numberOfTrades}")
    print(f"    winRate: {result.summary.winRate}%")
    print(f"    avgWin: {result.summary.avgWin}")
    print(f"    avgLoss: {result.summary.avgLoss}")
    print(f"    maxDrawdown: {result.summary.maxDrawdown}")
    print(f"    avgHoldingDays: {result.summary.avgHoldingDays}")

    print(f"\n  Trades ({len(result.trades)}):")
    for t in result.trades:
        print(f"    #{t.id}: entry={t.entryTimestamp} exit={t.exitTimestamp} strike={t.strike} "
              f"callEntry={t.entryCallPrice} putEntry={t.entryPutPrice} "
              f"callExit={t.exitCallPrice} putExit={t.exitPutPrice} "
              f"cost={t.entryCost} exitVal={t.exitValue} pnl={t.pnl} reason={t.exitReason}")

    print(f"\n  Equity curve ({len(result.equityCurve)} points):")
    for pt in result.equityCurve:
        print(f"    {pt.timestamp}: equity={pt.equity} tradeId={pt.tradeId}")

    print(f"\n  Warnings ({len(result.warnings)}):")
    for w in result.warnings:
        print(f"    - {w}")

    assert result.summary.numberOfTrades > 0, "Should have at least 1 trade"
    assert len(result.trades) > 0, "Trades list should not be empty"
    assert len(result.equityCurve) > 0, "Equity curve should not be empty"

    for t in result.trades:
        if t.exitTimestamp:
            assert t.pnl is not None, f"Trade #{t.id} has exit but no P/L"
            assert t.exitCallPrice is not None, f"Trade #{t.id} missing exit call price"
            assert t.exitPutPrice is not None, f"Trade #{t.id} missing exit put price"

    print("  PASS: HoldDays backtest OK")


def test_backtest_take_profit():
    sep("TEST 4: Backtest - TakeProfitPct exit")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)

    config = BacktestConfig(
        targetDte=30,
        dteTolerance=5,
        entryTime="09:30",
        exitMode="TakeProfitPct",
        exitValue=5.0,
        fillMethod="BidAskRealistic",
        slippage=0.0,
        commission=1.50,
        multiplier=100,
        quantity=2,
    )

    result = run_backtest(df, MAPPING, config, "SPY")
    print(f"  Trades: {result.summary.numberOfTrades}, netPnl: {result.summary.netPnl}")
    for t in result.trades:
        print(f"    #{t.id}: pnl={t.pnl} reason={t.exitReason} qty={t.quantity}")
    print(f"  Warnings: {len(result.warnings)}")
    for w in result.warnings:
        print(f"    - {w}")
    print("  PASS: TakeProfitPct backtest OK")


def test_backtest_dte_threshold():
    sep("TEST 5: Backtest - DteThreshold exit")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)

    config = BacktestConfig(
        targetDte=30,
        dteTolerance=5,
        entryTime="10:00",
        exitMode="DteThreshold",
        exitValue=28,
        fillMethod="MidSlippage",
        slippage=0.10,
        commission=0.0,
        multiplier=100,
        quantity=1,
    )

    result = run_backtest(df, MAPPING, config, "SPY")
    print(f"  Trades: {result.summary.numberOfTrades}, netPnl: {result.summary.netPnl}")
    for t in result.trades:
        print(f"    #{t.id}: pnl={t.pnl} reason={t.exitReason} entryDte={t.entryDte}")
    print(f"  Warnings: {len(result.warnings)}")
    print("  PASS: DteThreshold backtest OK")


def test_backtest_unix_timestamp():
    sep("TEST 6: Backtest with QUOTE_UNIXTIME as timestamp")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)

    unix_mapping = ColumnMapping(
        timestamp="QUOTE_UNIXTIME",
        expiry="EXPIRE_DATE",
        strike="STRIKE",
        underlyingPrice="UNDERLYING_LAST",
        dte="DTE",
        callBid="C_BID",
        callAsk="C_ASK",
        putBid="P_BID",
        putAsk="P_ASK",
    )

    config = BacktestConfig(
        targetDte=30,
        dteTolerance=5,
        entryTime="09:30",
        exitMode="HoldDays",
        exitValue=1,
        fillMethod="Mid",
        slippage=0.0,
        commission=0.0,
        multiplier=100,
        quantity=1,
    )

    result = run_backtest(df, unix_mapping, config, "SPY")
    print(f"  Trades: {result.summary.numberOfTrades}, netPnl: {result.summary.netPnl}")
    for t in result.trades:
        print(f"    #{t.id}: entry={t.entryTimestamp} exit={t.exitTimestamp} pnl={t.pnl} reason={t.exitReason}")
    print(f"  Warnings: {len(result.warnings)}")
    for w in result.warnings:
        print(f"    - {w}")

    assert result.summary.numberOfTrades > 0, "Unix timestamp mapping should still produce trades"
    print("  PASS: Unix timestamp backtest OK")


def test_payload_shapes():
    sep("TEST 7: Response payload shape verification")
    csv_content = generate_test_csv()
    df = load_csv_full(csv_content)

    config = BacktestConfig(
        targetDte=30, dteTolerance=5, entryTime="09:30",
        exitMode="HoldDays", exitValue=1, fillMethod="Mid",
    )

    result = run_backtest(df, MAPPING, config, "SPY")

    summary_dict = result.summary.model_dump()
    expected_summary_keys = {"netPnl", "totalReturnPct", "numberOfTrades", "winRate", "avgWin", "avgLoss", "maxDrawdown", "avgHoldingDays"}
    assert set(summary_dict.keys()) == expected_summary_keys, f"Summary keys mismatch: {set(summary_dict.keys())}"

    if result.trades:
        trade_dict = result.trades[0].model_dump()
        expected_trade_keys = {
            "id", "entryTimestamp", "exitTimestamp", "underlyingSymbol", "expiry", "strike",
            "strategy", "entryCallPrice", "entryPutPrice", "exitCallPrice", "exitPutPrice",
            "entryCost", "exitValue", "pnl", "pnlPct", "exitReason",
            "entryUnderlyingPrice", "exitUnderlyingPrice", "entryDte", "quantity", "multiplier"
        }
        assert set(trade_dict.keys()) == expected_trade_keys, f"Trade keys mismatch: {set(trade_dict.keys())}"

    if result.equityCurve:
        eq_dict = result.equityCurve[0].model_dump()
        expected_eq_keys = {"timestamp", "equity", "tradeId"}
        assert set(eq_dict.keys()) == expected_eq_keys, f"Equity keys mismatch: {set(eq_dict.keys())}"

    val_result = validate_mapping(df, MAPPING, "SPY")
    val_dict = val_result.model_dump()
    expected_val_keys = {"totalRows", "validRows", "warningRows", "errorRows", "issues", "previewData", "isReady"}
    assert set(val_dict.keys()) == expected_val_keys, f"Validation keys mismatch: {set(val_dict.keys())}"

    print("  All payload shapes match expected TypeScript interfaces")
    print("  PASS: Payload shape verification OK")


if __name__ == "__main__":
    tests = [
        test_headers,
        test_validation,
        test_backtest_hold_days,
        test_backtest_take_profit,
        test_backtest_dte_threshold,
        test_backtest_unix_timestamp,
        test_payload_shapes,
    ]

    passed = 0
    failed = 0
    for test in tests:
        try:
            test()
            passed += 1
        except Exception as e:
            print(f"  FAIL: {e}")
            import traceback
            traceback.print_exc()
            failed += 1

    sep(f"RESULTS: {passed} passed, {failed} failed out of {len(tests)}")
    sys.exit(1 if failed > 0 else 0)
