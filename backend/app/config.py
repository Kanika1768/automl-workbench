from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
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
    db_port: int = Field(default=5432, ge=1, le=65535)
    db_name: str = "automl_workbench"
    db_user: str = "automl_user"
    db_password: SecretStr | None = None

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore"
    )

    @property
    def database_url(self) -> URL:

        if (
            self.db_password is None
            or not self.db_password.get_secret_value()
        ):
            raise ValueError("Database password is not configured.")

        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password.get_secret_value(),
            host=self.db_host,
            port=self.db_port,
            database=self.db_name
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()