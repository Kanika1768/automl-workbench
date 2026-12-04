import pytest

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.config import get_settings


TEST_DATABASE_NAME = "automl_workbench_test"


@pytest.fixture(scope="session")
def test_engine():
    settings = get_settings()

    test_url = settings.database_url.set(
        database=TEST_DATABASE_NAME
    )

    engine = create_engine(
    test_url,
    pool_pre_ping=True,
    connect_args={"connect_timeout": 5},
    echo=False,
    hide_parameters=True
    )

    try:
        with engine.connect() as connection:
            database_name = connection.execute(
                text("SELECT current_database()")
            ).scalar_one()

            if database_name != TEST_DATABASE_NAME:
                raise RuntimeError(
                    "Integration tests must only run "
                    "against the test database."
                )

        yield engine

    finally:
        engine.dispose()


@pytest.fixture
def db_session(test_engine):
    connection = test_engine.connect()

    transaction = connection.begin()

    session = Session(
        bind=connection,
        autoflush=False,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint"
    )

    try:
        yield session

    finally:
        try:
            session.close()

        finally:
            try:
                if transaction.is_active:
                    transaction.rollback()

            finally:
                connection.close()