import { z } from "zod";
import { mappedRowSchema, backtestConfigSchema, validationResponseSchema, backtestResponseSchema } from "./schema";

export const errorSchemas = {
  validation: z.object({ message: z.string(), field: z.string().optional() }),
  internal: z.object({ message: z.string() }),
  notFound: z.object({ message: z.string() })
};

export const api = {
  data: {
    upload: {
      method: "POST" as const,
      path: "/api/data/upload" as const,
      input: z.object({ filename: z.string(), content: z.string() }),
      responses: {
        200: z.object({ fileId: z.string(), headers: z.array(z.string()), rowCount: z.number() }),
        400: errorSchemas.validation
      }
    },
    loadSample: {
      method: "POST" as const,
      path: "/api/data/load-sample" as const,
      responses: {
        200: z.object({ fileId: z.string(), headers: z.array(z.string()), rowCount: z.number() })
      }
    },
    validate: {
      method: "POST" as const,
      path: "/api/data/:fileId/validate" as const,
      input: z.object({
        mapping: z.record(z.string())
      }),
      responses: {
        200: validationResponseSchema,
        404: errorSchemas.notFound
      }
    }
  },
  backtest: {
    run: {
      method: "POST" as const,
      path: "/api/backtest/:fileId/run" as const,
      input: z.object({
        mapping: z.record(z.string()),
        config: backtestConfigSchema,
        symbol: z.string()
      }),
      responses: {
        200: backtestResponseSchema,
        404: errorSchemas.notFound
      }
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}

export type BacktestConfig = z.infer<typeof backtestConfigSchema>;
export type MappedRow = z.infer<typeof mappedRowSchema>;
export type ValidationResponse = z.infer<typeof validationResponseSchema>;
export type ValidationIssue = z.infer<typeof validationIssueSchema>;
export type BacktestResponse = z.infer<typeof backtestResponseSchema>;
export type Trade = z.infer<typeof tradeSchema>;
export type BacktestSummary = z.infer<typeof backtestSummarySchema>;
