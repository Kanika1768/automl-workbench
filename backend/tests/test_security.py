import pytest

from app.core.security import (
    hash_password,
    verify_password
)


@pytest.fixture(scope="module")
def sample_password():
    return "Example@123"


@pytest.fixture(scope="module")
def sample_hash(sample_password):
    return hash_password(sample_password)


def test_password_hash_generation(
    sample_password,
    sample_hash
):
    assert sample_hash != sample_password
    assert sample_hash.startswith("$argon2id$")


def test_password_hash_fits_database_column(sample_hash):
    assert len(sample_hash) <= 255


def test_correct_password_verification(
    sample_password,
    sample_hash
):
    assert verify_password(
        sample_password,
        sample_hash
    ) is True


def test_incorrect_password_verification(sample_hash):
    assert verify_password(
        "IncorrectPassword123",
        sample_hash
    ) is False


def test_password_hash_uses_random_salt(
    sample_password,
    sample_hash
):
    second_hash = hash_password(sample_password)

    assert sample_hash != second_hash
    assert verify_password(sample_password, second_hash)


@pytest.mark.parametrize(
    "invalid_hash",
    [
        "",
        "invalid-hash",
        "$argon2id$invalid"
    ]
)
def test_invalid_hash_rejected(
    sample_password,
    invalid_hash
):
    assert verify_password(
        sample_password,
        invalid_hash
    ) is False


def test_unicode_password():
    password = "SecurePassword🔒123"
    hashed_password = hash_password(password)

    assert verify_password(password, hashed_password)


def test_password_whitespace_preserved():
    password = " Example@123 "
    hashed_password = hash_password(password)

    assert verify_password(password, hashed_password)
    assert not verify_password(
        password.strip(),
        hashed_password
    )