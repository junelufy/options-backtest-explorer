import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Legend } from "recharts";
import type { Trade } from "@shared/routes";
import { useMemo } from "react";

interface PayoffChartProps {
  trade: Trade | null;
}

export function PayoffChart({ trade }: PayoffChartProps) {
  
  const data = useMemo(() => {
    if (!trade) return [];
    const points = [];
    const minPrice = trade.strike * 0.8;
    const maxPrice = trade.strike * 1.2;
    const step = (maxPrice - minPrice) / 100;
    
    for (let p = minPrice; p <= maxPrice; p += step) {
      // Long Straddle Expiration Payoff: Max(0, S-K) + Max(0, K-S) - EntryCost
      const callPayoff = Math.max(0, p - trade.strike);
      const putPayoff = Math.max(0, trade.strike - p);
      const expirationPayoff = callPayoff + putPayoff - trade.entryCost;
      
      // Mock T+0 Payoff (smoother curve approaching expiration)
      // We simulate intrinsic time value holding the curve up.
      const intrinsic = callPayoff + putPayoff;
      const timeValue = Math.max(0, trade.entryCost - intrinsic) * 0.6; // Mock 40% decay
      const t0Payoff = intrinsic + timeValue - trade.entryCost;

      points.push({
        price: p,
        expiration: expirationPayoff,
        t0: t0Payoff,
      });
    }
    return points;
  }, [trade]);

  if (!trade) {
    return (
      <div className="h-[400px] flex flex-col items-center justify-center text-muted-foreground bg-muted/10 rounded-xl border border-dashed border-border/50">
        <LineChart className="w-12 h-12 mb-4 opacity-20" />
        <p>Select a trade from the Trade Log to view payoff diagram</p>
      </div>
    );
  }

  return (
    <div className="h-[450px] w-full p-4 glass-panel rounded-xl">
      <div className="mb-4 flex items-center justify-between px-4">
        <div>
          <h3 className="text-lg font-display font-semibold text-foreground">Payoff Profile</h3>
          <p className="text-sm text-muted-foreground">{trade.underlyingSymbol} {trade.expiry} {trade.strike} Straddle</p>
        </div>
        <div className="text-right">
          <div className="text-sm text-muted-foreground">Entry Cost</div>
          <div className="font-mono text-lg font-semibold text-primary">${trade.entryCost.toFixed(2)}</div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height="80%">
        <LineChart data={data} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis 
            dataKey="price" 
            type="number" 
            domain={['dataMin', 'dataMax']} 
            tickFormatter={(val) => `$${val.toFixed(0)}`}
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: "hsl(var(--muted-foreground))", fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <YAxis 
            tickFormatter={(val) => `$${val.toFixed(0)}`}
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: "hsl(var(--muted-foreground))", fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <Tooltip 
            contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "8px" }}
            itemStyle={{ fontFamily: "var(--font-mono)" }}
            labelStyle={{ color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}
            formatter={(value: number) => [`$${value.toFixed(2)}`, undefined]}
            labelFormatter={(label: number) => `Underlying: $${label.toFixed(2)}`}
          />
          <Legend />
          
          <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" opacity={0.5} />
          <ReferenceLine x={trade.strike} stroke="hsl(var(--primary))" strokeDasharray="3 3" label={{ position: 'top', value: 'Strike', fill: 'hsl(var(--primary))', fontSize: 12 }} />
          <ReferenceLine x={trade.entryUnderlyingPrice} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" label={{ position: 'bottom', value: 'Entry', fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />

          <Line 
            type="monotone" 
            dataKey="expiration" 
            name="Expiration" 
            stroke="hsl(var(--primary))" 
            strokeWidth={2} 
            dot={false}
          />
          <Line 
            type="monotone" 
            dataKey="t0" 
            name="Estimated T+0" 
            stroke="hsl(var(--success))" 
            strokeWidth={2} 
            strokeDasharray="5 5"
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
