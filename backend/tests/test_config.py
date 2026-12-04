import os
import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings


@pytest.fixture(autouse=True)
def isolate_settings(monkeypatch):
    variables = {
        "APP_NAME",
        "APP_VERSION",
        "APP_DESCRIPTION",
        "ENVIRONMENT",
        "DB_HOST",
        "DB_PORT",
        "DB_NAME",
        "DB_USER",
        "DB_PASSWORD"
    }


    for variable in list(os.environ):
        if variable.upper() in variables:
            monkeypatch.delenv(variable, raising=False)

    get_settings.cache_clear()

    yield

    get_settings.cache_clear()

def test_default_settings():
    settings = Settings(_env_file=None)

    assert settings.app_name == "AutoML Workbench"
    assert settings.app_version == "0.1.0"
    assert settings.environment == "development"


def test_environment_variable_override(monkeypatch):
    monkeypatch.setenv("APP_NAME", "Test Workbench")
    monkeypatch.setenv("ENVIRONMENT", "testing")

    settings = Settings(_env_file=None)

    assert settings.app_name == "Test Workbench"
    assert settings.environment == "testing"


def test_env_file_loading(tmp_path):
    env_file = tmp_path / ".env"

    env_file.write_text(
        'APP_NAME="Custom Workbench"\n'
        'APP_VERSION=0.2.0\n'
        'ENVIRONMENT=testing\n',
        encoding="utf-8"
    )

    settings = Settings(_env_file=env_file)

    assert settings.app_name == "Custom Workbench"
    assert settings.app_version == "0.2.0"
    assert settings.environment == "testing"


def test_invalid_environment():
    with pytest.raises(ValidationError):
        Settings(
            environment="invalid",
            _env_file=None
        )


def test_settings_cache(monkeypatch):
    monkeypatch.setattr(
        "app.config.Settings",
        lambda: Settings(_env_file=None)
    )

    first = get_settings()
    second = get_settings()

    assert first is second

def test_database_url_creation():
    settings = Settings(
        db_password="test-password",
        _env_file=None
    )

    url = settings.database_url

    assert url.drivername == "postgresql+psycopg"
    assert url.username == "automl_user"
    assert url.host == "127.0.0.1"
    assert url.port == 5432
    assert url.database == "automl_workbench"
    assert url.password == "test-password"


def test_database_password_special_characters():
    password = "test@pass:/#%?"

    settings = Settings(
        db_password=password,
        _env_file=None
    )

    assert settings.database_url.password == password


@pytest.mark.parametrize("password", [None, ""])
def test_missing_database_password(password):
    settings = Settings(
        db_password=password,
        _env_file=None
    )

    with pytest.raises(
        ValueError,
        match="Database password is not configured."
    ):
        _ = settings.database_url


@pytest.mark.parametrize("port", [0, -1, 65536])
def test_invalid_database_port(port):
    with pytest.raises(ValidationError):
        Settings(
            db_port=port,
            _env_file=None
        )


def test_database_password_masking():
    password = "test-secret-password"

    settings = Settings(
        db_password=password,
        _env_file=None
    )

    assert str(settings.db_password) == "**********"
    assert password not in repr(settings)
    assert password not in str(settings.database_url)