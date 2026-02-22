import csv
import io


def generate_test_csv() -> str:
    underlying_prices = {
        "2022-01-03": 476.43,
        "2022-01-04": 478.10,
        "2022-01-05": 474.80,
    }

    dates_unix = {
        "2022-01-03": 1641220200,
        "2022-01-04": 1641306600,
        "2022-01-05": 1641393000,
    }

    times = [
        (9.5, "09:30"),
        (10.0, "10:00"),
    ]

    strikes = [470, 473, 476, 479, 482]

    expiries = [
        ("2022-01-03", 1641243600, "same_day"),
        ("2022-02-04", 1643994000, "monthly"),
    ]

    header = (
        "QUOTE_UNIXTIME, QUOTE_READTIME, QUOTE_DATE, QUOTE_TIME_HOURS, "
        "UNDERLYING_LAST, EXPIRE_DATE, EXPIRE_UNIX, DTE, "
        "C_DELTA, C_GAMMA, C_VEGA, C_THETA, C_RHO, C_IV, C_VOLUME, C_LAST, C_SIZE, "
        "C_BID, C_ASK, STRIKE, P_BID, P_ASK, P_SIZE, P_LAST, "
        "P_DELTA, P_GAMMA, P_VEGA, P_THETA, P_RHO, P_IV, P_VOLUME, "
        "STRIKE_DISTANCE, STRIKE_DISTANCE_PCT"
    )

    rows = []

    for date_str, underlying in underlying_prices.items():
        base_unix = dates_unix[date_str]
        for time_hours, time_str in times:
            time_offset = int((time_hours - 9.5) * 3600)
            unix_ts = base_unix + time_offset

            readtime = f"{date_str} {time_str}"

            for exp_date, exp_unix, exp_type in expiries:
                from datetime import datetime
                d1 = datetime.strptime(date_str, "%Y-%m-%d")
                d2 = datetime.strptime(exp_date, "%Y-%m-%d")
                dte_val = max((d2 - d1).days + 0.27, 0.0)

                for strike in strikes:
                    dist = underlying - strike
                    moneyness = abs(dist) / underlying

                    if dist > 0:
                        if exp_type == "same_day" and dte_val < 1:
                            c_mid = max(dist, 0.05)
                            p_mid = max(0.01, 0.05 * (1 - moneyness))
                        else:
                            intrinsic = max(dist, 0)
                            time_val = (dte_val ** 0.5) * 2.5 * (1 + moneyness * 0.5)
                            c_mid = intrinsic + time_val
                            p_mid = time_val * (1 - moneyness * 2)
                            p_mid = max(p_mid, 0.10)
                    else:
                        if exp_type == "same_day" and dte_val < 1:
                            c_mid = max(0.01, 0.05 * (1 - moneyness))
                            p_mid = max(abs(dist), 0.05)
                        else:
                            intrinsic = max(abs(dist), 0)
                            time_val = (dte_val ** 0.5) * 2.5 * (1 + moneyness * 0.5)
                            c_mid = time_val * (1 - moneyness * 2)
                            c_mid = max(c_mid, 0.10)
                            p_mid = intrinsic + time_val

                    spread = max(0.05, c_mid * 0.02)
                    c_bid = round(c_mid - spread / 2, 2)
                    c_ask = round(c_mid + spread / 2, 2)
                    c_bid = max(c_bid, 0.0)
                    c_ask = max(c_ask, 0.01)

                    spread_p = max(0.05, p_mid * 0.02)
                    p_bid = round(p_mid - spread_p / 2, 2)
                    p_ask = round(p_mid + spread_p / 2, 2)
                    p_bid = max(p_bid, 0.0)
                    p_ask = max(p_ask, 0.01)

                    c_delta = round(0.5 + dist / 100, 4)
                    c_delta = max(-1, min(1, c_delta))
                    p_delta = round(c_delta - 1, 4)
                    c_iv = round(0.20 + moneyness * 0.1, 4)
                    p_iv = c_iv

                    strike_dist = round(dist, 2)
                    strike_dist_pct = round(dist / underlying, 4)

                    row = (
                        f"{unix_ts}, {readtime}, {date_str}, {time_hours:.6f}, {underlying:.6f}, "
                        f"{exp_date}, {exp_unix}, {dte_val:.6f}, "
                        f"{c_delta}, 0.0500, 0.5000, -0.2000, 0.0100, {c_iv}, , {c_mid:.2f}, 10 x 10, "
                        f"{c_bid:.6f}, {c_ask:.6f}, {strike:.6f}, {p_bid:.6f}, {p_ask:.6f}, 10 x 10, {p_mid:.2f}, "
                        f"{p_delta}, 0.0500, 0.5000, -0.2000, 0.0100, {p_iv}, , "
                        f"{strike_dist:.6f}, {strike_dist_pct:.6f}"
                    )
                    rows.append(row)

    return header + "\n" + "\n".join(rows) + "\n"


if __name__ == "__main__":
    csv_content = generate_test_csv()
    lines = csv_content.strip().split("\n")
    print(f"Generated {len(lines) - 1} data rows")
    print(f"Header: {lines[0][:100]}...")
    print(f"First row: {lines[1][:120]}...")
    print(f"Last row: {lines[-1][:120]}...")

    import pandas as pd
    df = pd.read_csv(io.StringIO(csv_content))
    df.columns = [c.strip() for c in df.columns]
    print(f"\nDates: {sorted(df['QUOTE_DATE'].str.strip().unique())}")
    print(f"Times: {sorted(df['QUOTE_TIME_HOURS'].unique())}")
    print(f"Strikes: {sorted(df['STRIKE'].unique())}")
    print(f"Expiries: {sorted(df['EXPIRE_DATE'].str.strip().unique())}")
    print(f"DTEs: {sorted(df['DTE'].unique())}")
