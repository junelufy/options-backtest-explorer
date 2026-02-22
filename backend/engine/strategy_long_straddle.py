import pandas as pd
from backend.api.models import BacktestConfig, ColumnMapping, BacktestResponse, BacktestSummary, TradeRecord, EquityPoint

def run_backtest(df: pd.DataFrame, mapping: ColumnMapping, config: BacktestConfig, symbol: str) -> BacktestResponse:
    return BacktestResponse(
        summary=BacktestSummary(
            netPnl=0.0,
            totalReturnPct=0.0,
            numberOfTrades=0,
            winRate=0.0,
            avgWin=0.0,
            avgLoss=0.0,
            maxDrawdown=0.0,
            avgHoldingDays=0.0
        ),
        trades=[],
        equityCurve=[],
        warnings=["Backtest engine stub executed."]
    )