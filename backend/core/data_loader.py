import pandas as pd
import io

def load_csv_headers(content: str):
    df = pd.read_csv(io.StringIO(content), nrows=0)
    return [c.strip() for c in df.columns]

def load_csv_full(content: str):
    df = pd.read_csv(io.StringIO(content))
    df.columns = [c.strip() for c in df.columns]
    return df