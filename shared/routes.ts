export interface ValidationIssue {
  rowIndex: number;
  field: string;
  severity: string;
  message: string;
}

export interface MappedRow {
  timestamp: string;
  underlyingPrice: number | null;
  expiry: string;
  dte: number | null;
  strike: number | null;
  callBid: number | null;
  callAsk: number | null;
  putBid: number | null;
  putAsk: number | null;
  quoteUnixtime?: number | null;
  expiryUnixtime?: number | null;
  callLast?: number | null;
  putLast?: number | null;
  callVolume?: number | null;
  putVolume?: number | null;
  callIv?: number | null;
  putIv?: number | null;
  callDelta?: number | null;
  putDelta?: number | null;
  callGamma?: number | null;
  putGamma?: number | null;
  callVega?: number | null;
  putVega?: number | null;
  callTheta?: number | null;
  putTheta?: number | null;
  callRho?: number | null;
  putRho?: number | null;
  originalRowIndex: number;
}

export interface ValidationResponse {
  totalRows: number;
  validRows: number;
  warningRows: number;
  errorRows: number;
  issues: ValidationIssue[];
  previewData: MappedRow[];
  isReady: boolean;
}

export interface BacktestConfig {
  targetDte: number;
  dteTolerance: number;
  entryTime: string;
  exitMode: string;
  exitValue: number;
  fillMethod: string;
  slippage: number;
  commission: number;
  multiplier: number;
  quantity: number;
  startDate?: string;
  endDate?: string;
}

export interface Trade {
  id: number;
  entryTimestamp: string;
  exitTimestamp: string | null;
  underlyingSymbol: string;
  expiry: string;
  strike: number;
  strategy: string;
  entryCallPrice: number;
  entryPutPrice: number;
  exitCallPrice: number | null;
  exitPutPrice: number | null;
  entryCost: number;
  exitValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
  exitReason: string;
  entryUnderlyingPrice: number;
  exitUnderlyingPrice: number | null;
  entryDte: number | null;
  quantity: number;
  multiplier: number;
}

export interface BacktestSummary {
  netPnl: number;
  totalReturnPct: number;
  numberOfTrades: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  maxDrawdown: number;
  avgHoldingDays: number;
}

export interface EquityPoint {
  timestamp: string;
  equity: number;
  tradeId?: number;
}

export interface BacktestResponse {
  summary: BacktestSummary;
  trades: Trade[];
  equityCurve: EquityPoint[];
  warnings: string[];
}

export interface PayoffPoint {
  underlyingPrice: number;
  pnl: number;
}

export interface PayoffResponse {
  expirationCurve: PayoffPoint[];
  tZeroCurve: PayoffPoint[];
  breakEvens: number[];
  maxLoss: number;
  maxProfit: string;
}

export const api = {
  data: {
    upload: {
      method: 'POST' as const,
      path: '/api/data/upload' as const,
    },
    loadSample: {
      method: 'POST' as const,
      path: '/api/data/load-sample' as const,
    },
    validate: {
      method: 'POST' as const,
      path: '/api/data/:fileId/validate' as const,
    },
  },
  backtest: {
    run: {
      method: 'POST' as const,
      path: '/api/backtest/:fileId/run' as const,
    },
  },
  payoff: {
    calculate: {
      method: 'POST' as const,
      path: '/api/payoff' as const,
    },
  },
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
