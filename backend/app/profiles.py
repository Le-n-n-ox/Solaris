"""Synthetic community solar and load profiles (pure functions, stdlib only)."""

from __future__ import annotations

import math

SOLAR_PEAK_W = 800.0
CLOUD_FACTOR = 0.25
EV_REQUEST_W = 150.0
EV_SESSION_WH = 300.0


def _daylight(hour: float) -> float:
    """Unit daylight curve: 0 at night, 1 at solar noon."""
    return max(0.0, math.sin((hour % 24 - 6.0) / 12.0 * math.pi))


def solar_power(hour: float, cloud: bool = False) -> float:
    """Solar array output in watts for an hour of day."""
    return SOLAR_PEAK_W * _daylight(hour) * (CLOUD_FACTOR if cloud else 1.0)


def clinic_load(hour: float | None = None) -> float:
    """Clinic baseload in watts (constant critical load)."""
    return 100.0


def homes_load(hour: float) -> float:
    """Household demand in watts for an hour of day."""
    h = hour % 24
    if 18 <= h < 23:
        return 100.0
    if 6 <= h < 18:
        return 40.0
    return 20.0


def shops_load(hour: float, spike: bool = False) -> float:
    """Shops/dukas demand in watts for an hour of day."""
    h = hour % 24
    base = 250.0 if 8 <= h < 19 else 30.0
    return base * (1.6 if spike else 1.0)


def ev_scheduled(hour: float) -> float:
    """1.0 inside the scheduled midday e-boda charging windows."""
    h = hour % 24
    return 1.0 if (10 <= h < 12 or 14 <= h < 15) else 0.0


def shops_open(hour: float) -> float:
    """1.0 while the shops/dukas are open (known operating hours)."""
    h = hour % 24
    return 1.0 if 8 <= h < 19 else 0.0


def homes_day(hour: float) -> float:
    """1.0 during daytime household activity."""
    h = hour % 24
    return 1.0 if 6 <= h < 18 else 0.0


def homes_eve(hour: float) -> float:
    """1.0 during the evening household peak."""
    h = hour % 24
    return 1.0 if 18 <= h < 23 else 0.0


def light_level(hour: float) -> float:
    """Ambient light 0..1 (forecast feature)."""
    return _daylight(hour)


def temperature(hour: float) -> float:
    """Synthetic ambient temperature in C, peaking mid-afternoon."""
    h = hour % 24
    return 22.0 + 6.0 * max(0.0, math.sin((h - 9.0) / 12.0 * math.pi))
