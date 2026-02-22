import pandas as pd
import numpy as np
from backend.api.models import ColumnMapping, ValidationResponse, ValidationIssue, MappedRow

def validate_mapping(df: pd.DataFrame, mapping: ColumnMapping, symbol: str = None) -> ValidationResponse:
    issues = []
    preview_data = []
    
    required = ["timestamp", "expiry", "strike"]
    for req in required:
        col = getattr(mapping, req)
        if col not in df.columns:
            issues.append(ValidationIssue(rowIndex=-1, field=req, severity="error", message=f"Mapped column {col} not found in CSV"))
            return ValidationResponse(totalRows=len(df), validRows=0, warningRows=0, errorRows=len(df), issues=issues, previewData=[], isReady=False)
            
    for i, row in df.head(100).iterrows():
        try:
            mr = MappedRow(
                timestamp=str(row[mapping.timestamp]) if pd.notna(row[mapping.timestamp]) else "",
                expiry=str(row[mapping.expiry]) if pd.notna(row[mapping.expiry]) else "",
                strike=float(row[mapping.strike]) if pd.notna(row[mapping.strike]) else 0.0,
                underlyingPrice=float(row[mapping.underlyingPrice]) if mapping.underlyingPrice and pd.notna(row.get(mapping.underlyingPrice)) else None,
                dte=float(row[mapping.dte]) if mapping.dte and pd.notna(row.get(mapping.dte)) else None,
                callBid=float(row[mapping.callBid]) if mapping.callBid and pd.notna(row.get(mapping.callBid)) else None,
                callAsk=float(row[mapping.callAsk]) if mapping.callAsk and pd.notna(row.get(mapping.callAsk)) else None,
                putBid=float(row[mapping.putBid]) if mapping.putBid and pd.notna(row.get(mapping.putBid)) else None,
                putAsk=float(row[mapping.putAsk]) if mapping.putAsk and pd.notna(row.get(mapping.putAsk)) else None,
                originalRowIndex=i
            )
            preview_data.append(mr)
        except Exception as e:
            issues.append(ValidationIssue(rowIndex=i, field="general", severity="error", message=str(e)))
            
    is_ready = len(issues) == 0
    return ValidationResponse(
        totalRows=len(df),
        validRows=len(df) - len(issues),
        warningRows=0,
        errorRows=len(issues),
        issues=issues,
        previewData=preview_data,
        isReady=is_ready
    )