import { useState, useRef, useCallback } from "react";
import { UploadCloud, Database, Activity, Play, Settings2, AlertTriangle, CheckCircle2 } from "lucide-react";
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
  const [debugStatus, setDebugStatus] = useState("React mounted");

  const processFile = useCallback(async (file: File) => {
    setDebugStatus("processFile called: " + file.name);
    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      setDebugStatus("FileReader done, sending to API...");
      try {
        const res = await uploadData.mutateAsync({ filename: file.name, content });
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
        setDebugStatus("Upload OK: " + res.rowCount + " rows");
        toast({ title: "File uploaded successfully", description: `Found ${res.rowCount} rows.` });
      } catch (err: any) {
        setDebugStatus("Upload ERROR: " + err.message);
        toast({ variant: "destructive", title: "Upload failed", description: err.message });
      }
    };
    reader.readAsText(file);
  }, [uploadData, setFileId, setHeaders, setMapping, toast]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDebugStatus("onChange fired");
    const file = e.target.files?.[0];
    if (!file) { setDebugStatus("onChange: no file selected"); return; }
    setDebugStatus("onChange: got file " + file.name);
    processFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleUploadClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDebugStatus("Upload button clicked");
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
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
    setDebugStatus("Drop handler fired");
    const file = e.dataTransfer.files?.[0];
    if (!file) { setDebugStatus("Drop: no file in dataTransfer"); return; }
    const ext = file.name.toLowerCase().split(".").pop();
    if (ext !== "csv" && ext !== "txt") {
      toast({ variant: "destructive", title: "Invalid file type", description: "Please drop a .csv or .txt file." });
      return;
    }
    setDebugStatus("Drop: processing " + file.name);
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
          
          {/* Section 1: Data Import */}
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
            />
            
            <div
              role="button"
              tabIndex={0}
              data-testid="upload-drop-zone"
              className={`w-full h-24 border-dashed border-2 rounded-md flex items-center justify-center cursor-pointer transition-all ${isDragging ? "border-primary bg-primary/10" : "border-border hover:border-primary hover:bg-primary/5"} ${uploadData.isPending ? "opacity-50 pointer-events-none" : ""}`}
              onClick={handleUploadClick}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="flex flex-col items-center gap-2 text-muted-foreground">
                <UploadCloud className="w-8 h-8" />
                <span className="text-sm">{uploadData.isPending ? "Uploading..." : "Click or drag CSV/TXT (comma-delimited) to upload"}</span>
              </div>
            </div>
            
            <div data-testid="debug-react-status" className="text-xs font-mono p-2 bg-yellow-100 text-yellow-900 rounded border border-yellow-300">
              DEBUG: {debugStatus}
            </div>
            
            {fileId && (
              <div className="flex items-center gap-2 text-sm text-success bg-success/10 p-3 rounded-lg border border-success/20">
                <CheckCircle2 className="w-4 h-4" /> Data loaded and ready
              </div>
            )}
          </div>

          <Separator className="bg-border/50" />

          {/* Section 2: Mapping */}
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
                      <SelectTrigger className="bg-background">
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

          {/* Section 3: Strategy Setup (Long Straddle) */}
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
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">DTE Tolerance</Label>
                <Input 
                  type="number" 
                  value={config.dteTolerance} 
                  onChange={(e) => handleConfigChange("dteTolerance", Number(e.target.value))} 
                  className="bg-background"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Exit Mode</Label>
                <Select 
                  value={config.exitMode} 
                  onValueChange={(val) => handleConfigChange("exitMode", val)}
                >
                  <SelectTrigger className="bg-background text-xs">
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
        >
          {isBacktesting ? "Running..." : "Run Backtest"}
          <Play className="w-4 h-4 ml-2 fill-current" />
        </Button>
      </div>
    </div>
  );
}
