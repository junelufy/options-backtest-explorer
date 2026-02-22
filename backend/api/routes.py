from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
import uuid
import os
from backend.api.models import (
    UploadRequest, UploadResponse, ValidateRequest, ValidationResponse,
    BacktestRunRequest, BacktestResponse, PayoffRequest, PayoffResponse
)
from backend.core.storage import storage
from backend.core.data_loader import load_csv_headers, load_csv_full
from backend.core.validator import validate_mapping
from backend.engine.strategy_long_straddle import run_backtest
from backend.engine.payoff import calculate_payoff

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
