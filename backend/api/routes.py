from fastapi import APIRouter, HTTPException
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
        storage.save_file(file_id, req.content)
        row_count = len(req.content.split('\n')) - 1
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
        storage.save_file(file_id, content)
        row_count = len(content.split('\n')) - 1
        return UploadResponse(fileId=file_id, headers=headers, rowCount=row_count)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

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