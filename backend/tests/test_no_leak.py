"""API responses must never leak provider API keys."""

import pytest

PATHS = ["/health", "/energy/current", "/allocation", "/forecast"]


@pytest.mark.parametrize("path", PATHS)
def test_no_key_leak(client, path):
    r = client.get(path)
    assert r.status_code == 200
    assert "nvapi-" not in r.text
    assert "sk-" not in r.text
