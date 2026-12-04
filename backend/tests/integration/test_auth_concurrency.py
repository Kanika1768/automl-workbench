from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import select, delete, text
from sqlalchemy.orm import Session

from app.models import User, RefreshSession

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    LogoutRequest
)

from app.services.auth import (
    register_user,
    login_user,
    refresh_user_tokens,
    logout_user,
    EmailAlreadyRegisteredError,
    InvalidRefreshTokenError
)

from app.core.security import (
    hash_password,
    hash_refresh_token,
    decode_access_token
)


pytestmark = pytest.mark.integration


# Independent database sessions

def create_session(engine):
    return Session(
        bind=engine,
        autoflush=False,
        expire_on_commit=False
    )


def configure_transaction(db):
    db.execute(
        text("SET LOCAL lock_timeout = '5s'")
    )

    db.execute(
        text("SET LOCAL statement_timeout = '15s'")
    )


# Committed test data cleanup

@pytest.fixture
def concurrent_test_email(test_engine):

    email = f"concurrency-{uuid4()}@example.com"

    with test_engine.connect() as connection:

        database_name = connection.execute(
            text("SELECT current_database()")
        ).scalar_one()

        isolation = connection.execute(
            text("SHOW transaction_isolation")
        ).scalar_one()

        assert database_name == "automl_workbench_test"
        assert isolation == "read committed"

    try:
        yield email

    finally:
        # Delete only the account created by this test.
        # Its refresh sessions are removed by ON DELETE CASCADE.

        with create_session(test_engine) as db:

            db.execute(
                delete(User).where(User.email == email)
            )

            db.commit()


# Concurrent registration

def test_concurrent_duplicate_registration(
    test_engine,
    concurrent_test_email
):

    email = concurrent_test_email

    barrier = Barrier(2, timeout=15)

    def synchronized_hash(password):

        # Both requests must reach password hashing
        # after their initial duplicate-email checks.

        barrier.wait()

        return hash_password(password)

    def register_worker():

        with create_session(test_engine) as db:

            configure_transaction(db)

            request = RegisterRequest(
                full_name="Concurrent Test User",
                email=email,
                password="ExamplePassword123"
            )

            try:
                user = register_user(db, request)

                return "success", user.id

            except EmailAlreadyRegisteredError:

                return "duplicate", None

    with patch(
        "app.services.auth.hash_password",
        side_effect=synchronized_hash
    ):

        with ThreadPoolExecutor(max_workers=2) as executor:

            first = executor.submit(register_worker)
            second = executor.submit(register_worker)

            results = [
                first.result(timeout=30),
                second.result(timeout=30)
            ]

    statuses = [
        result[0]
        for result in results
    ]

    assert statuses.count("success") == 1
    assert statuses.count("duplicate") == 1

    with create_session(test_engine) as db:

        users = db.execute(
            select(User).where(User.email == email)
        ).scalars().all()

        assert len(users) == 1


# Concurrent refresh token rotation

def test_concurrent_refresh_rotation(
    test_engine,
    concurrent_test_email
):

    email = concurrent_test_email
    password = "ExamplePassword123"

    # Create committed data visible to both workers.

    with create_session(test_engine) as db:

        user = register_user(
            db,
            RegisterRequest(
                full_name="Concurrent Test User",
                email=email,
                password=password
            )
        )

        user_id = user.id

        login_request = LoginRequest(
            email=email,
            password=password
        )

        initial_tokens = login_user(
            db,
            login_request
        )

        independent_tokens = login_user(
            db,
            login_request
        )

        original_session = db.execute(
            select(RefreshSession).where(
                RefreshSession.token_hash
                == hash_refresh_token(
                    initial_tokens.refresh_token
                )
            )
        ).scalar_one()

        family_id = original_session.family_id
        original_expiry = original_session.expires_at

    barrier = Barrier(2, timeout=15)

    def refresh_worker():

        with create_session(test_engine) as db:

            configure_transaction(db)

            request = RefreshRequest(
                refresh_token=initial_tokens.refresh_token
            )

            # Synchronize both requests before rotation.

            barrier.wait()

            try:
                tokens = refresh_user_tokens(
                    db,
                    request
                )

                return "success", tokens

            except InvalidRefreshTokenError:

                return "rejected", None

    with ThreadPoolExecutor(max_workers=2) as executor:

        first = executor.submit(refresh_worker)
        second = executor.submit(refresh_worker)

        results = [
            first.result(timeout=30),
            second.result(timeout=30)
        ]

    statuses = [
        result[0]
        for result in results
    ]

    assert statuses.count("success") == 1
    assert statuses.count("rejected") == 1

    successful_tokens = next(
        result[1]
        for result in results
        if result[0] == "success"
    )

    assert decode_access_token(
        successful_tokens.access_token
    ) == user_id

    # Verify the final committed database state.

    with create_session(test_engine) as db:

        family_sessions = db.execute(
            select(RefreshSession).where(
                RefreshSession.user_id == user_id,
                RefreshSession.family_id == family_id
            )
        ).scalars().all()

        assert len(family_sessions) == 2

        assert all(
            session.revoked_at is not None
            for session in family_sessions
        )

        assert all(
            session.expires_at == original_expiry
            for session in family_sessions
        )

        original = next(
            session
            for session in family_sessions
            if session.token_hash == hash_refresh_token(
                initial_tokens.refresh_token
            )
        )

        assert original.used_at is not None

        # Even the replacement token must now be rejected.

        with pytest.raises(InvalidRefreshTokenError):

            refresh_user_tokens(
                db,
                RefreshRequest(
                    refresh_token=(
                        successful_tokens.refresh_token
                    )
                )
            )

        # Another login family must remain usable.

        independent_rotated = refresh_user_tokens(
            db,
            RefreshRequest(
                refresh_token=(
                    independent_tokens.refresh_token
                )
            )
        )

        assert decode_access_token(
            independent_rotated.access_token
        ) == user_id

    # Concurrent logout and refresh

def test_concurrent_logout_and_refresh(
    test_engine,
    concurrent_test_email
):

    email = concurrent_test_email
    password = "ExamplePassword123"

    # Create committed test records.

    with create_session(test_engine) as db:

        user = register_user(
            db,
            RegisterRequest(
                full_name="Concurrent Logout User",
                email=email,
                password=password
            )
        )

        user_id = user.id

        login_request = LoginRequest(
            email=email,
            password=password
        )

        initial_tokens = login_user(
            db,
            login_request
        )

        independent_tokens = login_user(
            db,
            login_request
        )

        original_session = db.execute(
            select(RefreshSession).where(
                RefreshSession.token_hash
                == hash_refresh_token(
                    initial_tokens.refresh_token
                )
            )
        ).scalar_one()

        family_id = original_session.family_id

    barrier = Barrier(2, timeout=15)

    def refresh_worker():

        with create_session(test_engine) as db:

            configure_transaction(db)

            barrier.wait()

            try:

                tokens = refresh_user_tokens(
                    db,
                    RefreshRequest(
                        refresh_token=(
                            initial_tokens.refresh_token
                        )
                    )
                )

                return "refreshed", tokens

            except InvalidRefreshTokenError:

                return "rejected", None

    def logout_worker():

        with create_session(test_engine) as db:

            configure_transaction(db)

            barrier.wait()

            logout_user(
                db,
                LogoutRequest(
                    refresh_token=(
                        initial_tokens.refresh_token
                    )
                )
            )

            return "logged_out"

    with ThreadPoolExecutor(max_workers=2) as executor:

        refresh_future = executor.submit(
            refresh_worker
        )

        logout_future = executor.submit(
            logout_worker
        )

        refresh_status, replacement_tokens = (
            refresh_future.result(timeout=30)
        )

        logout_status = logout_future.result(
            timeout=30
        )

    assert logout_status == "logged_out"

    assert refresh_status in {
        "refreshed",
        "rejected"
    }

    # Verify final committed database state.

    with create_session(test_engine) as db:

        sessions = db.execute(
            select(RefreshSession).where(
                RefreshSession.user_id == user_id,
                RefreshSession.family_id == family_id
            )
        ).scalars().all()

        expected_count = (
            2 if refresh_status == "refreshed" else 1
        )

        assert len(sessions) == expected_count

        assert all(
            session.revoked_at is not None
            for session in sessions
        )

        # Original token must be rejected.

        with pytest.raises(InvalidRefreshTokenError):

            refresh_user_tokens(
                db,
                RefreshRequest(
                    refresh_token=(
                        initial_tokens.refresh_token
                    )
                )
            )

        # Replacement token, if created, must
        # also be rejected.

        if replacement_tokens is not None:

            with pytest.raises(InvalidRefreshTokenError):

                refresh_user_tokens(
                    db,
                    RefreshRequest(
                        refresh_token=(
                            replacement_tokens.refresh_token
                        )
                    )
                )

        # Independent login session remains usable.

        independent_rotated = refresh_user_tokens(
            db,
            RefreshRequest(
                refresh_token=(
                    independent_tokens.refresh_token
                )
            )
        )

        assert decode_access_token(
            independent_rotated.access_token
        ) == user_id
