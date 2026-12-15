"""Solaris Grid AI - demand forecasting experiment.

DATA: synthetic community load profiles (shaped like typical mini-grid daily
patterns). Results are SIMULATION results, not field measurements. Replace
`make_data()` with real INA219 / operator logs when available; nothing else changes.

Run:  python 01_forecast.py
Out:  results/forecast_metrics.csv, results/forecast_plot.png, data/synthetic_load.csv
"""
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor
from xgboost import XGBRegressor
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

BASE_DIR = Path(__file__).resolve().parent
RESULTS_DIR = BASE_DIR / "results"
DATA_DIR = BASE_DIR / "data"

SEED = 42
STEP_MIN = 15                 # sampling interval
DAYS = 60                     # 45 train / 15 test (time-ordered split)
HORIZONS = {"30 min": 2, "60 min": 4}   # in steps
rng = np.random.default_rng(SEED)


def g(h, m, s):
    return np.exp(-((h - m) ** 2) / (2 * s * s))


def make_data():
    idx = pd.date_range("2026-01-01", periods=DAYS * 24 * 60 // STEP_MIN, freq=f"{STEP_MIN}min")
    h = idx.hour + idx.minute / 60
    weekend = (idx.day_of_week >= 5).astype(float)
    # solar-linked light level and temperature (drive daytime shop demand / cooling)
    cloud = pd.Series(rng.normal(0, 1, len(idx))).rolling(24, min_periods=1).mean().values
    daily_cloud = np.repeat(rng.uniform(0.5, 1.0, DAYS), 24 * 60 // STEP_MIN)
    light = np.clip(np.sin(np.pi * (h - 6) / 12), 0, None) * daily_cloud * (1 + 0.15 * cloud)
    temp = 20 + 7 * np.sin(np.pi * (h - 8) / 12) + 2 * daily_cloud + rng.normal(0, .4, len(idx))
    homes = 50 + 170 * g(h, 19.5, 1.6) + 40 * g(h, 6.8, .8)
    homes = homes * (1 + 0.12 * weekend)
    shops = (30 + 220 * g(h, 12.5, 3) * ((h > 6) & (h < 19))) * (1 - 0.35 * weekend)
    clinic = 100 + 0 * h
    water = np.where((h >= 8) & (h < 16), 90, 15)
    ar = np.zeros(len(idx))                       # autocorrelated noise
    for i in range(1, len(idx)):
        ar[i] = 0.85 * ar[i - 1] + rng.normal(0, 9)
    spikes = np.zeros(len(idx))                   # random short demand events
    for s in rng.choice(len(idx) - 8, size=DAYS * 2, replace=False):
        spikes[s:s + rng.integers(2, 6)] += rng.uniform(60, 160)
    demand = homes + shops + clinic + water + ar + spikes + 4 * (temp - 24)
    df = pd.DataFrame({"demand_w": np.clip(demand, 80, None), "light": light, "temp": temp}, index=idx)
    return df


def features(df, k):
    X = pd.DataFrame(index=df.index)
    h = df.index.hour + df.index.minute / 60
    X["h_sin"], X["h_cos"] = np.sin(2 * np.pi * h / 24), np.cos(2 * np.pi * h / 24)
    X["weekend"] = (df.index.day_of_week >= 5).astype(int)
    for lag in (0, 1, 2, 4):                       # now, -15, -30, -60 min
        X[f"lag_{lag * STEP_MIN}m"] = df["demand_w"].shift(lag)
    X["roll_mean_1h"] = df["demand_w"].rolling(4).mean()
    X["light"], X["temp"] = df["light"], df["temp"]
    X["same_time_yday"] = df["demand_w"].shift(96 - k)   # value at target time yesterday (known at t)
    y = df["demand_w"].shift(-k)
    ok = X.notna().all(axis=1) & y.notna()
    return X[ok], y[ok]


def mape(y, p):
    return float(np.mean(np.abs(y - p) / np.maximum(y, 1)) * 100)


def main():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df = make_data()
    df.to_csv(DATA_DIR / "synthetic_load.csv")
    split = df.index[0] + pd.Timedelta(days=45)
    rows, preds = [], {}
    for name, k in HORIZONS.items():
        X, y = features(df, k)
        tr, te = X.index < split, X.index >= split
        models = {
            "Persistence (baseline)": None,
            "Linear regression": LinearRegression(),
            "Random forest": RandomForestRegressor(200, min_samples_leaf=3, n_jobs=-1, random_state=SEED),
            "XGBoost": XGBRegressor(n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.9, random_state=SEED),
        }
        for mname, m in models.items():
            p = X.loc[te, "lag_0m"].values if m is None else m.fit(X[tr], y[tr]).predict(X[te])
            rows.append({"horizon": name, "model": mname, "MAE_W": round(float(np.mean(np.abs(y[te] - p))), 2),
                         "MAPE_%": round(mape(y[te].values, p), 2)})
            preds[(name, mname)] = (y[te].index, y[te].values, p)
    res = pd.DataFrame(rows)
    base = res[res.model.str.startswith("Persistence")].set_index("horizon")["MAE_W"]
    res["MAE_vs_persistence_%"] = [round(100 * (r.MAE_W - base[r.horizon]) / base[r.horizon], 1) for r in res.itertuples()]
    res.to_csv(RESULTS_DIR / "forecast_metrics.csv", index=False)
    print(res.to_string(index=False))
    # plot: 2 test days at 30 min
    ix, yt, px = preds[("30 min", "XGBoost")]
    _, _, pp = preds[("30 min", "Persistence (baseline)")]
    n = 96 * 2
    plt.figure(figsize=(9, 3.4))
    plt.plot(ix[:n], yt[:n], "k", lw=1.6, label="Actual")
    plt.plot(ix[:n], pp[:n], color="#ff8a3d", lw=1, label="Persistence")
    plt.plot(ix[:n], px[:n], color="#1f9d6e", lw=1.4, label="XGBoost")
    plt.ylabel("Community demand (W)")
    plt.title("30-min-ahead forecast, held-out test days (synthetic data)")
    plt.legend()
    plt.tight_layout()
    plt.savefig(RESULTS_DIR / "forecast_plot.png", dpi=150)


if __name__ == "__main__":
    main()
