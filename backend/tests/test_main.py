
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")

    assert response.status_code == 200
    assert response.json() == {
        "name": "AutoML Workbench",
        "version": "0.1.0",
        "message": "Welcome to AutoML Workbench API"
    }


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy"
    }


def test_invalid_endpoint():
    response = client.get("/invalid-route")

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Not Found"
    }


def test_invalid_http_method():
    response = client.post("/health")

    assert response.status_code == 405
