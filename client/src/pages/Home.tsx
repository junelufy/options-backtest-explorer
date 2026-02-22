import { useState } from "react";
import { Link } from "wouter";
import { Download, BarChart3, DatabaseZap, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SetupPanel } from "@/components/setup-panel";
import { ResultsDashboard } from "@/components/results-dashboard";
import { useValidateData, useRunBacktest, useLoadSampleData } from "@/hooks/use-backtest";
import { useToast } from "@/hooks/use-toast";
import type { BacktestConfig, BacktestResponse } from "@shared/routes";

export default function Home() {
  const { toast } = useToast();
  
  // App State
  const [fileId, setFileId] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [symbol, setSymbol] = useState<string>("SPY");
  const [config, setConfig] = useState<BacktestConfig>({
    targetDte: 30,
    dteTolerance: 2,
    entryTime: "10:00",
    exitMode: "TakeProfitPct",
    exitValue: 50,
    fillMethod: "Mid",
    slippage: 0,
    commission: 1.0,
    multiplier: 100,
    quantity: 1,
  });
  
  const [results, setResults] = useState<BacktestResponse | null>(null);

  // Queries & Mutations
  const { data: validation } = useValidateData(fileId, mapping);
  const runBacktestMutation = useRunBacktest();
  const loadSampleMutation = useLoadSampleData();

  const handleLoadSample = async () => {
    try {
      const res = await loadSampleMutation.mutateAsync();
      setFileId(res.fileId);
      setHeaders(res.headers);
      // Basic auto-map for sample data
      setMapping({
        timestamp: "timestamp", underlyingPrice: "underlying_price", expiry: "expiry", 
        dte: "dte", strike: "strike", callBid: "call_bid", callAsk: "call_ask", 
        putBid: "put_bid", putAsk: "put_ask"
      });
      toast({ title: "Sample Data Loaded", description: "Ready for validation and backtest." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  const handleRunBacktest = async () => {
    if (!fileId || !validation?.isReady) return;
    
    try {
      const res = await runBacktestMutation.mutateAsync({
        fileId, mapping, config, symbol
      });
      setResults(res);
      toast({ 
        title: "Backtest Complete", 
        description: `Generated ${res.summary.numberOfTrades} trades.` 
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Backtest Failed", description: err.message });
    }
  };

  const exportResults = () => {
    if (!results) return;
    const jsonStr = JSON.stringify(results, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backtest_results_${symbol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      {/* Top Navbar */}
      <header className="h-16 px-6 border-b border-border bg-card flex items-center justify-between shrink-0 z-20 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/50 flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-primary" />
          </div>
          <h1 className="text-xl font-display font-bold text-foreground tracking-tight">
            Options <span className="text-primary">Backtest Explorer</span>
          </h1>
        </div>
        
        <div className="flex items-center gap-4">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleLoadSample}
            disabled={loadSampleMutation.isPending}
            className="hidden md:flex border-primary/20 hover:bg-primary/10 text-primary"
          >
            <DatabaseZap className="w-4 h-4 mr-2" />
            {loadSampleMutation.isPending ? "Loading..." : "Load Sample Data"}
          </Button>
          <Link href="/position">
            <Button variant="outline" size="sm" className="border-primary/20 hover:bg-primary/10 text-primary" data-testid="btn-position-builder">
              <Layers className="w-4 h-4 mr-2" />
              Position Builder
            </Button>
          </Link>
          <Button 
            variant="secondary" 
            size="sm" 
            onClick={exportResults}
            disabled={!results}
          >
            <Download className="w-4 h-4 mr-2" />
            Export Results
          </Button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex flex-1 overflow-hidden relative">
        <SetupPanel 
          fileId={fileId}
          setFileId={setFileId}
          headers={headers}
          setHeaders={setHeaders}
          mapping={mapping}
          setMapping={setMapping}
          config={config}
          setConfig={setConfig}
          symbol={symbol}
          setSymbol={setSymbol}
          isReady={!!validation?.isReady}
          onRunBacktest={handleRunBacktest}
          isBacktesting={runBacktestMutation.isPending}
        />
        
        <ResultsDashboard 
          validation={validation}
          results={results}
        />
      </div>
    </div>
  );
}
