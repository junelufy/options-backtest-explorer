import { useMutation, useQuery } from "@tanstack/react-query";
import { api, buildUrl, type BacktestConfig, type ValidationResponse, type BacktestResponse } from "@shared/routes";

interface UploadResponse {
  fileId: string;
  headers: string[];
  rowCount: number;
}

export function useUploadData() {
  return useMutation({
    mutationFn: async (data: { filename: string; content: string }): Promise<UploadResponse> => {
      const res = await fetch(api.data.upload.path, {
        method: api.data.upload.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.message || error.detail || "Failed to upload data");
      }
      const json = await res.json();
      if (!json || !json.fileId || !Array.isArray(json.headers)) {
        throw new Error("Unexpected response format from upload endpoint");
      }
      return json as UploadResponse;
    },
  });
}

export function useLoadSampleData() {
  return useMutation({
    mutationFn: async (): Promise<UploadResponse> => {
      const res = await fetch(api.data.loadSample.path, {
        method: api.data.loadSample.method,
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.message || error.detail || "Failed to load sample data");
      }
      const json = await res.json();
      if (!json || !json.fileId || !Array.isArray(json.headers)) {
        throw new Error("Unexpected response format from sample data endpoint");
      }
      return json as UploadResponse;
    },
  });
}

export function useValidateData(fileId: string | null, mapping: Record<string, string>) {
  return useQuery<ValidationResponse>({
    queryKey: [api.data.validate.path, fileId, mapping],
    queryFn: async (): Promise<ValidationResponse> => {
      if (!fileId) throw new Error("No file ID");
      const url = buildUrl(api.data.validate.path, { fileId });

      const res = await fetch(url, {
        method: api.data.validate.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapping }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.message || error.detail || "Validation failed");
      }
      return await res.json() as ValidationResponse;
    },
    enabled: !!fileId && Object.keys(mapping).length > 0,
    staleTime: 1000 * 60 * 5,
  });
}

export function useRunBacktest() {
  return useMutation({
    mutationFn: async (params: { fileId: string; mapping: Record<string, string>; config: BacktestConfig; symbol: string }): Promise<BacktestResponse> => {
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
        const error = await res.json().catch(() => ({}));
        throw new Error(error.message || error.detail || "Backtest failed");
      }
      return await res.json() as BacktestResponse;
    },
  });
}
