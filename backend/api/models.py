from pydantic import BaseModel
from typing import List, Optional

class UploadRequest(BaseModel):
    filename: str
    content: str

class UploadResponse(BaseModel):
    fileId: str
    headers: List[str]
    rowCount: int

class ColumnMapping(BaseModel):
    timestamp: str
    underlyingPrice: Optional[str] = None
    expiry: str
    dte: Optional[str] = None
    strike: str
    callBid: Optional[str] = None
    callAsk: Optional[str] = None
    putBid: Optional[str] = None
    putAsk: Optional[str] = None
    quoteUnixtime: Optional[str] = None
    expiryUnixtime: Optional[str] = None
    callLast: Optional[str] = None
    putLast: Optional[str] = None
    callVolume: Optional[str] = None
    putVolume: Optional[str] = None
    callIv: Optional[str] = None
    putIv: Optional[str] = None
    callDelta: Optional[str] = None
    putDelta: Optional[str] = None
    callGamma: Optional[str] = None
    putGamma: Optional[str] = None
    callVega: Optional[str] = None
    putVega: Optional[str] = None
    callTheta: Optional[str] = None
    putTheta: Optional[str] = None
    callRho: Optional[str] = None
    putRho: Optional[str] = None

class ValidateRequest(BaseModel):
    mapping: ColumnMapping
    symbol: Optional[str] = None

class ValidationIssue(BaseModel):
    rowIndex: int
    field: str
    severity: str
    message: str

class MappedRow(BaseModel):
    timestamp: str
    underlyingPrice: Optional[float] = None
    expiry: str
    dte: Optional[float] = None
    strike: Optional[float] = None
    callBid: Optional[float] = None
    callAsk: Optional[float] = None
    putBid: Optional[float] = None
    putAsk: Optional[float] = None
    quoteUnixtime: Optional[float] = None
    expiryUnixtime: Optional[float] = None
    callLast: Optional[float] = None
    putLast: Optional[float] = None
    callVolume: Optional[float] = None
    putVolume: Optional[float] = None
    callIv: Optional[float] = None
    putIv: Optional[float] = None
    callDelta: Optional[float] = None
    putDelta: Optional[float] = None
    callGamma: Optional[float] = None
    putGamma: Optional[float] = None
    callVega: Optional[float] = None
    putVega: Optional[float] = None
    callTheta: Optional[float] = None
    putTheta: Optional[float] = None
    callRho: Optional[float] = None
    putRho: Optional[float] = None
    originalRowIndex: int

class ValidationResponse(BaseModel):
    totalRows: int
    validRows: int
    warningRows: int
    errorRows: int
    issues: List[ValidationIssue]
    previewData: List[MappedRow]
    isReady: bool

class BacktestConfig(BaseModel):
    targetDte: int = 30
    dteTolerance: int = 2
    entryTime: str = "10:00"
    exitMode: str
    exitValue: float
    fillMethod: str
    slippage: float = 0.0
    commission: float = 0.0
    multiplier: int = 100
    quantity: int = 1
    startDate: Optional[str] = None
    endDate: Optional[str] = None

class BacktestRunRequest(BaseModel):
    mapping: ColumnMapping
    config: BacktestConfig
    symbol: Optional[str] = None

class TradeRecord(BaseModel):
    id: int
    entryTimestamp: str
    exitTimestamp: Optional[str] = None
    underlyingSymbol: str
    expiry: str
    strike: float
    strategy: str
    entryCallPrice: float
    entryPutPrice: float
    exitCallPrice: Optional[float] = None
    exitPutPrice: Optional[float] = None
    entryCost: float
    exitValue: Optional[float] = None
    pnl: Optional[float] = None
    pnlPct: Optional[float] = None
    exitReason: str
    entryUnderlyingPrice: float
    exitUnderlyingPrice: Optional[float] = None
    entryDte: Optional[float] = None
    quantity: int
    multiplier: int

class BacktestSummary(BaseModel):
    netPnl: float
    totalReturnPct: float
    numberOfTrades: int
    winRate: float
    avgWin: float
    avgLoss: float
    maxDrawdown: float
    avgHoldingDays: float

class EquityPoint(BaseModel):
    timestamp: str
    equity: float
    tradeId: Optional[int] = None

class BacktestResponse(BaseModel):
    summary: BacktestSummary
    trades: List[TradeRecord]
    equityCurve: List[EquityPoint]
    warnings: List[str]

class PayoffRequest(BaseModel):
    strike: float
    entryUnderlyingPrice: float
    entryCallPrice: float
    entryPutPrice: float
    entryDte: float
    quantity: int
    multiplier: int
    rangePct: float = 0.2
    estimatedT0Mode: Optional[str] = "simple"

class PayoffPoint(BaseModel):
    underlyingPrice: float
    pnl: float

class PayoffResponse(BaseModel):
    expirationCurve: List[PayoffPoint]
    tZeroCurve: List[PayoffPoint]
    breakEvens: List[float]
    maxLoss: float
    maxProfit: str