from pydantic import BaseModel, Field
from typing import List, Optional
import uuid


class LegSpec(BaseModel):
    legId: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    direction: str  # "long" or "short"
    optionType: str  # "call" or "put"
    strike: float
    expiry: str  # "YYYY-MM-DD"
    quantity: int = 1
    multiplierOverride: Optional[int] = None

    @property
    def direction_sign(self) -> int:
        return 1 if self.direction == "long" else -1

    @property
    def close_side(self) -> str:
        return "sell" if self.direction == "long" else "buy"

    @property
    def open_side(self) -> str:
        return "buy" if self.direction == "long" else "sell"


class LegEntry(BaseModel):
    legId: str
    direction: str
    optionType: str
    strike: float
    expiry: str
    quantity: int
    multiplier: int
    entryBid: Optional[float] = None
    entryAsk: Optional[float] = None
    entryMid: Optional[float] = None
    entryFill: Optional[float] = None
    fillMethod: str = "Mid"


class PositionSpec(BaseModel):
    legs: List[LegSpec]
    entryTimestamp: str
    symbol: str = "SPY"
    multiplier: int = 100
    commission: float = 0.0
    entryFillMethod: str = "Mid"
    evalMarkMethod: str = "Mid"
    slippage: float = 0.0


class QuoteMatchDetail(BaseModel):
    legId: str
    optionType: str
    strike: float
    expiry: str
    requestedTimestamp: str
    matchedTimestamp: Optional[str] = None
    timeDeltaSeconds: Optional[float] = None
    matchType: str = "none"  # "exact", "nearest", "none"
    bid: Optional[float] = None
    ask: Optional[float] = None
    mid: Optional[float] = None
    fillPrice: Optional[float] = None
    warnings: List[str] = Field(default_factory=list)


class PositionEntry(BaseModel):
    legs: List[LegEntry]
    totalEntryCost: float
    underlyingPriceAtEntry: float
    entryTimestamp: str
    symbol: str
    warnings: List[str] = Field(default_factory=list)


class EvalResult(BaseModel):
    legMarks: List[QuoteMatchDetail]
    totalMarkValue: Optional[float] = None
    totalPnl: Optional[float] = None
    totalPnlPct: Optional[float] = None
    evalTimestamp: str
    underlyingPriceAtEval: Optional[float] = None
    isComplete: bool = True
    warnings: List[str] = Field(default_factory=list)


class PayoffPoint(BaseModel):
    underlyingPrice: float
    pnl: float


class PositionPayoffResponse(BaseModel):
    expiryCurve: List[PayoffPoint]
    evalCurve: Optional[List[PayoffPoint]] = None
    breakEvens: List[float] = Field(default_factory=list)
    maxLoss: Optional[float] = None
    maxProfit: Optional[str] = None
    entryUnderlyingPrice: float
    evalUnderlyingPrice: Optional[float] = None


class PositionBuildRequest(BaseModel):
    fileId: str
    position: PositionSpec
    mapping: dict


class PositionEvalRequest(BaseModel):
    fileId: str
    position: PositionSpec
    evalTimestamp: str
    mapping: dict


class PositionPayoffRequest(BaseModel):
    fileId: str
    position: PositionSpec
    evalTimestamp: Optional[str] = None
    mapping: dict
    rangePct: float = 0.2
    numPoints: int = 150


class AvailableTimestampsRequest(BaseModel):
    fileId: str
    mapping: dict


class AvailableTimestampsResponse(BaseModel):
    timestamps: List[str]
    dateRange: List[str]
    totalSnapshots: int
