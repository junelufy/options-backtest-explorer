import pandas as pd
import io

def load_csv_headers(content: str):
    df = pd.read_csv(io.StringIO(content), nrows=0)
    return list(df.columns)

def load_csv_full(content: str):
    return pd.read_csv(io.StringIO(content))