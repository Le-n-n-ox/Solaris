"""Demand and solar forecasting (stdlib only; scikit-learn optional).

Models:
  - persistence baseline: next demand = last demand.
  - linear model: least-squares regression on hour, day type, 15/30/60-min
    lags, rolling mean, light, temperature and SOC.
  - RandomForest (scikit-learn) only when importable; otherwise linear wins.

Reports MAE/MAPE against the persistence baseline on a hold-out split.
All training data is synthetic community profiles (simulation, not measurements).
"""

from __future__ import annotations

import math
import random
from typing import Any

from . import profiles as prof

STEP_MIN = 15
ROLL_STEPS = 4
HOLDOUT_FRAC = 0.2
FEATURES = ["bias", "hour_sin", "hour_cos", "daytype", "ev_window",
            "shops_open", "homes_day", "homes_eve",
            "lag15", "lag30", "lag60", "rollmean"]

_model_cache: dict[str, Any] | None = None


def generate_synthetic_history(
    days: int = 7, step_min: int = STEP_MIN, seed: int = 42
) -> list[dict[str, float]]:
    """Generate synthetic minutely-step community demand/solar history."""
    rng = random.Random(seed)
    rows: list[dict[str, float]] = []
    n = int(days * 24 * 60 / step_min)
    for i in range(n):
        t_min = i * step_min
        hour = (t_min / 60.0) % 24
        day = int(t_min // (24 * 60))
        daytype = 1.0 if day % 7 >= 5 else 0.0
        solar = prof.solar_power(hour)
        demand = prof.clinic_load() + prof.homes_load(hour) + prof.shops_load(hour)
        if 10 <= hour < 12 or 14 <= hour < 15:
            demand += prof.EV_REQUEST_W
        demand += rng.gauss(0.0, 8.0)
        rows.append({
            "t_min": float(t_min),
            "hour": hour,
            "daytype": daytype,
            "demand_w": max(0.0, demand),
            "solar_w": solar,
            "light": prof.light_level(hour),
            "temp": prof.temperature(hour),
            "soc": 60.0 + 20.0 * math.sin(2 * math.pi * (hour - 9.0) / 24.0),
        })
    return rows


def _features_for(rows: list[dict[str, float]], i: int, step_min: int) -> list[float]:
    r = rows[i]

    def lag(minutes: int) -> float:
        j = i - minutes // step_min
        return rows[j]["demand_w"] if j >= 0 else rows[0]["demand_w"]

    lo = max(0, i - ROLL_STEPS)
    window = [rows[j]["demand_w"] for j in range(lo, i)] or [rows[0]["demand_w"]]
    rollmean = sum(window) / len(window)
    ang = 2 * math.pi * r["hour"] / 24.0
    h = r["hour"]
    return [1.0, math.sin(ang), math.cos(ang), r["daytype"],
            prof.ev_scheduled(h), prof.shops_open(h), prof.homes_day(h),
            prof.homes_eve(h), lag(15), lag(30), lag(60), rollmean]


def _solve(a: list[list[float]], b: list[float]) -> list[float]:
    """Solve Ax=b by Gauss-Jordan elimination with partial pivoting."""
    n = len(a)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        m[col], m[piv] = m[piv], m[col]
        if abs(m[col][col]) < 1e-12:
            m[col][col] = 1e-12
        div = m[col][col]
        m[col] = [v / div for v in m[col]]
        for r in range(n):
            if r != col:
                f = m[r][col]
                if f:
                    m[r] = [rv - f * cv for rv, cv in zip(m[r], m[col])]
    return [m[i][n] for i in range(n)]


def fit_linear(x: list[list[float]], y: list[float], ridge: float = 1.0) -> list[float]:
    """Ridge least-squares via normal equations.

    Features have wildly different scales (hour 0-24, temperature ~30,
    demand lags ~500), so columns are standardized before solving and the
    weights converted back; otherwise the normal equations are too
    ill-conditioned and the fit loses to naive persistence.
    """
    p = len(x[0])
    n = len(x)
    cols = list(zip(*x))
    means = [sum(c) / n for c in cols]
    stds = []
    for j, c in enumerate(cols):
        if j == 0:  # bias column stays as-is
            stds.append(1.0)
            continue
        var = sum((v - means[j]) ** 2 for v in c) / n
        stds.append(math.sqrt(var) if var > 1e-12 else 1.0)
    means[0] = 0.0
    xs = [[(v - means[j]) / stds[j] for j, v in enumerate(row)] for row in x]
    xtx = [[0.0] * p for _ in range(p)]
    xty = [0.0] * p
    for i in range(n):
        row = xs[i]
        yi = y[i]
        for a in range(p):
            xty[a] += row[a] * yi
            for b in range(a, p):
                xtx[a][b] += row[a] * row[b]
    for a in range(p):
        for b in range(a):
            xtx[a][b] = xtx[b][a]
        if a > 0:
            xtx[a][a] += ridge
    ws = _solve(xtx, xty)
    w = [0.0] * p
    for j in range(1, p):
        w[j] = ws[j] / stds[j]
    w[0] = ws[0] - sum(ws[j] * means[j] / stds[j] for j in range(1, p))
    return w


def mae(actual: list[float], pred: list[float]) -> float:
    if not actual:
        return 0.0
    return sum(abs(a - p) for a, p in zip(actual, pred)) / len(actual)


def mape(actual: list[float], pred: list[float]) -> float:
    errs = [abs(a - p) / abs(a) * 100.0 for a, p in zip(actual, pred) if a != 0]
    return sum(errs) / len(errs) if errs else 0.0


def _try_random_forest(
    x_tr: list[list[float]], y_tr: list[float], x_te: list[list[float]]
) -> tuple[list[float], Any] | None:
    try:
        from sklearn.ensemble import RandomForestRegressor
    except Exception:
        return None
    try:
        rf = RandomForestRegressor(n_estimators=100, random_state=0)
        rf.fit(x_tr, y_tr)
        return [float(v) for v in rf.predict(x_te)], rf
    except Exception:
        return None


def train(
    rows: list[dict[str, float]] | None = None, step_min: int = STEP_MIN
) -> dict[str, Any]:
    """Train on synthetic history; return model bundle with hold-out metrics."""
    rows = generate_synthetic_history(step_min=step_min) if rows is None else rows
    first = 60 // step_min
    idx = list(range(first, len(rows)))
    x = [_features_for(rows, i, step_min) for i in idx]
    y = [rows[i]["demand_w"] for i in idx]
    cut = int(len(x) * (1 - HOLDOUT_FRAC))
    x_tr, y_tr = x[:cut], y[:cut]
    x_te, y_te = x[cut:], y[cut:]

    weights = fit_linear(x_tr, y_tr)
    lin_pred = [sum(w * f for w, f in zip(weights, row)) for row in x_te]
    persist_pred = [rows[i - 1]["demand_w"] for i in idx[cut:]]

    bundle: dict[str, Any] = {
        "model": "linear",
        "weights": weights,
        "rf": None,
        "metrics": {
            "mae": mae(y_te, lin_pred),
            "mape": mape(y_te, lin_pred),
            "baseline_mae": mae(y_te, persist_pred),
            "baseline_mape": mape(y_te, persist_pred),
        },
    }
    rf_result = _try_random_forest(x_tr, y_tr, x_te)
    if rf_result is not None:
        rf_pred, rf = rf_result
        if mae(y_te, rf_pred) < bundle["metrics"]["mae"]:
            bundle["model"] = "randomforest"
            bundle["rf"] = rf
            bundle["metrics"]["mae"] = mae(y_te, rf_pred)
            bundle["metrics"]["mape"] = mape(y_te, rf_pred)
    return bundle


def predict_next(
    bundle: dict[str, Any],
    rows: list[dict[str, float]],
    horizon_min: int = 60,
    step_min: int = STEP_MIN,
    start_hour: float | None = None,
) -> list[dict[str, float]]:
    """Recursive demand forecast; solar comes from the analytic profile.

    When start_hour is given (the live sim clock), the horizon is anchored
    to the coming hour instead of the end of the training history.
    """
    demand_ext = [r["demand_w"] for r in rows]
    last = rows[-1]
    points: list[dict[str, float]] = []
    weights: list[float] = bundle["weights"]
    rf = bundle.get("rf")
    persist = demand_ext[-1]
    anchor_min = last["t_min"] if start_hour is None else float(start_hour) * 60.0
    for k in range(1, horizon_min // step_min + 1):
        t_min = anchor_min + k * step_min
        hour = (t_min / 60.0) % 24
        daytype = last["daytype"]

        def lag(minutes: int) -> float:
            j = len(demand_ext) - minutes // step_min
            return demand_ext[j] if j >= 0 else demand_ext[0]

        window = demand_ext[max(0, len(demand_ext) - ROLL_STEPS):] or [demand_ext[0]]
        ang = 2 * math.pi * hour / 24.0
        feats = [1.0, math.sin(ang), math.cos(ang), daytype,
                 prof.ev_scheduled(hour), prof.shops_open(hour),
                 prof.homes_day(hour), prof.homes_eve(hour),
                 lag(15), lag(30), lag(60), sum(window) / len(window)]
        if rf is not None:
            pred = float(rf.predict([feats])[0])
        else:
            pred = sum(w * f for w, f in zip(weights, feats))
        pred = max(0.0, pred)
        demand_ext.append(pred)
        points.append({
            "in_min": float(k * step_min),
            "hour": hour,
            "demand_w": round(pred, 2),
            "solar_w": round(prof.solar_power(hour), 2),
            "persist_w": round(persist, 2),
        })
    return points


def get_forecast(horizon_min: int = 60, start_hour: float | None = None) -> dict[str, Any]:
    """Train once (cached) and return the forecast payload for the API."""
    global _model_cache
    if _model_cache is None:
        rows = generate_synthetic_history()
        bundle = train(rows)
        bundle["rows"] = rows
        _model_cache = bundle
    bundle = _model_cache
    points = predict_next(bundle, bundle["rows"], horizon_min=horizon_min, start_hour=start_hour)
    m = bundle["metrics"]
    return {
        "model": bundle["model"],
        "features": [f for f in FEATURES if f != "bias"],
        "metrics": {
            "mae_w": round(m["mae"], 2),
            "mape_pct": round(m["mape"], 2),
            "baseline_mae_w": round(m["baseline_mae"], 2),
            "baseline_mape_pct": round(m["baseline_mape"], 2),
        },
        "points": points,
        "mode": "simulation",
    }
