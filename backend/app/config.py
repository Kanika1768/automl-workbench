from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):

    # Application configuration
    app_name: str = "AutoML Workbench"
    app_version: str = "0.1.0"

    app_description: str = (
        "Backend API for automated machine learning, "
        "experiment tracking and model serving."
    )

    environment: Literal[
        "development", "testing", "production"
    ] = "development"

    # Database configuration
    db_host: str = "127.0.0.1"

    db_port: int = Field(
        default=5432,
        ge=1,
        le=65535
    )

    db_name: str = "automl_workbench"
    db_user: str = "automl_user"
    db_password: SecretStr | None = None

    # Authentication configuration
    jwt_secret_key: SecretStr | None = None

    jwt_algorithm: Literal["HS256"] = "HS256"

    jwt_issuer: str = Field(
        default="automl-workbench",
        min_length=1
    )

    jwt_audience: str = Field(
        default="automl-workbench-api",
        min_length=1
    )

    access_token_expire_minutes: int = Field(
        default=30,
        ge=1,
        le=60
    )

    refresh_token_expire_days: int = Field(
        default=7,
        ge=1,
        le=30
    )
    # Browser authentication configuration

    browser_origin: str = Field(
        default="http://127.0.0.1:5173",
        min_length=1
    )

    browser_refresh_cookie_name: Literal[
        "automl_refresh_token"
    ] = "automl_refresh_token"

    @property
    def browser_cookie_secure(self) -> bool:

        return self.environment == "production"
    # Dataset configuration
    dataset_storage_dir: Path = Path("storage/datasets")

    max_dataset_size_mb: int = Field(
        default=50,
        ge=1,
        le=500
    )

    max_dataset_rows: int = Field(
        default=100_000,
        ge=1
    )

    max_dataset_columns: int = Field(
        default=200,
        ge=1
    )

    default_preview_rows: int = Field(
        default=10,
        ge=1
    )

    max_preview_rows: int = Field(
        default=100,
        ge=1,
        le=1000
    )
        # Model artifact configuration
    model_storage_dir: Path = Path("storage/models")

    max_model_size_mb: int = Field(
        default=200,
        ge=1,
        le=2000
    )

    # Settings configuration
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore"
    )

    # Browser configuration validation

    @model_validator(mode="after")
    def validate_browser_configuration(self) -> "Settings":

        try:
            origin = urlsplit(self.browser_origin)

            # Accessing port also validates its format and range.
            port = origin.port

            if (
                origin.scheme not in {"http", "https"}
                or not origin.hostname
                or origin.username is not None
                or origin.password is not None
                or origin.path
                or origin.query
                or origin.fragment
                or port == 0
                or any(
                    char.isspace()
                    for char in self.browser_origin
                )
                or self.browser_origin
                != f"{origin.scheme}://{origin.netloc}"
            ):
                raise ValueError(
                    "Browser origin must be a valid HTTP or HTTPS origin."
                )

        except ValueError:
            raise ValueError(
                "Browser origin must be a valid HTTP or HTTPS origin."
            ) from None

        if (
            self.environment == "production"
            and origin.scheme != "https"
        ):
            raise ValueError(
                "Production browser origin must use HTTPS."
            )

        return self

    # Dataset configuration validation

    @model_validator(mode="after")
    def validate_dataset_configuration(self) -> "Settings":

        if self.default_preview_rows > self.max_preview_rows:
            raise ValueError(
                "Default preview rows cannot exceed maximum preview rows."
            )

        return self
    # Dataset storage path
    @property
    def dataset_storage_path(self) -> Path:

        if self.dataset_storage_dir.is_absolute():
            return self.dataset_storage_dir.resolve()

        return (BASE_DIR / self.dataset_storage_dir).resolve()

    # Maximum dataset size in bytes
    @property
    def max_dataset_size_bytes(self) -> int:

        return self.max_dataset_size_mb * 1024 * 1024


        # Model artifact storage path
    @property
    def model_storage_path(self) -> Path:

        if self.model_storage_dir.is_absolute():
            return self.model_storage_dir.resolve()

        return (BASE_DIR / self.model_storage_dir).resolve()

    # Maximum model artifact size in bytes
    @property
    def max_model_size_bytes(self) -> int:

        return self.max_model_size_mb * 1024 * 1024



    # Database connection URL
    @property
    def database_url(self) -> URL:

        if (
            self.db_password is None
            or not self.db_password.get_secret_value()
        ):
            raise ValueError(
                "Database password is not configured."
            )

        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password.get_secret_value(),
            host=self.db_host,
            port=self.db_port,
            database=self.db_name
        )

    # JWT signing key
    @property
    def jwt_signing_key(self) -> str:

        if self.jwt_secret_key is None:
            raise ValueError(
                "JWT signing secret is not configured."
            )

        secret = self.jwt_secret_key.get_secret_value()

        if not secret.strip():
            raise ValueError(
                "JWT signing secret is not configured."
            )

        if len(secret.encode("utf-8")) < 32:
            raise ValueError(
                "JWT signing secret must be at least 32 bytes."
            )

        return secret


@lru_cache
def get_settings() -> Settings:
    return Settings()
