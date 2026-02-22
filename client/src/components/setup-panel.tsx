import { useState, useRef, useCallback, useEffect } from "react";
import { UploadCloud, Database, Activity, Play, Settings2, AlertTriangle, CheckCircle2, Loader2, Clock, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useUploadData } from "@/hooks/use-backtest";
import { useToast } from "@/hooks/use-toast";
import type { BacktestConfig } from "@shared/routes";

const REQUIRED_FIELDS = [
  { key: "timestamp", label: "Timestamp" },
  { key: "expiry", label: "Expiry Date" },
  { key: "strike", label: "Strike Price" },
  { key: "dte", label: "DTE (Days to Exp)" },
  { key: "underlyingPrice", label: "Underlying Price" },
  { key: "callBid", label: "Call Bid" },
  { key: "callAsk", label: "Call Ask" },
  { key: "putBid", label: "Put Bid" },
  { key: "putAsk", label: "Put Ask" },
];

const OPTIONAL_FIELDS = [
  { key: "callIv", label: "Call IV" },
  { key: "putIv", label: "Put IV" },
  { key: "callDelta", label: "Call Delta" },
  { key: "putDelta", label: "Put Delta" },
];

type UploadStage = "idle" | "reading" | "uploading" | "parsing" | "done" | "error";

interface UploadStatus {
  stage: UploadStage;
  fileName: string;
  fileSize: number;
  message: string;
  elapsed: number;
  rowCount?: number;
  error?: string;
}

const STAGE_LABELS: Record<UploadStage, string> = {
  idle: "",
  reading: "Reading file...",
  uploading: "Uploading to server...",
  parsing: "Server parsing data...",
  done: "Complete",
  error: "Failed",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

interface SetupPanelProps {
  fileId: string | null;
  setFileId: (id: string | null) => void;
  headers: string[];
  setHeaders: (headers: string[]) => void;
  mapping: Record<string, string>;
  setMapping: (mapping: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)) => void;
  config: BacktestConfig;
  setConfig: (config: BacktestConfig | ((prev: BacktestConfig) => BacktestConfig)) => void;
  symbol: string;
  setSymbol: (sym: string) => void;
  isReady: boolean;
  onRunBacktest: () => void;
  isBacktesting: boolean;
}

export function SetupPanel({
  fileId, setFileId, headers, setHeaders, mapping, setMapping, config, setConfig, symbol, setSymbol, isReady, onRunBacktest, isBacktesting
}: SetupPanelProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadData = useUploadData();
  const [isDragging, setIsDragging] = useState(false);
  const [isPersisted, setIsPersisted] = useState(false);
  const [isPersisting, setIsPersisting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>({
    stage: "idle", fileName: "", fileSize: 0, message: "", elapsed: 0
  });
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  const isProcessing = uploadStatus.stage !== "idle" && uploadStatus.stage !== "done" && uploadStatus.stage !== "error";

  const startTimer = useCallback(() => {
    startTimeRef.current = Date.now();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setUploadStatus(prev => ({ ...prev, elapsed }));
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  useEffect(() => { return () => { if (timerRef.current) clearInterval(timerRef.current); }; }, []);

  const processFile = useCallback(async (file: File) => {
    setUploadStatus({ stage: "reading", fileName: file.name, fileSize: file.size, message: "", elapsed: 0 });
    startTimer();

    const reader = new FileReader();

    reader.onerror = () => {
      stopTimer();
      const errMsg = "Could not read file. It may be too large or corrupted.";
      setUploadStatus(prev => ({ ...prev, stage: "error", error: errMsg }));
      toast({ variant: "destructive", title: "File read error", description: errMsg });
    };

    reader.onload = async (event) => {
      const content = event.target?.result as string;
      if (!content || content.length === 0) {
        stopTimer();
        setUploadStatus(prev => ({ ...prev, stage: "error", error: "File appears to be empty." }));
        toast({ variant: "destructive", title: "Empty file", description: "The selected file has no content." });
        return;
      }

      setUploadStatus(prev => ({ ...prev, stage: "uploading", message: formatBytes(content.length) + " payload" }));

      try {
        setUploadStatus(prev => ({ ...prev, stage: "parsing" }));
        const res = await uploadData.mutateAsync({ filename: file.name, content });

        stopTimer();
        setFileId(res.fileId);
        setHeaders(res.headers);

        const newMapping: Record<string, string> = {};
        [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS].forEach(field => {
          const exactMatch = res.headers.find(h => h === field.key || h === field.label);
          const closeMatch = res.headers.find(h => h.toLowerCase().replace(/[^a-z0-9]/g, '') === field.key.toLowerCase());
          if (exactMatch) newMapping[field.key] = exactMatch;
          else if (closeMatch) newMapping[field.key] = closeMatch;
        });

        setMapping(newMapping);
        setIsPersisted(false);
        setUploadStatus(prev => ({
          ...prev, stage: "done", rowCount: res.rowCount,
          message: `${res.rowCount.toLocaleString()} rows, ${res.headers.length} columns`
        }));
        toast({ title: "File uploaded successfully", description: `${res.rowCount.toLocaleString()} rows found across ${res.headers.length} columns.` });
      } catch (err: any) {
        stopTimer();
        let errMsg = err.message || "Upload failed";
        if (errMsg.includes("Failed to fetch") || errMsg.includes("NetworkError")) {
          errMsg = "Network error. Check your connection and try again.";
        } else if (errMsg.includes("timeout") || errMsg.includes("Timeout")) {
          errMsg = "Request timed out. The file may be too large for the server.";
        }
        setUploadStatus(prev => ({ ...prev, stage: "error", error: errMsg }));
        toast({ variant: "destructive", title: "Upload failed", description: errMsg });
      }
    };
    reader.readAsText(file);
  }, [uploadData, setFileId, setHeaders, setMapping, toast, startTimer, stopTimer]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleUploadClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isProcessing) return;
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isProcessing) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isProcessing) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase().split(".").pop();
    if (ext !== "csv" && ext !== "txt") {
      toast({ variant: "destructive", title: "Invalid file type", description: "Please drop a .csv or .txt file." });
      return;
    }
    processFile(file);
  };

  const handleConfigChange = (key: keyof BacktestConfig, value: string | number) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="w-[380px] shrink-0 border-r border-border bg-card/50 flex flex-col h-full">
      <div className="p-6 pb-4 border-b border-border bg-card z-10 shadow-sm">
        <h2 className="text-xl font-display font-semibold text-foreground flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-primary" />
          Strategy Setup
        </h2>
      </div>

      <ScrollArea className="flex-1 px-6 py-4">
        <div className="space-y-8 pb-8">
          
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4 h-4" /> Data Import
            </h3>
            
            <input
              type="file"
              accept=".csv,.txt"
              ref={fileInputRef}
              className="hidden"
              onChange={handleFileUpload}
              data-testid="file-input"
            />
            
            <div
              role="button"
              tabIndex={0}
              data-testid="upload-drop-zone"
              className={`w-full border-dashed border-2 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-all ${
                isProcessing
                  ? "border-primary/50 bg-primary/5 pointer-events-none min-h-[7rem]"
                  : isDragging
                    ? "border-primary bg-primary/10 min-h-[6rem]"
                    : "border-border hover:border-primary hover:bg-primary/5 min-h-[6rem]"
              }`}
              onClick={handleUploadClick}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {isProcessing ? (
                <div className="flex flex-col items-center gap-2 py-3 px-4 w-full">
                  <Loader2 className="w-6 h-6 text-primary animate-spin" />
                  <span className="text-sm font-medium text-primary" data-testid="upload-stage-label">
                    {STAGE_LABELS[uploadStatus.stage]}
                  </span>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      {uploadStatus.fileName}
                    </span>
                    <span>{formatBytes(uploadStatus.fileSize)}</span>
                    <span className="flex items-center gap-1" data-testid="upload-elapsed">
                      <Clock className="w-3 h-3" />
                      {uploadStatus.elapsed}s
                    </span>
                  </div>
                  {uploadStatus.elapsed >= 10 && (
                    <span className="text-xs text-muted-foreground/70 italic mt-1">
                      Large file processing may take time. Still working...
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground py-3">
                  <UploadCloud className="w-8 h-8" />
                  <span className="text-sm">Click or drag CSV/TXT (comma-delimited) to upload</span>
                </div>
              )}
            </div>

            {uploadStatus.stage === "done" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-green-400 bg-green-400/10 p-3 rounded-lg border border-green-400/20" data-testid="upload-done-banner">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="font-medium">{uploadStatus.fileName}</span>
                    <span className="text-green-400/70 ml-1">
                      ({uploadStatus.message}) in {uploadStatus.elapsed}s
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-yellow-500/80 bg-yellow-500/5 px-3 py-2 rounded border border-yellow-500/10" data-testid="upload-volatile-notice">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{isPersisted ? "File saved to disk — survives server restarts." : "Data is in server memory only — lost on restart."}</span>
                  </div>
                  {!isPersisted && fileId && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isPersisting}
                      data-testid="btn-persist-file"
                      onClick={async () => {
                        setIsPersisting(true);
                        try {
                          const res = await fetch(`/api/data/${fileId}/persist`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
                          if (res.ok) {
                            setIsPersisted(true);
                            toast({ title: "File saved to disk", description: "It will survive server restarts." });
                          } else {
                            toast({ variant: "destructive", title: "Save failed" });
                          }
                        } catch {
                          toast({ variant: "destructive", title: "Save failed" });
                        } finally {
                          setIsPersisting(false);
                        }
                      }}
                    >
                      {isPersisting ? <Loader2 className="w-3 h-3 animate-spin" /> : "Save to disk"}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {uploadStatus.stage === "error" && (
              <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg border border-destructive/20" data-testid="upload-error-banner">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium">Upload failed</span>
                  {uploadStatus.error && <p className="text-xs mt-1 opacity-80">{uploadStatus.error}</p>}
                </div>
              </div>
            )}

            {fileId && uploadStatus.stage !== "done" && (
              <div className="flex items-center gap-2 text-sm text-green-400 bg-green-400/10 p-3 rounded-lg border border-green-400/20">
                <CheckCircle2 className="w-4 h-4" /> Data loaded and ready
              </div>
            )}
          </div>

          <Separator className="bg-border/50" />

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Settings2 className="w-4 h-4" /> Column Mapping
            </h3>
            
            <div className="space-y-3">
              <div className="grid gap-2">
                <Label className="text-xs">Underlying Symbol</Label>
                <Input 
                  value={symbol} 
                  onChange={(e) => setSymbol(e.target.value)} 
                  placeholder="e.g. SPY" 
                  className="bg-background"
                  data-testid="input-symbol"
                />
              </div>

              {headers.length > 0 ? (
                REQUIRED_FIELDS.map(field => (
                  <div key={field.key} className="grid gap-2">
                    <Label className="text-xs text-muted-foreground">{field.label} <span className="text-destructive">*</span></Label>
                    <Select 
                      value={mapping[field.key] || ""} 
                      onValueChange={(val) => setMapping(prev => ({ ...prev, [field.key]: val }))}
                    >
                      <SelectTrigger className="bg-background" data-testid={`select-${field.key}`}>
                        <SelectValue placeholder="Select column..." />
                      </SelectTrigger>
                      <SelectContent>
                        {headers.map(h => (
                          <SelectItem key={h} value={h}>{h}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))
              ) : (
                <div className="text-sm text-muted-foreground flex items-start gap-2 p-3 bg-muted/30 rounded-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  Upload a CSV file to map columns.
                </div>
              )}
            </div>
          </div>

          <Separator className="bg-border/50" />

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Activity className="w-4 h-4" /> Long Straddle Rules
            </h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs">Target DTE</Label>
                <Input 
                  type="number" 
                  value={config.targetDte} 
                  onChange={(e) => handleConfigChange("targetDte", Number(e.target.value))} 
                  className="bg-background"
                  data-testid="input-target-dte"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">DTE Tolerance</Label>
                <Input 
                  type="number" 
                  value={config.dteTolerance} 
                  onChange={(e) => handleConfigChange("dteTolerance", Number(e.target.value))} 
                  className="bg-background"
                  data-testid="input-dte-tolerance"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Exit Mode</Label>
                <Select 
                  value={config.exitMode} 
                  onValueChange={(val) => handleConfigChange("exitMode", val)}
                >
                  <SelectTrigger className="bg-background text-xs" data-testid="select-exit-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="HoldDays">Hold Days</SelectItem>
                    <SelectItem value="TakeProfitPct">Take Profit %</SelectItem>
                    <SelectItem value="StopLossPct">Stop Loss %</SelectItem>
                    <SelectItem value="DteThreshold">DTE Threshold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Exit Value</Label>
                <Input 
                  type="number" 
                  value={config.exitValue} 
                  onChange={(e) => handleConfigChange("exitValue", Number(e.target.value))} 
                  className="bg-background"
                  data-testid="input-exit-value"
                />
              </div>
            </div>
          </div>

        </div>
      </ScrollArea>

      <div className="p-6 border-t border-border bg-card/80 backdrop-blur shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.3)] z-10">
        <Button 
          className="w-full shadow-lg shadow-primary/20 hover:shadow-primary/40 hover:-translate-y-0.5 transition-all" 
          size="lg"
          onClick={onRunBacktest}
          disabled={!fileId || !isReady || isBacktesting}
          data-testid="button-run-backtest"
        >
          {isBacktesting ? "Running..." : "Run Backtest"}
          <Play className="w-4 h-4 ml-2 fill-current" />
        </Button>
      </div>
    </div>
  );
}
