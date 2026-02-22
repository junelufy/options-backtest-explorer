from typing import List
from backend.api.models import TradeRecord, BacktestSummary, EquityPoint


def compute_summary(trades: List[TradeRecord]) -> BacktestSummary:
    if not trades:
        return BacktestSummary(
            netPnl=0.0, totalReturnPct=0.0, numberOfTrades=0,
            winRate=0.0, avgWin=0.0, avgLoss=0.0,
            maxDrawdown=0.0, avgHoldingDays=0.0
        )

    closed_trades = [t for t in trades if t.pnl is not None]
    open_trades = [t for t in trades if t.pnl is None]

    pnls = [t.pnl for t in closed_trades]
    closed_costs = [t.entryCost for t in closed_trades if t.entryCost > 0]

    net_pnl = sum(pnls) if pnls else 0.0
    total_cost = sum(closed_costs) if closed_costs else 1.0
    total_return_pct = round((net_pnl / total_cost) * 100, 2) if total_cost > 0 else 0.0

    wins = [p for p in pnls if p > 0]
    losses = [p for p in pnls if p <= 0]
    win_rate = round((len(wins) / len(pnls)) * 100, 2) if pnls else 0.0
    avg_win = round(sum(wins) / len(wins), 2) if wins else 0.0
    avg_loss = round(sum(losses) / len(losses), 2) if losses else 0.0

    holding_days = []
    for t in closed_trades:
        if t.exitTimestamp:
            try:
                from datetime import datetime
                entry_dt = _parse_dt(t.entryTimestamp)
                exit_dt = _parse_dt(t.exitTimestamp)
                if entry_dt and exit_dt:
                    holding_days.append((exit_dt - entry_dt).days)
            except Exception:
                pass
    avg_holding = round(sum(holding_days) / len(holding_days), 1) if holding_days else 0.0

    equity_curve = build_equity_curve(trades)
    max_dd = _compute_max_drawdown_from_curve(equity_curve)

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


def _parse_dt(s: str):
    from datetime import datetime
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"]:
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def _compute_max_drawdown_from_curve(curve: List[EquityPoint]) -> float:
    if len(curve) < 2:
        return 0.0
    peak = curve[0].equity
    max_dd = 0.0
    for pt in curve[1:]:
        if pt.equity > peak:
            peak = pt.equity
        dd = peak - pt.equity
        if dd > max_dd:
            max_dd = dd
    return max_dd


def build_equity_curve(trades: List[TradeRecord]) -> List[EquityPoint]:
    curve = []
    equity = 0.0

    if trades:
        curve.append(EquityPoint(
            timestamp=trades[0].entryTimestamp,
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
