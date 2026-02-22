from backend.api.models import PayoffRequest, PayoffResponse, PayoffPoint
import numpy as np

def calculate_payoff(req: PayoffRequest) -> PayoffResponse:
    prices = np.linspace(req.strike * (1 - req.rangePct), req.strike * (1 + req.rangePct), 100)
    entry_cost = (req.entryCallPrice + req.entryPutPrice) * req.multiplier * req.quantity
    
    exp_curve = []
    t0_curve = []
    
    for p in prices:
        call_val = max(0, p - req.strike) * req.multiplier * req.quantity
        put_val = max(0, req.strike - p) * req.multiplier * req.quantity
        pnl = (call_val + put_val) - entry_cost
        exp_curve.append(PayoffPoint(underlyingPrice=p, pnl=pnl))
        t0_curve.append(PayoffPoint(underlyingPrice=p, pnl=pnl * 0.5)) 
        
    lower_be = req.strike - (req.entryCallPrice + req.entryPutPrice)
    upper_be = req.strike + (req.entryCallPrice + req.entryPutPrice)
    
    return PayoffResponse(
        expirationCurve=exp_curve,
        tZeroCurve=t0_curve,
        breakEvens=[lower_be, upper_be],
        maxLoss=-entry_cost,
        maxProfit="Unlimited"
    )