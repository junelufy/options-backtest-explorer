from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
import uuid
import os
import json
from backend.api.models import (
    UploadRequest, UploadResponse, ValidateRequest, ValidationResponse,
    BacktestRunRequest, BacktestResponse, PayoffRequest, PayoffResponse
)
from backend.core.storage import storage
from backend.core.data_loader import load_csv_headers, load_csv_full
from backend.core.validator import validate_mapping
from backend.engine.strategy_long_straddle import run_backtest
from backend.engine.payoff import calculate_payoff
from backend.engine.position_models import (
    PositionBuildRequest, PositionEvalRequest, PositionPayoffRequest,
    AvailableTimestampsRequest, AvailableTimestampsResponse,
    PositionSpec, PositionPayoffResponse
)
from backend.engine.quotes import build_option_records, get_available_timestamps, get_available_dates
from backend.engine.position import (
    build_position_entry, mark_to_market, compute_expiry_payoff, compute_eval_curve
)

router = APIRouter()

@router.post("/api/data/upload", response_model=UploadResponse)
async def upload_data(req: UploadRequest):
    try:
        headers = load_csv_headers(req.content)
        file_id = str(uuid.uuid4())
        row_count = len(req.content.strip().split('\n')) - 1
        storage.save_file(file_id, req.content, filename=req.filename, row_count=row_count)
        return UploadResponse(fileId=file_id, headers=headers, rowCount=row_count)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/api/data/load-sample", response_model=UploadResponse)
async def load_sample():
    sample_path = os.path.join(os.getcwd(), 'attached_assets', 'spy_30x_202201_sample_1771749532620.txt')
    try:
        with open(sample_path, 'r') as f:
            content = f.read()
        headers = load_csv_headers(content)
        file_id = str(uuid.uuid4())
        row_count = len(content.strip().split('\n')) - 1
        storage.save_file(file_id, content, filename="spy_30x_202201_sample.txt", row_count=row_count)
        return UploadResponse(fileId=file_id, headers=headers, rowCount=row_count)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/api/data/files")
async def list_files():
    return JSONResponse(content={"files": storage.list_files()})

@router.get("/api/data/{file_id}/headers")
async def get_headers(file_id: str):
    content = storage.get_file(file_id)
    if not content:
        raise HTTPException(status_code=404, detail="File not found")
    headers = load_csv_headers(content)
    return JSONResponse(content={"headers": headers})

@router.post("/api/data/{file_id}/persist")
async def persist_file(file_id: str):
    ok = storage.persist_file(file_id)
    if not ok:
        raise HTTPException(status_code=404, detail="File not found in memory")
    return JSONResponse(content={"status": "persisted", "fileId": file_id})

@router.post("/api/data/{file_id}/validate", response_model=ValidationResponse)
async def validate_data(file_id: str, req: ValidateRequest):
    content = storage.get_file(file_id)
    if not content:
        raise HTTPException(status_code=404, detail="File not found")
    df = load_csv_full(content)
    return validate_mapping(df, req.mapping, req.symbol)

@router.post("/api/backtest/{file_id}/run", response_model=BacktestResponse)
async def run_backtest_route(file_id: str, req: BacktestRunRequest):
    content = storage.get_file(file_id)
    if not content:
        raise HTTPException(status_code=404, detail="File not found")
    df = load_csv_full(content)
    return run_backtest(df, req.mapping, req.config, req.symbol)

@router.post("/api/payoff", response_model=PayoffResponse)
async def get_payoff(req: PayoffRequest):
    return calculate_payoff(req)


_records_cache: dict = {}

def _load_records(file_id: str, mapping: dict):
    cache_key = file_id + ":" + json.dumps(mapping, sort_keys=True)
    if cache_key in _records_cache:
        return _records_cache[cache_key]
    content = storage.get_file(file_id)
    if not content:
        raise HTTPException(status_code=404, detail="File not found")
    df = load_csv_full(content)
    rdf = build_option_records(df, mapping)
    if rdf.empty:
        raise HTTPException(status_code=400, detail="No valid option records found after parsing")
    _records_cache[cache_key] = rdf
    return rdf


@router.post("/api/position/timestamps")
async def get_timestamps(req: AvailableTimestampsRequest):
    rdf = _load_records(req.fileId, req.mapping)
    timestamps = get_available_timestamps(rdf)
    dates = get_available_dates(rdf)
    return AvailableTimestampsResponse(
        timestamps=timestamps, dateRange=dates, totalSnapshots=len(timestamps)
    )


@router.post("/api/position/chain-info")
async def chain_info(req: AvailableTimestampsRequest):
    rdf = _load_records(req.fileId, req.mapping)
    expiries = sorted(rdf["expiry"].dropna().unique().tolist())
    strikes = sorted(rdf["strike"].dropna().unique().tolist())
    return {"expiries": expiries, "strikes": [float(s) for s in strikes]}


@router.post("/api/position/entry")
async def position_entry(req: PositionBuildRequest):
    rdf = _load_records(req.fileId, req.mapping)
    entry = build_position_entry(rdf, req.position)
    return entry


@router.post("/api/position/eval")
async def position_eval(req: PositionEvalRequest):
    rdf = _load_records(req.fileId, req.mapping)
    entry = build_position_entry(rdf, req.position)
    result = mark_to_market(rdf, req.position, entry, req.evalTimestamp)
    return result


@router.post("/api/position/payoff")
async def position_payoff(req: PositionPayoffRequest):
    rdf = _load_records(req.fileId, req.mapping)
    entry = build_position_entry(rdf, req.position)

    underlying_center = entry.underlyingPriceAtEntry
    if underlying_center <= 0:
        raise HTTPException(status_code=400, detail="Could not determine underlying price at entry")

    expiry_curve, break_evens, max_loss, max_profit = compute_expiry_payoff(
        req.position, entry, underlying_center, req.rangePct, req.numPoints
    )

    eval_curve = None
    eval_underlying = None
    if req.evalTimestamp:
        eval_curve = compute_eval_curve(
            rdf, req.position, entry, req.evalTimestamp,
            underlying_center, req.rangePct, req.numPoints
        )
        from backend.engine.quotes import get_underlying_at
        eval_underlying = get_underlying_at(rdf, req.evalTimestamp)

    return PositionPayoffResponse(
        expiryCurve=expiry_curve,
        evalCurve=eval_curve,
        breakEvens=break_evens,
        maxLoss=max_loss,
        maxProfit=max_profit,
        entryUnderlyingPrice=underlying_center,
        evalUnderlyingPrice=eval_underlying,
    )


@router.post("/api/position/export")
async def position_export(req: PositionBuildRequest):
    rdf = _load_records(req.fileId, req.mapping)
    entry = build_position_entry(rdf, req.position)
    return JSONResponse(content={
        "position": req.position.model_dump(),
        "entry": entry.model_dump(),
        "fileId": req.fileId,
        "mapping": req.mapping,
    })


@router.post("/api/position/import")
async def position_import(payload: dict):
    try:
        position = PositionSpec(**payload.get("position", {}))
        return JSONResponse(content={
            "position": position.model_dump(),
            "fileId": payload.get("fileId"),
            "mapping": payload.get("mapping"),
        })
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid position JSON: {str(e)}")
