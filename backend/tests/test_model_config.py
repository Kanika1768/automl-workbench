
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import BASE_DIR, Settings


@pytest.fixture(autouse=True)
def isolate_model_environment(monkeypatch):
    """Prevent local environment values from affecting tests."""

    for key in (
        "MODEL_STORAGE_DIR",
        "MAX_MODEL_SIZE_MB",
        "model_storage_dir",
        "max_model_size_mb",
    ):
        monkeypatch.delenv(key, raising=False)


# Default configuration.


def test_default_model_storage_directory():
    settings = Settings(_env_file=None)

    assert settings.model_storage_dir == Path(
        "storage/models"
    )


def test_default_max_model_size_mb():
    settings = Settings(_env_file=None)

    assert settings.max_model_size_mb == 200


def test_default_max_model_size_bytes():
    settings = Settings(_env_file=None)

    assert settings.max_model_size_bytes == 209_715_200


def test_default_model_storage_path():
    settings = Settings(_env_file=None)

    expected = (
        BASE_DIR / "storage/models"
    ).resolve()

    assert settings.model_storage_path == expected


def test_default_storage_directories_are_separate():
    settings = Settings(_env_file=None)

    assert (
        settings.model_storage_path
        != settings.dataset_storage_path
    )


# Storage path resolution.


def test_relative_model_storage_path():
    settings = Settings(
        _env_file=None,
        model_storage_dir=Path("custom/models"),
    )

    assert settings.model_storage_path == (
        BASE_DIR / "custom/models"
    ).resolve()


def test_absolute_model_storage_path(tmp_path):
    storage_path = tmp_path / "models"

    settings = Settings(
        _env_file=None,
        model_storage_dir=storage_path,
    )

    assert (
        settings.model_storage_path
        == storage_path.resolve()
    )


def test_model_storage_path_is_absolute():
    settings = Settings(_env_file=None)

    assert settings.model_storage_path.is_absolute()


def test_model_storage_path_does_not_create_directory(
    tmp_path,
):
    storage_path = tmp_path / "not_created"

    settings = Settings(
        _env_file=None,
        model_storage_dir=storage_path,
    )

    assert (
        settings.model_storage_path
        == storage_path.resolve()
    )

    assert not storage_path.exists()


# Model size validation.


@pytest.mark.parametrize(
    "size_mb",
    [1, 50, 100, 200, 500, 1000, 2000],
)
def test_valid_model_size_limits(size_mb):
    settings = Settings(
        _env_file=None,
        max_model_size_mb=size_mb,
    )

    assert settings.max_model_size_mb == size_mb

    assert (
        settings.max_model_size_bytes
        == size_mb * 1024 * 1024
    )


@pytest.mark.parametrize(
    "invalid_size",
    [
        -100,
        -1,
        0,
        2001,
        10000,
        1.5,
        "invalid",
        None,
    ],
)
def test_invalid_model_size_limits(invalid_size):
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            max_model_size_mb=invalid_size,
        )


# Environment variable configuration.


def test_model_storage_environment_override(
    monkeypatch,
    tmp_path,
):
    storage_path = tmp_path / "environment_models"

    monkeypatch.setenv(
        "MODEL_STORAGE_DIR",
        str(storage_path),
    )

    settings = Settings(_env_file=None)

    assert settings.model_storage_dir == storage_path

    assert (
        settings.model_storage_path
        == storage_path.resolve()
    )


def test_model_size_environment_override(monkeypatch):
    monkeypatch.setenv(
        "MAX_MODEL_SIZE_MB",
        "350",
    )

    settings = Settings(_env_file=None)

    assert settings.max_model_size_mb == 350

    assert (
        settings.max_model_size_bytes
        == 350 * 1024 * 1024
    )


def test_invalid_model_size_environment_override(
    monkeypatch,
):
    monkeypatch.setenv(
        "MAX_MODEL_SIZE_MB",
        "0",
    )

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_explicit_model_size_overrides_environment(
    monkeypatch,
):
    monkeypatch.setenv(
        "MAX_MODEL_SIZE_MB",
        "350",
    )

    settings = Settings(
        _env_file=None,
        max_model_size_mb=100,
    )

    assert settings.max_model_size_mb == 100


def test_model_configuration_from_env_file(tmp_path):
    env_file = tmp_path / ".env"

    env_file.write_text(
        "MODEL_STORAGE_DIR=custom/artifacts\n"
        "MAX_MODEL_SIZE_MB=450\n",
        encoding="utf-8",
    )

    settings = Settings(_env_file=env_file)

    assert settings.model_storage_dir == Path(
        "custom/artifacts"
    )

    assert settings.max_model_size_mb == 450

    assert (
        settings.max_model_size_bytes
        == 450 * 1024 * 1024
    )
