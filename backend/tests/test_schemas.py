
import pytest
from pydantic import ValidationError

from app.schemas.common import RootResponse, HealthResponse


def test_valid_root_response():
    response = RootResponse(
        name="AutoML Workbench",
        version="0.1.0",
        message="Welcome to AutoML Workbench API"
    )

    assert response.model_dump() == {
        "name": "AutoML Workbench",
        "version": "0.1.0",
        "message": "Welcome to AutoML Workbench API"
    }


def test_root_response_missing_field():
    with pytest.raises(ValidationError):
        RootResponse(
            name="AutoML Workbench",
            version="0.1.0"
        )


def test_root_response_invalid_type():
    with pytest.raises(ValidationError):
        RootResponse(
            name=123,
            version="0.1.0",
            message="Welcome"
        )


def test_valid_health_response():
    response = HealthResponse(status="healthy")

    assert response.model_dump() == {
        "status": "healthy"
    }


def test_invalid_health_response():
    with pytest.raises(ValidationError):
        HealthResponse(status="invalid")
