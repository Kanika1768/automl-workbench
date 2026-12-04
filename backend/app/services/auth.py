from uuid import UUID
from sqlalchemy import update
from datetime import datetime, timezone
from functools import lru_cache
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings

from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    generate_refresh_token,
    hash_refresh_token,
    get_refresh_token_expiry
)
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    LogoutRequest,
    TokenResponse
)

from app.models import User, RefreshSession

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    TokenResponse
)

# Authentication service exceptions

class EmailAlreadyRegisteredError(Exception):
    """Raised when an email address is already registered."""

    pass


# User registration

def register_user(
    db: Session,
    request: RegisterRequest
) -> User:
    """Register a new user with a securely hashed password."""

    # Check whether the email is already registered

    existing_user = db.execute(
        select(User).where(
            User.email == request.email
        )
    ).scalar_one_or_none()

    if existing_user is not None:
        raise EmailAlreadyRegisteredError(
            "Email address is already registered."
        )

    # Hash the password before storing it

    hashed_password = hash_password(
        request.password.get_secret_value()
    )

    # Create the user database object

    user = User(
        full_name=request.full_name,
        email=request.email,
        hashed_password=hashed_password,
        is_active=True
    )

    # Persist the user inside a database transaction

    try:
        db.add(user)

        db.flush()

        db.refresh(user)

        db.commit()

    except IntegrityError as exc:
        db.rollback()

        sqlstate = getattr(
            exc.orig,
            "sqlstate",
            None
        )

        constraint_name = getattr(
            getattr(exc.orig, "diag", None),
            "constraint_name",
            None
        )

        if (
            sqlstate == "23505"
            and constraint_name == "users_email_key"
        ):
            raise EmailAlreadyRegisteredError(
                "Email address is already registered."
            ) from None

        raise

    except Exception:
        db.rollback()
        raise

    return user

# Login service exceptions

class InvalidCredentialsError(Exception):
    """Raised when authentication credentials are invalid."""

    pass


# Dummy password hash

@lru_cache(maxsize=1)
def get_dummy_password_hash() -> str:
    """Generate a reusable hash for nonexistent-user verification."""

    return hash_password(generate_refresh_token())


# User login

def login_user(
    db: Session,
    request: LoginRequest
) -> TokenResponse:
    """Authenticate a user and create a new refresh session."""

    try:
        # Retrieve and lock the user record

        user = db.execute(
            select(User)
            .where(User.email == request.email)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        plain_password = request.password.get_secret_value()

        # Verify a dummy hash if the user does not exist

        if user is None:
            verify_password(
                plain_password,
                get_dummy_password_hash()
            )

            raise InvalidCredentialsError(
                "Invalid email or password."
            )

        # Verify the supplied password

        password_valid = verify_password(
            plain_password,
            user.hashed_password
        )

        # Reject incorrect passwords and inactive accounts

        if not password_valid or not user.is_active:
            raise InvalidCredentialsError(
                "Invalid email or password."
            )

        # Generate authentication tokens

        access_token = create_access_token(user.id)

        refresh_token = generate_refresh_token()

        refresh_token_hash = hash_refresh_token(
            refresh_token
        )

        # Create a new login session

        now = datetime.now(timezone.utc)

        refresh_session = RefreshSession(
            user_id=user.id,
            family_id=uuid4(),
            token_hash=refresh_token_hash,
            created_at=now,
            expires_at=get_refresh_token_expiry()
        )

        db.add(refresh_session)

        db.flush()

        # Prepare the response before committing

        response = TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=(
                get_settings().access_token_expire_minutes
                * 60
            )
        )

        # Persist the login session

        db.commit()

        return response

    except Exception:
        db.rollback()
        raise

# Refresh token exceptions

class InvalidRefreshTokenError(Exception):
    """Raised when a refresh token cannot be accepted."""

    pass


# Session family revocation

def revoke_session_family(
    db: Session,
    user_id: UUID,
    family_id: UUID,
    revoked_at: datetime
) -> None:
    """Mark all unrevoked tokens in a session family as revoked."""

    db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user_id,
            RefreshSession.family_id == family_id,
            RefreshSession.revoked_at.is_(None)
        )
        .values(revoked_at=revoked_at)
    )


# Refresh token rotation

def refresh_user_tokens(
    db: Session,
    request: RefreshRequest
) -> TokenResponse:
    """Rotate a refresh token and issue a new token pair."""

    token_hash = hash_refresh_token(
        request.refresh_token
    )

    try:
        # Identify the owner of the supplied refresh token

        user_id = db.execute(
            select(RefreshSession.user_id)
            .where(
                RefreshSession.token_hash == token_hash
            )
        ).scalar_one_or_none()

        if user_id is None:
            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        # Lock the user row before modifying sessions

        user = db.execute(
            select(User)
            .where(User.id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if user is None:
            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        # Re-read the refresh session after obtaining the lock

        refresh_session = db.execute(
            select(RefreshSession)
            .where(
                RefreshSession.token_hash == token_hash,
                RefreshSession.user_id == user_id
            )
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if refresh_session is None:
            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        now = datetime.now(timezone.utc)

        # Reject expired or revoked sessions

        if (
            refresh_session.revoked_at is not None
            or refresh_session.expires_at <= now
        ):
            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        # Detect reuse of a previously consumed token

        if refresh_session.used_at is not None:

            revoke_session_family(
                db=db,
                user_id=user.id,
                family_id=refresh_session.family_id,
                revoked_at=now
            )

            # Persist revocation before rejecting the request

            db.commit()

            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        # Reject inactive accounts

        if not user.is_active:
            raise InvalidRefreshTokenError(
                "Invalid refresh token."
            )

        # Generate a new token pair

        new_access_token = create_access_token(user.id)

        new_refresh_token = generate_refresh_token()

        # Consume the existing refresh token

        refresh_session.used_at = now

        db.flush()

        # Create the replacement refresh session

        replacement_session = RefreshSession(
            user_id=user.id,
            family_id=refresh_session.family_id,
            token_hash=hash_refresh_token(
                new_refresh_token
            ),
            created_at=now,
            expires_at=refresh_session.expires_at
        )

        db.add(replacement_session)

        db.flush()

        # Prepare the response

        response = TokenResponse(
            access_token=new_access_token,
            refresh_token=new_refresh_token,
            expires_in=(
                get_settings().access_token_expire_minutes
                * 60
            )
        )

        # Commit the rotation atomically

        db.commit()

        return response

    except Exception:
        db.rollback()
        raise

# User logout and session revocation

def logout_user(
    db: Session,
    request: LogoutRequest
) -> None:
    """Revoke the refresh session family associated
    with the supplied token.

    Logout is idempotent. Unknown and previously
    revoked tokens do not produce authentication errors.
    """

    token_hash = hash_refresh_token(
        request.refresh_token
    )

    try:
        # Identify the owner of the refresh token.

        user_id = db.execute(
            select(RefreshSession.user_id)
            .where(
                RefreshSession.token_hash == token_hash
            )
        ).scalar_one_or_none()

        # Unknown token: nothing needs to be revoked.

        if user_id is None:
            db.rollback()
            return

        # Lock the user row to coordinate with
        # login and refresh token rotation.

        user = db.execute(
            select(User)
            .where(User.id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if user is None:
            db.rollback()
            return

        # Re-read the session after acquiring the lock.

        refresh_session = db.execute(
            select(RefreshSession)
            .where(
                RefreshSession.token_hash == token_hash,
                RefreshSession.user_id == user_id
            )
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if refresh_session is None:
            db.rollback()
            return

        # Revoke the complete session family.

        revoke_session_family(
            db=db,
            user_id=user_id,
            family_id=refresh_session.family_id,
            revoked_at=datetime.now(timezone.utc)
        )

        # Persist the revocation.

        db.commit()

    except Exception:
        db.rollback()
        raise