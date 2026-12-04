from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.main import app


client = TestClient(app)


def test_readiness_database_available(monkeypatch):
    mock_engine = MagicMock()

    monkeypatch.setattr(
        "app.main.get_engine",
        lambda: mock_engine
    )

    response = client.get("/ready")

    assert response.status_code == 200

    assert response.json() == {
        "status": "ready",
        "database": "connected"
    }

    mock_engine.connect.assert_called_once()

    connection = (
        mock_engine.connect.return_value
        .__enter__.return_value
    )

    connection.execute.assert_called_once()

    query = connection.execute.call_args.args[0]

    assert str(query) == "SELECT 1"


def test_readiness_database_unavailable(monkeypatch):
    mock_engine = MagicMock()

    mock_engine.connect.side_effect = OperationalError(
        None,
        None,
        Exception("Simulated database connection failure")
    )

    monkeypatch.setattr(
        "app.main.get_engine",
        lambda: mock_engine
    )

    response = client.get("/ready")

    assert response.status_code == 503

    assert response.json() == {
        "detail": "Database is unavailable."
    }


def test_readiness_missing_database_password(monkeypatch):

    def raise_configuration_error():
        raise ValueError(
            "Database password is not configured."
        )

    monkeypatch.setattr(
        "app.main.get_engine",
        raise_configuration_error
    )

    response = client.get("/ready")

    assert response.status_code == 503

    assert response.json() == {
        "detail": "Database is unavailable."
    }


def test_liveness_independent_of_database(monkeypatch):
    mock_engine = MagicMock()

    mock_engine.connect.side_effect = OperationalError(
        None,
        None,
        Exception("Simulated database failure")
    )

    mock_get_engine = MagicMock(
        return_value=mock_engine
    )

    monkeypatch.setattr(
        "app.main.get_engine",
        mock_get_engine
    )

    response = client.get("/health")

    assert response.status_code == 200

    assert response.json() == {
        "status": "healthy"
    }

    mock_get_engine.assert_not_called()