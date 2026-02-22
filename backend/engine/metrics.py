from typing import List
from backend.api.models import TradeRecord, BacktestSummary, EquityPoint


def compute_summary(trades: List[TradeRecord]) -> BacktestSummary:
    if not trades:
        return BacktestSummary(
            netPnl=0.0, totalReturnPct=0.0, numberOfTrades=0,
            winRate=0.0, avgWin=0.0, avgLoss=0.0,
            maxDrawdown=0.0, avgHoldingDays=0.0
        )

    pnls = [t.pnl for t in trades if t.pnl is not None]
    costs = [t.entryCost for t in trades if t.entryCost > 0]

    net_pnl = sum(pnls)
    total_cost = sum(costs) if costs else 1.0
    total_return_pct = round((net_pnl / total_cost) * 100, 2) if total_cost > 0 else 0.0

    wins = [p for p in pnls if p > 0]
    losses = [p for p in pnls if p <= 0]
    win_rate = round((len(wins) / len(pnls)) * 100, 2) if pnls else 0.0
    avg_win = round(sum(wins) / len(wins), 2) if wins else 0.0
    avg_loss = round(sum(losses) / len(losses), 2) if losses else 0.0

    holding_days = []
    for t in trades:
        if t.entryDte is not None and t.exitTimestamp is not None:
            try:
                from datetime import datetime
                entry_dt = datetime.fromisoformat(t.entryTimestamp.replace("Z", "+00:00")) if "T" in t.entryTimestamp else datetime.strptime(t.entryTimestamp, "%Y-%m-%d %H:%M")
                exit_dt = datetime.fromisoformat(t.exitTimestamp.replace("Z", "+00:00")) if "T" in t.exitTimestamp else datetime.strptime(t.exitTimestamp, "%Y-%m-%d %H:%M")
                holding_days.append((exit_dt - entry_dt).days)
            except Exception:
                pass
    avg_holding = round(sum(holding_days) / len(holding_days), 1) if holding_days else 0.0

    max_dd = _compute_max_drawdown(pnls)

    return BacktestSummary(
        netPnl=round(net_pnl, 2),
        totalReturnPct=total_return_pct,
        numberOfTrades=len(trades),
        winRate=win_rate,
        avgWin=avg_win,
        avgLoss=avg_loss,
        maxDrawdown=round(max_dd, 2),
        avgHoldingDays=avg_holding
    )


def _compute_max_drawdown(pnls: List[float]) -> float:
    if not pnls:
        return 0.0
    cumulative = 0.0
    peak = 0.0
    max_dd = 0.0
    for p in pnls:
        cumulative += p
        if cumulative > peak:
            peak = cumulative
        dd = peak - cumulative
        if dd > max_dd:
            max_dd = dd
    return max_dd


def build_equity_curve(trades: List[TradeRecord]) -> List[EquityPoint]:
    curve = []
    equity = 0.0

    curve.append(EquityPoint(
        timestamp=trades[0].entryTimestamp if trades else "start",
        equity=0.0,
        tradeId=None
    ))

    for t in trades:
        if t.pnl is not None:
            equity += t.pnl
            ts = t.exitTimestamp or t.entryTimestamp
            curve.append(EquityPoint(
                timestamp=ts,
                equity=round(equity, 2),
                tradeId=t.id
            ))

    return curve
