import { z } from "zod";

export const mappedRowSchema = z.object({
  timestamp: z.string(),
  underlyingPrice: z.number().nullable(),
  expiry: z.string(),
  dte: z.number().nullable(),
  strike: z.number().nullable(),
  callBid: z.number().nullable(),
  callAsk: z.number().nullable(),
  putBid: z.number().nullable(),
  putAsk: z.number().nullable(),
  // Optionals
  quoteUnixtime: z.number().nullable().optional(),
  expiryUnixtime: z.number().nullable().optional(),
  callLast: z.number().nullable().optional(),
  putLast: z.number().nullable().optional(),
  callVolume: z.number().nullable().optional(),
  putVolume: z.number().nullable().optional(),
  callIv: z.number().nullable().optional(),
  putIv: z.number().nullable().optional(),
  callDelta: z.number().nullable().optional(),
  putDelta: z.number().nullable().optional(),
  callGamma: z.number().nullable().optional(),
  putGamma: z.number().nullable().optional(),
  callVega: z.number().nullable().optional(),
  putVega: z.number().nullable().optional(),
  callTheta: z.number().nullable().optional(),
  putTheta: z.number().nullable().optional(),
  callRho: z.number().nullable().optional(),
  putRho: z.number().nullable().optional(),
  originalRowIndex: z.number(),
});

export const backtestConfigSchema = z.object({
  targetDte: z.number().default(30),
  dteTolerance: z.number().default(2),
  entryTime: z.string().default("10:00"),
  exitMode: z.enum(["HoldDays", "TakeProfitPct", "StopLossPct", "DteThreshold"]),
  exitValue: z.number(),
  fillMethod: z.enum(["Mid", "BidAsk", "MidWithSlippage"]),
  slippage: z.number().default(0),
  commission: z.number().default(0),
  multiplier: z.number().default(100),
  quantity: z.number().default(1),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const validationIssueSchema = z.object({
  rowIndex: z.number(),
  field: z.string(),
  severity: z.enum(["warning", "error"]),
  message: z.string()
});

export const validationResponseSchema = z.object({
  totalRows: z.number(),
  validRows: z.number(),
  warningRows: z.number(),
  errorRows: z.number(),
  issues: z.array(validationIssueSchema),
  previewData: z.array(mappedRowSchema),
  isReady: z.boolean()
});

export const tradeSchema = z.object({
  id: z.number(),
  entryTimestamp: z.string(),
  exitTimestamp: z.string().nullable(),
  underlyingSymbol: z.string(),
  expiry: z.string(),
  strike: z.number(),
  strategy: z.string(),
  entryCallPrice: z.number(),
  entryPutPrice: z.number(),
  exitCallPrice: z.number().nullable(),
  exitPutPrice: z.number().nullable(),
  entryCost: z.number(),
  exitValue: z.number().nullable(),
  pnl: z.number().nullable(),
  pnlPct: z.number().nullable(),
  exitReason: z.string(),
  entryUnderlyingPrice: z.number(),
  exitUnderlyingPrice: z.number().nullable()
});

export const backtestSummarySchema = z.object({
  netPnl: z.number(),
  totalReturnPct: z.number(),
  numberOfTrades: z.number(),
  winRate: z.number(),
  avgWin: z.number(),
  avgLoss: z.number(),
  maxDrawdown: z.number(),
  avgHoldingDays: z.number()
});

export const backtestResponseSchema = z.object({
  summary: backtestSummarySchema,
  trades: z.array(tradeSchema),
  equityCurve: z.array(z.object({
    timestamp: z.string(),
    equity: z.number(),
    tradeId: z.number().optional()
  }))
});
