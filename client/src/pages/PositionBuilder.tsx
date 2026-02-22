import { useState, useCallback, useMemo } from "react";
import { Link } from "wouter";
import { Plus, Trash2, BarChart3, ArrowLeft, Download, Upload, Loader2, AlertTriangle, TrendingUp, TrendingDown, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Legend } from "recharts";
import type {
  LegSpec, PositionSpec, PositionEntry, EvalResult,
  PositionPayoffResponse, AvailableTimestampsResponse
} from "@shared/routes";

let legCounter = 0;
function nextLegId() {
  legCounter++;
  return `leg-${legCounter}`;
}

function createDefaultLeg(strike?: number, expiry?: string): LegSpec {
  return {
    legId: nextLegId(),
    direction: "long",
    optionType: "call",
    strike: strike ?? 476,
    expiry: expiry ?? "2022-02-02",
    quantity: 1,
    multiplierOverride: null,
  };
}

interface FileInfo {
  fileId: string;
  filename: string;
  rowCount: number;
}

interface ChainInfo {
  expiries: string[];
  strikes: number[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.message || "Request failed");
  }
  return res.json();
}

export default function PositionBuilder() {
  const { toast } = useToast();

  const [availableFiles, setAvailableFiles] = useState<FileInfo[]>([]);
  const [fileId, setFileId] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [headers, setHeaders] = useState<string[]>([]);
  const [availableTimestamps, setAvailableTimestamps] = useState<AvailableTimestampsResponse | null>(null);
  const [chainInfo, setChainInfo] = useState<ChainInfo | null>(null);

  const [legs, setLegs] = useState<LegSpec[]>([
    { ...createDefaultLeg(), direction: "long", optionType: "call" },
    { ...createDefaultLeg(), direction: "long", optionType: "put" },
  ]);
  const [symbol, setSymbol] = useState("SPY");
  const [entryTimestamp, setEntryTimestamp] = useState("2022-01-03 09:30");
  const [evalTimestamp, setEvalTimestamp] = useState("2022-01-05 16:00");
  const [multiplier, setMultiplier] = useState(100);
  const [commission, setCommission] = useState(0);
  const [entryFillMethod, setEntryFillMethod] = useState("Mid");
  const [evalMarkMethod, setEvalMarkMethod] = useState("Mid");
  const [slippage, setSlippage] = useState(0);

  const [entry, setEntry] = useState<PositionEntry | null>(null);
  const [evalResult, setEvalResult] = useState<EvalResult | null>(null);
  const [payoff, setPayoff] = useState<PositionPayoffResponse | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [showMapping, setShowMapping] = useState(false);

  const MAPPING_FIELDS = [
    { key: "timestamp", label: "Timestamp" },
    { key: "expiry", label: "Expiry" },
    { key: "strike", label: "Strike" },
    { key: "underlyingPrice", label: "Underlying" },
    { key: "dte", label: "DTE" },
    { key: "callBid", label: "Call Bid" },
    { key: "callAsk", label: "Call Ask" },
    { key: "putBid", label: "Put Bid" },
    { key: "putAsk", label: "Put Ask" },
  ];

  const positionSpec: PositionSpec = useMemo(() => ({
    legs, entryTimestamp, symbol, multiplier, commission,
    entryFillMethod, evalMarkMethod, slippage,
  }), [legs, entryTimestamp, symbol, multiplier, commission, entryFillMethod, evalMarkMethod, slippage]);

  const fetchFiles = useCallback(async () => {
    const res = await fetch("/api/data/files");
    const data = await res.json();
    return (data.files || []) as FileInfo[];
  }, []);

  const loadChainAndTimestamps = useCallback(async (fid: string, mp: Record<string, string>) => {
    const [tsData, ci] = await Promise.all([
      postJson<AvailableTimestampsResponse>("/api/position/timestamps", { fileId: fid, mapping: mp }),
      postJson<ChainInfo>("/api/position/chain-info", { fileId: fid, mapping: mp }),
    ]);
    setAvailableTimestamps(tsData);
    setChainInfo(ci);

    if (tsData.timestamps.length > 0) {
      setEntryTimestamp(tsData.timestamps[0]);
      setEvalTimestamp(tsData.timestamps[Math.min(5, tsData.timestamps.length - 1)]);
    }

    if (ci.strikes.length > 0 && ci.expiries.length > 0) {
      const midStrike = ci.strikes[Math.floor(ci.strikes.length / 2)];
      const firstExpiry = ci.expiries[0];
      setLegs(prev => prev.map(l => ({ ...l, strike: midStrike, expiry: firstExpiry })));
    }

    return { tsData, ci };
  }, []);

  const loadFileData = useCallback(async () => {
    setDataLoading(true);
    try {
      const files = await fetchFiles();
      setAvailableFiles(files);
      if (files.length === 0) {
        toast({ variant: "destructive", title: "No data files", description: "Upload a file on the Backtest page first, or load sample data." });
        return;
      }
      const chosen = fileId ? files.find(f => f.fileId === fileId) || files[0] : files[0];
      setFileId(chosen.fileId);

      const headerRes = await fetch(`/api/data/${chosen.fileId}/headers`);
      let fileHeaders: string[] = [];
      if (headerRes.ok) {
        const hData = await headerRes.json();
        fileHeaders = hData.headers || [];
      }

      setHeaders(fileHeaders);

      const autoMapping: Record<string, string> = {};
      const knownMaps: Record<string, string[]> = {
        timestamp: ["QUOTE_READTIME", "timestamp", "quote_readtime"],
        expiry: ["EXPIRE_DATE", "expiry", "expire_date"],
        strike: ["STRIKE", "strike"],
        underlyingPrice: ["UNDERLYING_LAST", "underlying_price", "underlying_last"],
        dte: ["DTE", "dte"],
        callBid: ["C_BID", "call_bid", "c_bid"],
        callAsk: ["C_ASK", "call_ask", "c_ask"],
        putBid: ["P_BID", "put_bid", "p_bid"],
        putAsk: ["P_ASK", "put_ask", "p_ask"],
      };
      for (const [field, candidates] of Object.entries(knownMaps)) {
        const found = candidates.find(c =>
          fileHeaders.some(h => h.trim() === c)
        );
        if (found) {
          const actualHeader = fileHeaders.find(h => h.trim() === found);
          if (actualHeader) autoMapping[field] = actualHeader;
        }
      }

      if (Object.keys(autoMapping).length < 5) {
        setShowMapping(true);
        setMapping(autoMapping);
        toast({ variant: "destructive", title: "Could not auto-map columns", description: "Please configure the column mapping manually." });
        return;
      }

      setMapping(autoMapping);

      const { tsData } = await loadChainAndTimestamps(chosen.fileId, autoMapping);
      toast({ title: "Data loaded", description: `${chosen.filename} — ${tsData.totalSnapshots} timestamps` });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Failed to load data", description: err.message });
    } finally {
      setDataLoading(false);
    }
  }, [toast, fetchFiles, loadChainAndTimestamps, fileId]);

  const handleFileSelect = useCallback(async (newFileId: string) => {
    setFileId(newFileId);
    setEntry(null);
    setEvalResult(null);
    setPayoff(null);
  }, []);

  const handleMappingChange = (field: string, value: string) => {
    setMapping(prev => ({ ...prev, [field]: value }));
  };

  const handleApplyMapping = async () => {
    if (!fileId) return;
    const missingFields = MAPPING_FIELDS.filter(f => !mapping[f.key]);
    if (missingFields.length > 0) {
      toast({ variant: "destructive", title: "Incomplete mapping", description: `Missing: ${missingFields.map(f => f.label).join(", ")}` });
      return;
    }
    setDataLoading(true);
    try {
      await loadChainAndTimestamps(fileId, mapping);
      setShowMapping(false);
      toast({ title: "Mapping applied" });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Mapping failed", description: err.message });
    } finally {
      setDataLoading(false);
    }
  };

  const addLeg = () => {
    const strike = chainInfo?.strikes?.[Math.floor((chainInfo.strikes.length) / 2)] ?? 476;
    const expiry = chainInfo?.expiries?.[0] ?? "2022-02-02";
    setLegs(prev => [...prev, createDefaultLeg(strike, expiry)]);
  };
  const removeLeg = (legId: string) => setLegs(prev => prev.filter(l => l.legId !== legId));
  const updateLeg = (legId: string, updates: Partial<LegSpec>) => {
    setLegs(prev => prev.map(l => l.legId === legId ? { ...l, ...updates } : l));
  };

  const handleEvaluate = async () => {
    if (!fileId) return;
    setLoading("eval");
    try {
      const [entryRes, evalRes, payoffRes] = await Promise.all([
        postJson<PositionEntry>("/api/position/entry", { fileId, position: positionSpec, mapping }),
        postJson<EvalResult>("/api/position/eval", { fileId, position: positionSpec, evalTimestamp, mapping }),
        postJson<PositionPayoffResponse>("/api/position/payoff", { fileId, position: positionSpec, evalTimestamp, mapping, rangePct: 0.15, numPoints: 100 }),
      ]);
      setEntry(entryRes);
      setEvalResult(evalRes);
      setPayoff(payoffRes);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Evaluation failed", description: err.message });
    } finally {
      setLoading(null);
    }
  };

  const handleExport = async () => {
    if (!fileId) return;
    try {
      const exportData = await postJson<any>("/api/position/export", { fileId, position: positionSpec, mapping });
      exportData.evalTimestamp = evalTimestamp;
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `position_${symbol}_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Position exported" });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Export failed", description: err.message });
    }
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        const payload = JSON.parse(text);
        const result = await postJson<any>("/api/position/import", payload);
        const pos = result.position as PositionSpec;
        setLegs(pos.legs);
        setSymbol(pos.symbol);
        setEntryTimestamp(pos.entryTimestamp);
        setMultiplier(pos.multiplier);
        setCommission(pos.commission);
        setEntryFillMethod(pos.entryFillMethod);
        setEvalMarkMethod(pos.evalMarkMethod);
        setSlippage(pos.slippage);
        if (payload.evalTimestamp) setEvalTimestamp(payload.evalTimestamp);
        if (result.fileId) setFileId(result.fileId);
        if (result.mapping) setMapping(result.mapping);
        toast({ title: "Position imported (server-validated)" });
      } catch (err: any) {
        toast({ variant: "destructive", title: "Import failed", description: err.message });
      }
    };
    input.click();
  };

  const chartData = useMemo(() => {
    if (!payoff) return [];
    return payoff.expiryCurve.map((pt, i) => ({
      price: pt.underlyingPrice,
      expiry: pt.pnl,
      eval: payoff.evalCurve?.[i]?.pnl ?? null,
    }));
  }, [payoff]);

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      <header className="h-14 px-6 border-b border-border bg-card flex items-center justify-between shrink-0 z-20 shadow-sm">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="btn-back-home">
              <ArrowLeft className="w-4 h-4 mr-1" /> Backtest
            </Button>
          </Link>
          <Separator orientation="vertical" className="h-6" />
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-semibold">Position Builder</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleImport} data-testid="btn-import-position">
            <Upload className="w-4 h-4 mr-1" /> Import
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!fileId} data-testid="btn-export-position">
            <Download className="w-4 h-4 mr-1" /> Export
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-[380px] shrink-0 border-r border-border bg-card/50 flex flex-col h-full">
          <ScrollArea className="flex-1 px-5 py-4">
            <div className="space-y-5 pb-6">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data Source</h3>
                <Button
                  variant={fileId ? "secondary" : "default"}
                  size="sm"
                  className="w-full"
                  onClick={loadFileData}
                  disabled={dataLoading}
                  data-testid="btn-load-data"
                >
                  {dataLoading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                  {fileId ? "Reload Data" : "Load Uploaded File"}
                </Button>

                {availableFiles.length > 1 && (
                  <div className="space-y-1">
                    <Label className="text-xs">Select File</Label>
                    <Select value={fileId || ""} onValueChange={handleFileSelect}>
                      <SelectTrigger className="bg-background text-xs" data-testid="select-file">
                        <SelectValue placeholder="Choose file..." />
                      </SelectTrigger>
                      <SelectContent>
                        {availableFiles.map(f => (
                          <SelectItem key={f.fileId} value={f.fileId}>{f.filename} ({f.rowCount?.toLocaleString()} rows)</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {fileId && availableTimestamps && (
                  <p className="text-xs text-muted-foreground">
                    {availableTimestamps.totalSnapshots} snapshots, {availableTimestamps.dateRange.length} days
                  </p>
                )}

                {fileId && (
                  <Button variant="ghost" size="sm" className="text-xs w-full" onClick={() => setShowMapping(!showMapping)} data-testid="btn-toggle-mapping">
                    {showMapping ? "Hide" : "Show"} Column Mapping
                  </Button>
                )}

                {showMapping && (
                  <div className="space-y-2 p-3 rounded-lg border bg-background">
                    {MAPPING_FIELDS.map(field => (
                      <div key={field.key} className="grid grid-cols-[80px_1fr] gap-2 items-center">
                        <Label className="text-xs">{field.label}</Label>
                        {headers.length > 0 ? (
                          <Select value={mapping[field.key] || ""} onValueChange={v => handleMappingChange(field.key, v)}>
                            <SelectTrigger className="bg-background text-xs h-7" data-testid={`select-map-${field.key}`}>
                              <SelectValue placeholder="—" />
                            </SelectTrigger>
                            <SelectContent>
                              {headers.map(h => (
                                <SelectItem key={h} value={h}>{h}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={mapping[field.key] || ""}
                            onChange={e => handleMappingChange(field.key, e.target.value)}
                            className="text-xs h-7"
                            placeholder="Column name"
                            data-testid={`input-map-${field.key}`}
                          />
                        )}
                      </div>
                    ))}
                    <Button size="sm" className="w-full mt-2" onClick={handleApplyMapping} disabled={dataLoading} data-testid="btn-apply-mapping">
                      {dataLoading ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
                      Apply Mapping
                    </Button>
                  </div>
                )}
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Entry / Evaluation Time</h3>
                <div className="space-y-2">
                  <Label className="text-xs">Entry Timestamp</Label>
                  {availableTimestamps && availableTimestamps.timestamps.length > 0 ? (
                    <Select value={entryTimestamp} onValueChange={setEntryTimestamp}>
                      <SelectTrigger className="bg-background text-xs" data-testid="select-entry-ts">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {availableTimestamps.timestamps.map(ts => (
                          <SelectItem key={ts} value={ts}>{ts}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input value={entryTimestamp} onChange={e => setEntryTimestamp(e.target.value)} className="bg-background text-xs" data-testid="input-entry-ts" />
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Eval Timestamp</Label>
                  {availableTimestamps && availableTimestamps.timestamps.length > 0 ? (
                    <Select value={evalTimestamp} onValueChange={setEvalTimestamp}>
                      <SelectTrigger className="bg-background text-xs" data-testid="select-eval-ts">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {availableTimestamps.timestamps.map(ts => (
                          <SelectItem key={ts} value={ts}>{ts}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input value={evalTimestamp} onChange={e => setEvalTimestamp(e.target.value)} className="bg-background text-xs" data-testid="input-eval-ts" />
                  )}
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pricing</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Entry Fill</Label>
                    <Select value={entryFillMethod} onValueChange={setEntryFillMethod}>
                      <SelectTrigger className="bg-background text-xs" data-testid="select-entry-fill">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Mid">Mid</SelectItem>
                        <SelectItem value="BidAskRealistic">Bid/Ask</SelectItem>
                        <SelectItem value="MidSlippage">Mid+Slip</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Eval Mark</Label>
                    <Select value={evalMarkMethod} onValueChange={setEvalMarkMethod}>
                      <SelectTrigger className="bg-background text-xs" data-testid="select-eval-mark">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Mid">Mid</SelectItem>
                        <SelectItem value="BidAskRealistic">Bid/Ask</SelectItem>
                        <SelectItem value="MidSlippage">Mid+Slip</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Symbol</Label>
                    <Input value={symbol} onChange={e => setSymbol(e.target.value)} className="bg-background text-xs" data-testid="input-symbol" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Multiplier</Label>
                    <Input type="number" value={multiplier} onChange={e => setMultiplier(Number(e.target.value))} className="bg-background text-xs" data-testid="input-multiplier" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Commission/leg</Label>
                    <Input type="number" value={commission} onChange={e => setCommission(Number(e.target.value))} className="bg-background text-xs" step="0.1" data-testid="input-commission" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Slippage</Label>
                    <Input type="number" value={slippage} onChange={e => setSlippage(Number(e.target.value))} className="bg-background text-xs" step="0.01" data-testid="input-slippage" />
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Legs ({legs.length})</h3>
                  <Button variant="outline" size="sm" onClick={addLeg} data-testid="btn-add-leg">
                    <Plus className="w-3 h-3 mr-1" /> Add
                  </Button>
                </div>

                {legs.map((leg, idx) => (
                  <Card key={leg.legId} className="bg-background/50">
                    <CardContent className="p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-muted-foreground" data-testid={`text-legid-${idx}`}>
                          #{idx + 1} {leg.legId}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => removeLeg(leg.legId)} disabled={legs.length <= 1} data-testid={`btn-remove-leg-${idx}`}>
                          <Trash2 className="w-3 h-3 text-destructive" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Select value={leg.direction} onValueChange={v => updateLeg(leg.legId, { direction: v as 'long' | 'short' })}>
                          <SelectTrigger className="text-xs h-8" data-testid={`select-direction-${idx}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="long">Long</SelectItem>
                            <SelectItem value="short">Short</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select value={leg.optionType} onValueChange={v => updateLeg(leg.legId, { optionType: v as 'call' | 'put' })}>
                          <SelectTrigger className="text-xs h-8" data-testid={`select-type-${idx}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="call">Call</SelectItem>
                            <SelectItem value="put">Put</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Strike</Label>
                          {chainInfo && chainInfo.strikes.length > 0 ? (
                            <Select value={String(leg.strike)} onValueChange={v => updateLeg(leg.legId, { strike: Number(v) })}>
                              <SelectTrigger className="text-xs h-8" data-testid={`select-strike-${idx}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="max-h-60">
                                {chainInfo.strikes.map(s => (
                                  <SelectItem key={s} value={String(s)}>{s}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input type="number" value={leg.strike} onChange={e => updateLeg(leg.legId, { strike: Number(e.target.value) })} className="text-xs h-8" data-testid={`input-strike-${idx}`} />
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Qty</Label>
                          <Input type="number" value={leg.quantity} onChange={e => updateLeg(leg.legId, { quantity: Number(e.target.value) })} className="text-xs h-8" min={1} data-testid={`input-qty-${idx}`} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Expiry</Label>
                        {chainInfo && chainInfo.expiries.length > 0 ? (
                          <Select value={leg.expiry} onValueChange={v => updateLeg(leg.legId, { expiry: v })}>
                            <SelectTrigger className="text-xs h-8" data-testid={`select-expiry-${idx}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="max-h-60">
                              {chainInfo.expiries.map(exp => (
                                <SelectItem key={exp} value={exp}>{exp}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input value={leg.expiry} onChange={e => updateLeg(leg.legId, { expiry: e.target.value })} className="text-xs h-8" placeholder="YYYY-MM-DD" data-testid={`input-expiry-${idx}`} />
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </ScrollArea>

          <div className="p-4 border-t border-border bg-card/80 shadow-[0_-4px_20px_-4px_rgba(0,0,0,0.2)]">
            <Button
              className="w-full"
              size="lg"
              onClick={handleEvaluate}
              disabled={!fileId || legs.length === 0 || loading !== null}
              data-testid="btn-evaluate"
            >
              {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Eye className="w-4 h-4 mr-2" />}
              {loading ? "Evaluating..." : "Evaluate Position"}
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6">
          {!entry && !loading ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
              <BarChart3 className="w-12 h-12 opacity-30" />
              <p>Load data and evaluate a position to see results</p>
            </div>
          ) : (
            <div className="space-y-6 max-w-5xl mx-auto">
              {entry && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-primary" />
                      Position Entry
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Entry Time</span>
                        <p className="font-mono font-medium" data-testid="text-entry-time">{entry.entryTimestamp}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Underlying</span>
                        <p className="font-mono font-medium" data-testid="text-entry-underlying">${entry.underlyingPriceAtEntry.toFixed(2)}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Total Entry Cost</span>
                        <p className="font-mono font-medium" data-testid="text-entry-cost">${entry.totalEntryCost.toFixed(2)}</p>
                      </div>
                    </div>

                    <div className="border rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="px-3 py-2 text-left">Leg</th>
                            <th className="px-3 py-2 text-left">Dir</th>
                            <th className="px-3 py-2 text-left">Type</th>
                            <th className="px-3 py-2 text-right">Strike</th>
                            <th className="px-3 py-2 text-right">Bid</th>
                            <th className="px-3 py-2 text-right">Ask</th>
                            <th className="px-3 py-2 text-right">Mid</th>
                            <th className="px-3 py-2 text-right">Fill</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entry.legs.map((leg, i) => (
                            <tr key={leg.legId} className="border-t" data-testid={`row-entry-leg-${i}`}>
                              <td className="px-3 py-2 font-mono">{leg.legId}</td>
                              <td className="px-3 py-2">
                                <span className={leg.direction === "long" ? "text-green-400" : "text-red-400"}>
                                  {leg.direction}
                                </span>
                              </td>
                              <td className="px-3 py-2">{leg.optionType}</td>
                              <td className="px-3 py-2 text-right font-mono">{leg.strike}</td>
                              <td className="px-3 py-2 text-right font-mono">{leg.entryBid?.toFixed(2) ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono">{leg.entryAsk?.toFixed(2) ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono">{leg.entryMid?.toFixed(2) ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono font-medium">{leg.entryFill?.toFixed(2) ?? "\u2014"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {entry.warnings.length > 0 && (
                      <div className="flex items-start gap-2 text-xs text-yellow-500 bg-yellow-500/10 p-2 rounded">
                        <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                        <div>{entry.warnings.join("; ")}</div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {evalResult && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-primary" />
                      Evaluation at {evalResult.evalTimestamp}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-4 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Mark Value</span>
                        <p className="font-mono font-medium" data-testid="text-eval-mark">
                          {evalResult.totalMarkValue !== null ? `$${evalResult.totalMarkValue.toFixed(2)}` : "N/A"}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">P/L</span>
                        <p className={`font-mono font-medium ${(evalResult.totalPnl ?? 0) >= 0 ? "text-green-400" : "text-red-400"}`} data-testid="text-eval-pnl">
                          {evalResult.totalPnl !== null ? `$${evalResult.totalPnl.toFixed(2)}` : "N/A"}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">P/L %</span>
                        <p className={`font-mono font-medium ${(evalResult.totalPnlPct ?? 0) >= 0 ? "text-green-400" : "text-red-400"}`} data-testid="text-eval-pnl-pct">
                          {evalResult.totalPnlPct !== null ? `${evalResult.totalPnlPct.toFixed(2)}%` : "N/A"}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Underlying</span>
                        <p className="font-mono font-medium" data-testid="text-eval-underlying">
                          {evalResult.underlyingPriceAtEval !== null ? `$${evalResult.underlyingPriceAtEval.toFixed(2)}` : "N/A"}
                        </p>
                      </div>
                    </div>

                    <div className="border rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="px-3 py-2 text-left">Leg</th>
                            <th className="px-3 py-2 text-left">Match</th>
                            <th className="px-3 py-2 text-left">Matched At</th>
                            <th className="px-3 py-2 text-right">Delta</th>
                            <th className="px-3 py-2 text-right">Bid</th>
                            <th className="px-3 py-2 text-right">Ask</th>
                            <th className="px-3 py-2 text-right">Mark</th>
                          </tr>
                        </thead>
                        <tbody>
                          {evalResult.legMarks.map((lm, i) => (
                            <tr key={lm.legId} className="border-t" data-testid={`row-eval-leg-${i}`}>
                              <td className="px-3 py-2 font-mono">{lm.legId}</td>
                              <td className="px-3 py-2">
                                <span className={lm.matchType === "exact" ? "text-green-400" : lm.matchType === "nearest" ? "text-yellow-400" : "text-red-400"}>
                                  {lm.matchType}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono">{lm.matchedTimestamp ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono">{lm.timeDeltaSeconds !== null ? `${lm.timeDeltaSeconds}s` : "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono">{lm.bid?.toFixed(2) ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono">{lm.ask?.toFixed(2) ?? "\u2014"}</td>
                              <td className="px-3 py-2 text-right font-mono font-medium">{lm.fillPrice?.toFixed(2) ?? "\u2014"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {evalResult.warnings.length > 0 && (
                      <div className="flex items-start gap-2 text-xs text-yellow-500 bg-yellow-500/10 p-2 rounded">
                        <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                        <div className="space-y-1">
                          {evalResult.warnings.map((w, i) => <p key={i}>{w}</p>)}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {payoff && chartData.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-primary" />
                      Payoff Diagram
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-4 gap-4 text-xs mb-4">
                      <div>
                        <span className="text-muted-foreground">Break-evens</span>
                        <p className="font-mono" data-testid="text-breakevens">{payoff.breakEvens.map(b => `$${b}`).join(", ") || "None"}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Max Loss</span>
                        <p className="font-mono text-red-400" data-testid="text-max-loss">{payoff.maxLoss !== null ? `$${payoff.maxLoss}` : "N/A"}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Max Profit</span>
                        <p className="font-mono text-green-400" data-testid="text-max-profit">{payoff.maxProfit ?? "N/A"}</p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Entry Underlying</span>
                        <p className="font-mono" data-testid="text-payoff-underlying">${payoff.entryUnderlyingPrice.toFixed(2)}</p>
                      </div>
                    </div>

                    <ResponsiveContainer width="100%" height={360}>
                      <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis
                          dataKey="price"
                          tickFormatter={v => `$${Number(v).toFixed(0)}`}
                          fontSize={11}
                          stroke="hsl(var(--muted-foreground))"
                        />
                        <YAxis
                          tickFormatter={v => `$${Number(v).toFixed(0)}`}
                          fontSize={11}
                          stroke="hsl(var(--muted-foreground))"
                        />
                        <Tooltip
                          formatter={(value: number, name: string) => [`$${value.toFixed(2)}`, name === "expiry" ? "Expiry P/L" : "Eval P/L"]}
                          labelFormatter={v => `Underlying: $${Number(v).toFixed(2)}`}
                          contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                        />
                        <Legend />
                        <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" />
                        {payoff.entryUnderlyingPrice && (
                          <ReferenceLine x={payoff.entryUnderlyingPrice} stroke="hsl(var(--primary))" strokeDasharray="5 5" label={{ value: "Entry", fill: "hsl(var(--primary))", fontSize: 11 }} />
                        )}
                        {payoff.evalUnderlyingPrice && (
                          <ReferenceLine x={payoff.evalUnderlyingPrice} stroke="#f59e0b" strokeDasharray="5 5" label={{ value: "Eval", fill: "#f59e0b", fontSize: 11 }} />
                        )}
                        <Line type="monotone" dataKey="expiry" stroke="#ef4444" dot={false} strokeWidth={2} name="Expiry P/L" />
                        {payoff.evalCurve && (
                          <Line type="monotone" dataKey="eval" stroke="#3b82f6" dot={false} strokeWidth={2} name="Eval P/L" strokeDasharray="5 3" />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
