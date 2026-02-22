import numpy as np
from datetime import datetime
from typing import Optional


def safe_float(val, default=None) -> Optional[float]:
    if val is None:
        return default
    if isinstance(val, float) and np.isnan(val):
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def parse_timestamp(val) -> Optional[datetime]:
    if val is None:
        return None
    if isinstance(val, (int, float)) and not np.isnan(val):
        v = int(val)
        if v > 1e12:
            v = v // 1000
        if 1e9 < v < 2e10:
            try:
                return datetime.utcfromtimestamp(v)
            except Exception:
                return None
    s = str(val).strip()
    for fmt in [
        "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d",
        "%m/%d/%Y %H:%M:%S", "%m/%d/%Y %H:%M", "%m/%d/%Y",
        "%Y%m%d", "%Y-%m-%dT%H:%M:%S",
    ]:
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def parse_date(val) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, (int, float)) and not np.isnan(val):
        v = int(val)
        if v > 1e12:
            v = v // 1000
        if 1e9 < v < 2e10:
            try:
                return datetime.utcfromtimestamp(v).strftime("%Y-%m-%d")
            except Exception:
                pass
    s = str(val).strip()
    for fmt in ["%Y-%m-%d", "%m/%d/%Y", "%Y%m%d"]:
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"]:
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def get_col(row, col_name, col_set):
    if not col_name or col_name not in col_set:
        return None
    val = row.get(col_name)
    if val is None:
        return None
    if isinstance(val, float) and np.isnan(val):
        return None
    return val


def filter_near_time(day_data, target_time: float, max_gap_hours: float = 2.0):
    import pandas as pd
    if day_data.empty:
        return day_data
    day_data = day_data.copy()
    day_data["time_diff"] = (day_data["time_hours"] - target_time).abs()
    min_diff = day_data["time_diff"].min()
    if min_diff > max_gap_hours:
        return pd.DataFrame()
    return day_data[day_data["time_diff"] == min_diff]
