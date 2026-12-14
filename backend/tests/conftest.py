"""Pytest fixtures: make `app` importable and serve the FastAPI app."""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app  # noqa: E402
from app.sim import state as sim_state  # noqa: E402


def pytest_configure(config):
    config.addinivalue_line("markers", "live: live network tests (skipped by default)")


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def _reset_sim():
    sim_state.reset()
    yield
    sim_state.reset()
