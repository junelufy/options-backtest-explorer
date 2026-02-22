import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import type { BacktestResponse } from "@shared/routes";

interface EquityCurveProps {
  data: BacktestResponse["equityCurve"];
}

export function EquityCurve({ data }: EquityCurveProps) {
  if (!data || data.length === 0) {
    return (
      <div className="h-[400px] flex items-center justify-center text-muted-foreground bg-muted/10 rounded-xl border border-dashed border-border/50">
        <p>Run a backtest to view equity curve</p>
      </div>
    );
  }

  // Calculate min/max for proper scaling
  const minEquity = Math.min(...data.map(d => d.equity)) * 0.95;
  const maxEquity = Math.max(...data.map(d => d.equity)) * 1.05;

  return (
    <div className="h-[450px] w-full p-4 glass-panel rounded-xl">
      <div className="mb-4 px-4">
        <h3 className="text-lg font-display font-semibold text-foreground">Equity Curve</h3>
        <p className="text-sm text-muted-foreground">Cumulative portfolio value over time</p>
      </div>
      <ResponsiveContainer width="100%" height="80%">
        <AreaChart data={data} margin={{ top: 10, right: 30, left: 20, bottom: 20 }}>
          <defs>
            <linearGradient id="colorEquity" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis 
            dataKey="timestamp" 
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
            minTickGap={50}
          />
          <YAxis 
            domain={[minEquity, maxEquity]}
            tickFormatter={(val) => `$${val.toLocaleString()}`}
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: "hsl(var(--muted-foreground))", fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <Tooltip 
            contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "8px" }}
            itemStyle={{ fontFamily: "var(--font-mono)", color: "hsl(var(--primary))" }}
            labelStyle={{ color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}
            formatter={(value: number) => [`$${value.toLocaleString(undefined, {minimumFractionDigits: 2})}`, "Equity"]}
          />
          <Area 
            type="monotone" 
            dataKey="equity" 
            stroke="hsl(var(--primary))" 
            strokeWidth={2}
            fillOpacity={1} 
            fill="url(#colorEquity)" 
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
