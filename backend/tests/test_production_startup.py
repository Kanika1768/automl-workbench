import os
import subprocess
import sys
from pathlib import Path

import pytest


BACKEND_DIR = Path(__file__).resolve().parents[1]


def run_application_check(
    script: str,
    **overrides,
) -> subprocess.CompletedProcess:
    """Check application initialization in an isolated process."""

    environment = {
        key: value
        for key, value in os.environ.items()
        if key.upper() not in {
            "ENVIRONMENT",
            "BROWSER_ORIGIN",
            "DB_PASSWORD",
            "JWT_SECRET_KEY",
        }
    }

    environment.update({
        "ENVIRONMENT": "production",
        "BROWSER_ORIGIN": "https://example.com",
        "DB_PASSWORD": "test-database-password",
        "JWT_SECRET_KEY": "a" * 64,
    })

    environment.update(overrides)

    return subprocess.run(
        [sys.executable, "-c", script],
        cwd=BACKEND_DIR,
        env=environment,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def test_valid_production_configuration():
    result = run_application_check(
        """
from fastapi.testclient import TestClient
from app.main import app, settings

assert settings.environment == "production"
assert settings.browser_cookie_secure is True

with TestClient(app) as client:
    assert client.get("/health").status_code == 200
"""
    )

    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize(
    "overrides, expected_error",
    [
        (
            {"DB_PASSWORD": ""},
            "Database password is not configured.",
        ),
        (
            {"JWT_SECRET_KEY": ""},
            "JWT signing secret is not configured.",
        ),
        (
            {"JWT_SECRET_KEY": "weak-secret"},
            "JWT signing secret must be at least 32 bytes.",
        ),
        (
            {"JWT_SECRET_KEY": " " * 64},
            "JWT signing secret is not configured.",
        ),
        (
            {"BROWSER_ORIGIN": "http://example.com"},
            "Production browser origin must use HTTPS.",
        ),
    ],
)
def test_invalid_production_configuration(
    overrides,
    expected_error,
):
    result = run_application_check(
        "from app.main import app",
        **overrides,
    )

    assert result.returncode != 0
    assert expected_error in result.stderr


def test_production_documentation_disabled():
    result = run_application_check(
        """
from fastapi.testclient import TestClient
from app.main import app

assert app.docs_url is None
assert app.redoc_url is None
assert app.openapi_url is None

with TestClient(app) as client:
    for path in (
        "/docs",
        "/redoc",
        "/openapi.json",
    ):
        assert client.get(path).status_code == 404

    assert client.get("/health").status_code == 200
"""
    )

    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize(
    "environment",
    ["development", "testing"],
)
def test_nonproduction_documentation_enabled(
    environment,
):
    result = run_application_check(
        """
from fastapi.testclient import TestClient
from app.main import app

with TestClient(app) as client:
    for path in (
        "/docs",
        "/redoc",
        "/openapi.json",
    ):
        assert client.get(path).status_code == 200
""",
        ENVIRONMENT=environment,
        BROWSER_ORIGIN="http://127.0.0.1:5173",
        DB_PASSWORD="",
        JWT_SECRET_KEY="",
    )

    assert result.returncode == 0, result.stderr