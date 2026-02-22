import { useMutation, useQuery } from "@tanstack/react-query";
import { api, buildUrl, type BacktestConfig, type ValidationResponse, type BacktestResponse } from "@shared/routes";

// 1. Upload Data
export function useUploadData() {
  return useMutation({
    mutationFn: async (data: { filename: string; content: string }) => {
      const validated = api.data.upload.input.parse(data);
      const res = await fetch(api.data.upload.path, {
        method: api.data.upload.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to upload data");
      }
      return api.data.upload.responses[200].parse(await res.json());
    },
  });
}

// 2. Load Sample Data
export function useLoadSampleData() {
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(api.data.loadSample.path, {
        method: api.data.loadSample.method,
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to load sample data");
      }
      return api.data.loadSample.responses[200].parse(await res.json());
    },
  });
}

// 3. Validate Data (Runs as a query when mapping/fileId changes)
export function useValidateData(fileId: string | null, mapping: Record<string, string>) {
  return useQuery({
    queryKey: [api.data.validate.path, fileId, mapping],
    queryFn: async () => {
      if (!fileId) throw new Error("No file ID");
      const url = buildUrl(api.data.validate.path, { fileId });
      
      const res = await fetch(url, {
        method: api.data.validate.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapping }),
      });
      
      if (!res.ok) {
        throw new Error("Validation failed");
      }
      return api.data.validate.responses[200].parse(await res.json());
    },
    enabled: !!fileId && Object.keys(mapping).length > 0,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

// 4. Run Backtest
export function useRunBacktest() {
  return useMutation({
    mutationFn: async (params: { fileId: string; mapping: Record<string, string>; config: BacktestConfig; symbol: string }) => {
      const url = buildUrl(api.backtest.run.path, { fileId: params.fileId });
      
      const res = await fetch(url, {
        method: api.backtest.run.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mapping: params.mapping,
          config: params.config,
          symbol: params.symbol,
        }),
      });
      
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Backtest failed");
      }
      return api.backtest.run.responses[200].parse(await res.json());
    },
  });
}
