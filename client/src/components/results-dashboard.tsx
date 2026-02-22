import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ArrowUpRight, ArrowDownRight, Activity, AlertCircle, FileText } from "lucide-react";
import { PayoffChart } from "./payoff-chart";
import { EquityCurve } from "./equity-curve";
import type { BacktestResponse, ValidationResponse, Trade } from "@shared/routes";
import { useState } from "react";
import { clsx } from "clsx";

interface ResultsDashboardProps {
  validation: ValidationResponse | undefined;
  results: BacktestResponse | null;
}

export function ResultsDashboard({ validation, results }: ResultsDashboardProps) {
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);

  const selectedTrade = results?.trades.find(t => t.id === selectedTradeId) || null;

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background">
      <Tabs defaultValue="summary" className="flex-1 flex flex-col">
        <div className="px-6 pt-4 pb-2 border-b border-border bg-card shadow-sm z-10 flex items-center justify-between">
          <TabsList className="bg-muted/50">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="payoff">Payoff Chart</TabsTrigger>
            <TabsTrigger value="equity">Equity Curve</TabsTrigger>
            <TabsTrigger value="trades">Trade Log</TabsTrigger>
            <TabsTrigger value="preview">Data Preview</TabsTrigger>
            <TabsTrigger value="validation" className="relative">
              Validation
              {validation && validation.errorRows > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-destructive rounded-full" />
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {/* SUMMARY TAB */}
          <TabsContent value="summary" className="mt-0 space-y-6">
            {!results ? (
              <EmptyState title="No Backtest Results" desc="Run a backtest from the setup panel to see your strategy performance." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard 
                  title="Net P/L" 
                  value={`$${results.summary.netPnl.toLocaleString(undefined, {minimumFractionDigits: 2})}`} 
                  trend={results.summary.netPnl >= 0 ? 'up' : 'down'}
                  highlight
                />
                <MetricCard 
                  title="Total Return" 
                  value={`${results.summary.totalReturnPct.toFixed(2)}%`} 
                  trend={results.summary.totalReturnPct >= 0 ? 'up' : 'down'}
                />
                <MetricCard 
                  title="Win Rate" 
                  value={`${(results.summary.winRate * 100).toFixed(1)}%`} 
                  trend={results.summary.winRate >= 0.5 ? 'up' : 'down'}
                />
                <MetricCard 
                  title="Max Drawdown" 
                  value={`${(results.summary.maxDrawdown * 100).toFixed(2)}%`} 
                  trend="down"
                  inverseTrend
                />
                <MetricCard title="Total Trades" value={results.summary.numberOfTrades.toString()} />
                <MetricCard title="Average Win" value={`$${results.summary.avgWin.toFixed(2)}`} trend="up" />
                <MetricCard title="Average Loss" value={`$${results.summary.avgLoss.toFixed(2)}`} trend="down" />
                <MetricCard title="Avg Holding Days" value={`${results.summary.avgHoldingDays.toFixed(1)}d`} />
              </div>
            )}
          </TabsContent>

          {/* PAYOFF TAB */}
          <TabsContent value="payoff" className="mt-0">
            <PayoffChart trade={selectedTrade || (results?.trades[0] || null)} />
            {!selectedTrade && results?.trades.length && (
              <p className="text-sm text-muted-foreground mt-4 text-center">Showing first trade. Select a specific trade from the Trade Log tab.</p>
            )}
          </TabsContent>

          {/* EQUITY CURVE TAB */}
          <TabsContent value="equity" className="mt-0">
            <EquityCurve data={results?.equityCurve || []} />
          </TabsContent>

          {/* TRADE LOG TAB */}
          <TabsContent value="trades" className="mt-0">
            {!results ? (
              <EmptyState title="No Trades" desc="Run a backtest to generate trades." />
            ) : (
              <div className="border border-border rounded-xl overflow-hidden glass-panel">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Entry Date</TableHead>
                      <TableHead>Exit Date</TableHead>
                      <TableHead>Symbol</TableHead>
                      <TableHead>Strike</TableHead>
                      <TableHead className="text-right">Entry Cost</TableHead>
                      <TableHead className="text-right">Exit Value</TableHead>
                      <TableHead className="text-right">P/L</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {results.trades.map(trade => (
                      <TableRow 
                        key={trade.id} 
                        className={clsx(
                          "cursor-pointer hover:bg-muted/30 transition-colors",
                          selectedTradeId === trade.id && "bg-primary/10 hover:bg-primary/20"
                        )}
                        onClick={() => setSelectedTradeId(trade.id)}
                      >
                        <TableCell className="font-mono text-sm">{trade.entryTimestamp}</TableCell>
                        <TableCell className="font-mono text-sm">{trade.exitTimestamp || '-'}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">{trade.underlyingSymbol}</Badge>
                        </TableCell>
                        <TableCell className="font-mono">{trade.strike}</TableCell>
                        <TableCell className="text-right font-mono">${trade.entryCost.toFixed(2)}</TableCell>
                        <TableCell className="text-right font-mono">{trade.exitValue ? `$${trade.exitValue.toFixed(2)}` : '-'}</TableCell>
                        <TableCell className={clsx(
                          "text-right font-mono font-semibold",
                          trade.pnl && trade.pnl > 0 ? "text-success" : trade.pnl && trade.pnl < 0 ? "text-destructive" : ""
                        )}>
                          {trade.pnl ? `${trade.pnl > 0 ? '+' : ''}$${trade.pnl.toFixed(2)}` : '-'}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-xs font-normal bg-background">{trade.exitReason}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          {/* DATA PREVIEW TAB */}
          <TabsContent value="preview" className="mt-0">
            {!validation?.previewData ? (
              <EmptyState title="No Data" desc="Upload and map a file to preview mapped data." />
            ) : (
              <div className="border border-border rounded-xl overflow-hidden glass-panel">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Underlying</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead>DTE</TableHead>
                      <TableHead>Strike</TableHead>
                      <TableHead className="text-right">Call Bid/Ask</TableHead>
                      <TableHead className="text-right">Put Bid/Ask</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {validation.previewData.slice(0, 100).map((row, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-muted-foreground">{row.originalRowIndex}</TableCell>
                        <TableCell className="font-mono text-sm">{row.timestamp}</TableCell>
                        <TableCell className="font-mono">${row.underlyingPrice?.toFixed(2) || '-'}</TableCell>
                        <TableCell className="font-mono text-sm">{row.expiry}</TableCell>
                        <TableCell>{row.dte}</TableCell>
                        <TableCell className="font-mono">{row.strike}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {row.callBid} / {row.callAsk}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {row.putBid} / {row.putAsk}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          {/* VALIDATION TAB */}
          <TabsContent value="validation" className="mt-0">
            {!validation ? (
              <EmptyState title="No Validation Data" desc="Upload and map a file to run validation." />
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-4 gap-4">
                  <Card className="bg-card border-border"><CardContent className="p-4 flex flex-col gap-1"><span className="text-muted-foreground text-sm">Total Rows</span><span className="text-2xl font-semibold">{validation.totalRows}</span></CardContent></Card>
                  <Card className="bg-success/5 border-success/20"><CardContent className="p-4 flex flex-col gap-1"><span className="text-success text-sm">Valid</span><span className="text-2xl font-semibold text-success">{validation.validRows}</span></CardContent></Card>
                  <Card className="bg-yellow-500/5 border-yellow-500/20"><CardContent className="p-4 flex flex-col gap-1"><span className="text-yellow-500 text-sm">Warnings</span><span className="text-2xl font-semibold text-yellow-500">{validation.warningRows}</span></CardContent></Card>
                  <Card className="bg-destructive/5 border-destructive/20"><CardContent className="p-4 flex flex-col gap-1"><span className="text-destructive text-sm">Errors</span><span className="text-2xl font-semibold text-destructive">{validation.errorRows}</span></CardContent></Card>
                </div>
                
                {validation.issues.length > 0 && (
                  <div className="border border-border rounded-xl overflow-hidden glass-panel">
                    <Table>
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead className="w-24">Row</TableHead>
                          <TableHead className="w-32">Severity</TableHead>
                          <TableHead className="w-48">Field</TableHead>
                          <TableHead>Message</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {validation.issues.map((issue, i) => (
                          <TableRow key={i}>
                            <TableCell className="font-mono text-muted-foreground">{issue.rowIndex}</TableCell>
                            <TableCell>
                              <Badge variant={issue.severity === 'error' ? 'destructive' : 'secondary'} className={issue.severity === 'warning' ? 'bg-yellow-500/20 text-yellow-500' : ''}>
                                {issue.severity.toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-sm">{issue.field}</TableCell>
                            <TableCell>{issue.message}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

        </div>
      </Tabs>
    </div>
  );
}

function EmptyState({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="h-[400px] flex flex-col items-center justify-center text-center p-8 rounded-xl border border-dashed border-border/50 bg-card/20">
      <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
        <FileText className="w-8 h-8 text-muted-foreground" />
      </div>
      <h3 className="text-xl font-display font-semibold mb-2">{title}</h3>
      <p className="text-muted-foreground max-w-sm">{desc}</p>
    </div>
  );
}

function MetricCard({ title, value, trend, highlight, inverseTrend }: { title: string; value: string; trend?: 'up' | 'down'; highlight?: boolean; inverseTrend?: boolean }) {
  const isPositive = trend === 'up';
  // If inverseTrend is true, 'down' is good (e.g. drawdown)
  const isGood = inverseTrend ? trend === 'down' : isPositive;
  
  return (
    <Card className={clsx("transition-all duration-300 hover:shadow-lg glass-panel", highlight && "border-primary/50 shadow-primary/10")}>
      <CardContent className="p-6 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-muted-foreground tracking-wide">{title}</span>
          {trend && (
            <div className={clsx("p-1.5 rounded-full", isGood ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive")}>
              {trend === 'up' ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
            </div>
          )}
        </div>
        <div className={clsx("text-3xl font-display font-bold", highlight && "text-gradient")}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
