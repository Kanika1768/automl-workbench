from unittest.mock import MagicMock

import pytest

from app.database import get_db


def test_get_db_closes_session(monkeypatch):
    mock_session = MagicMock()

    mock_factory = MagicMock(
        return_value=mock_session
    )

    monkeypatch.setattr(
        "app.database.get_session_factory",
        lambda: mock_factory
    )

    dependency = get_db()

    session = next(dependency)

    assert session is mock_session

    with pytest.raises(StopIteration):
        next(dependency)

    mock_factory.assert_called_once()
    mock_session.close.assert_called_once()
    mock_session.rollback.assert_not_called()
    mock_session.commit.assert_not_called()


def test_get_db_rolls_back_on_exception(monkeypatch):
    mock_session = MagicMock()

    mock_factory = MagicMock(
        return_value=mock_session
    )

    monkeypatch.setattr(
        "app.database.get_session_factory",
        lambda: mock_factory
    )

    dependency = get_db()

    assert next(dependency) is mock_session

    with pytest.raises(
        RuntimeError,
        match="Simulated operation failure"
    ):
        dependency.throw(
            RuntimeError("Simulated operation failure")
        )

    mock_session.rollback.assert_called_once()
    mock_session.close.assert_called_once()
    mock_session.commit.assert_not_called()

def test_engine_hides_sensitive_parameters():

    from app.database import get_engine

    engine = get_engine()

    assert engine.hide_parameters is True

    assert engine.echo is False