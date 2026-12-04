
import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings


@pytest.fixture(autouse=True)
def isolate_settings(monkeypatch):
    for variable in (
        "APP_NAME",
        "APP_VERSION",
        "APP_DESCRIPTION",
        "ENVIRONMENT"
    ):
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


def test_settings_cache():
    first = get_settings()
    second = get_settings()

    assert first is second
