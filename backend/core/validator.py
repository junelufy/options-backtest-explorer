import pandas as pd
import numpy as np
from backend.api.models import ColumnMapping, ValidationResponse, ValidationIssue, MappedRow
from typing import List, Tuple, Optional


def _safe_float(val, default=None) -> Optional[float]:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def _safe_str(val, default="") -> str:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return default
    return str(val).strip()


def _get_col(row, col_name: Optional[str], df_columns):
    if not col_name or col_name not in df_columns:
        return None
    val = row.get(col_name)
    if val is None:
        return None
    if isinstance(val, float) and np.isnan(val):
        return None
    return val


def validate_mapping(df: pd.DataFrame, mapping: ColumnMapping, symbol: str = None) -> ValidationResponse:
    issues: List[ValidationIssue] = []
    preview_data: List[MappedRow] = []
    total_rows = len(df)
    valid_count = 0
    warning_count = 0
    error_count = 0

    df = df.copy()
    df.columns = [c.strip() for c in df.columns]
    col_set = set(df.columns.tolist())

    critical_fields = {
        "timestamp": mapping.timestamp,
        "expiry": mapping.expiry,
        "strike": mapping.strike,
    }
    for field_name, col_name in critical_fields.items():
        if not col_name or col_name.strip() not in col_set:
            issues.append(ValidationIssue(
                rowIndex=-1, field=field_name, severity="error",
                message=f"Required column '{col_name}' not found in data. Available: {', '.join(sorted(col_set)[:10])}"
            ))

    if any(i.severity == "error" and i.rowIndex == -1 for i in issues):
        return ValidationResponse(
            totalRows=total_rows, validRows=0, warningRows=0,
            errorRows=total_rows, issues=issues, previewData=[], isReady=False
        )

    pricing_fields = {
        "callBid": mapping.callBid,
        "callAsk": mapping.callAsk,
        "putBid": mapping.putBid,
        "putAsk": mapping.putAsk,
    }
    for field_name, col_name in pricing_fields.items():
        if col_name and col_name.strip() not in col_set:
            issues.append(ValidationIssue(
                rowIndex=-1, field=field_name, severity="warning",
                message=f"Mapped column '{col_name}' not found. Pricing data will be incomplete."
            ))

    preview_limit = min(200, total_rows)

    for idx in range(total_rows):
        row = df.iloc[idx]
        row_issues: List[ValidationIssue] = []
        row_has_error = False
        row_has_warning = False

        ts_val = _safe_str(_get_col(row, mapping.timestamp, col_set))
        expiry_val = _safe_str(_get_col(row, mapping.expiry, col_set))
        strike_val = _safe_float(_get_col(row, mapping.strike, col_set))

        if not ts_val:
            row_issues.append(ValidationIssue(rowIndex=idx, field="timestamp", severity="error", message="Missing timestamp"))
            row_has_error = True
        if not expiry_val:
            row_issues.append(ValidationIssue(rowIndex=idx, field="expiry", severity="error", message="Missing expiry date"))
            row_has_error = True
        if strike_val is None or strike_val <= 0:
            row_issues.append(ValidationIssue(rowIndex=idx, field="strike", severity="error", message="Invalid or missing strike price"))
            row_has_error = True

        underlying_val = _safe_float(_get_col(row, mapping.underlyingPrice, col_set))
        dte_val = _safe_float(_get_col(row, mapping.dte, col_set))
        c_bid = _safe_float(_get_col(row, mapping.callBid, col_set))
        c_ask = _safe_float(_get_col(row, mapping.callAsk, col_set))
        p_bid = _safe_float(_get_col(row, mapping.putBid, col_set))
        p_ask = _safe_float(_get_col(row, mapping.putAsk, col_set))

        if c_bid is not None and c_ask is not None and c_bid > c_ask:
            row_issues.append(ValidationIssue(rowIndex=idx, field="callBid", severity="warning", message=f"Call bid ({c_bid}) > ask ({c_ask})"))
            row_has_warning = True
        if p_bid is not None and p_ask is not None and p_bid > p_ask:
            row_issues.append(ValidationIssue(rowIndex=idx, field="putBid", severity="warning", message=f"Put bid ({p_bid}) > ask ({p_ask})"))
            row_has_warning = True

        if (c_bid is None or c_ask is None) and not row_has_error:
            row_issues.append(ValidationIssue(rowIndex=idx, field="callBid", severity="warning", message="Missing call bid/ask data"))
            row_has_warning = True
        if (p_bid is None or p_ask is None) and not row_has_error:
            row_issues.append(ValidationIssue(rowIndex=idx, field="putBid", severity="warning", message="Missing put bid/ask data"))
            row_has_warning = True

        if row_has_error:
            error_count += 1
        elif row_has_warning:
            warning_count += 1
            valid_count += 1
        else:
            valid_count += 1

        issues.extend(row_issues)

        if idx < preview_limit:
            preview_data.append(MappedRow(
                timestamp=ts_val,
                expiry=expiry_val,
                strike=strike_val if strike_val else 0.0,
                underlyingPrice=underlying_val,
                dte=dte_val,
                callBid=c_bid,
                callAsk=c_ask,
                putBid=p_bid,
                putAsk=p_ask,
                originalRowIndex=idx
            ))

    max_issues = 200
    if len(issues) > max_issues:
        truncated_count = len(issues) - max_issues
        issues = issues[:max_issues]
        issues.append(ValidationIssue(
            rowIndex=-1, field="general", severity="warning",
            message=f"Showing first {max_issues} issues. {truncated_count} additional issues truncated."
        ))

    pricing_missing = warning_count
    pricing_ratio = pricing_missing / total_rows if total_rows > 0 else 0
    error_ratio = error_count / total_rows if total_rows > 0 else 1.0
    is_ready = valid_count > 0 and error_ratio < 0.01
    if error_count > 0 and is_ready:
        issues.append(ValidationIssue(
            rowIndex=-1, field="general", severity="warning",
            message=f"{error_count} row(s) have errors ({error_ratio:.2%} of total). These will be skipped during backtest."
        ))
    if pricing_ratio > 0.5 and is_ready:
        issues.append(ValidationIssue(
            rowIndex=-1, field="pricing", severity="warning",
            message=f"Over {pricing_ratio:.0%} of rows have missing bid/ask data. Backtest results may be unreliable."
        ))

    return ValidationResponse(
        totalRows=total_rows,
        validRows=valid_count,
        warningRows=warning_count,
        errorRows=error_count,
        issues=issues,
        previewData=preview_data,
        isReady=is_ready
    )
