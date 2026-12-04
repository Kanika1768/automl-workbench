
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "AutoML Workbench"
    app_version: str = "0.1.0"
    app_description: str = (
        "Backend API for automated machine learning, "
        "experiment tracking and model serving."
    )
    environment: Literal[
        "development", "testing", "production"
    ] = "development"

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore"
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
