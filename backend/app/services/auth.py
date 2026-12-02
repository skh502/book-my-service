import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppError, ConflictError, UnauthorizedError
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models import RefreshToken, User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest

logger = logging.getLogger(__name__)

# Hash used to keep login timing similar when the email is unknown
_DUMMY_HASH = hash_password("dummy-password")


def register_user(db: Session, data: RegisterRequest) -> User:
    exists = db.scalar(select(User.id).where(User.email == data.email))
    if exists:
        logger.warning("Registration rejected: email already registered")
        raise ConflictError("Email already registered", "EMAIL_ALREADY_EXISTS")

    user = User(
        name=data.name,
        email=data.email,
        hashed_password=hash_password(data.password),
        role=UserRole.CUSTOMER,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError("Email already registered", "EMAIL_ALREADY_EXISTS")
    db.refresh(user)
    logger.info("User registered: id=%s", user.id)
    return user


def authenticate_user(db: Session, data: LoginRequest) -> User:
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None:
        verify_password(data.password, _DUMMY_HASH)
    if user is None or not verify_password(data.password, user.hashed_password):
        logger.warning("Login failed: invalid credentials")
        raise UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS")
    if not user.is_active:
        logger.warning("Login failed: inactive user id=%s", user.id)
        raise AppError(401, "Account is inactive", "ACCOUNT_INACTIVE")

    logger.info("Login success: id=%s", user.id)
    return user


def _new_refresh_token(
    db: Session, user: User, family_id: str, user_agent: str | None
) -> str:
    raw = generate_opaque_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(raw),
            family_id=family_id,
            expires_at=datetime.now(UTC)
            + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            user_agent=(user_agent or None) and user_agent[:255],
        )
    )
    return raw


def start_session(db: Session, user: User, user_agent: str | None) -> tuple[str, str]:
    """New login session: returns (access_token, refresh_token)."""
    refresh = _new_refresh_token(db, user, str(uuid.uuid4()), user_agent)
    db.commit()
    return create_access_token(user.id, user.role), refresh


def _revoke_family(db: Session, family_id: str) -> None:
    now = datetime.now(UTC)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )


def rotate_refresh_token(
    db: Session, raw_token: str | None, user_agent: str | None
) -> tuple[User, str, str]:
    """Exchange a valid refresh token for a new access + refresh token pair.

    The presented token is revoked (single use). Presenting an already-revoked
    token means it was stolen or replayed, so the whole session family is revoked.
    """
    if not raw_token:
        raise UnauthorizedError("Refresh token missing", "INVALID_REFRESH_TOKEN")

    token = db.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(raw_token))
        .with_for_update()
    )
    if token is None:
        logger.warning("Refresh rejected: unknown token")
        raise UnauthorizedError("Invalid refresh token", "INVALID_REFRESH_TOKEN")

    if token.revoked_at is not None:
        logger.warning(
            "Refresh token reuse detected: user id=%s, revoking session",
            token.user_id,
        )
        _revoke_family(db, token.family_id)
        db.commit()
        raise UnauthorizedError("Refresh token reused", "REFRESH_TOKEN_REUSED")

    if token.expires_at <= datetime.now(UTC):
        token.revoked_at = datetime.now(UTC)
        db.commit()
        raise UnauthorizedError("Refresh token expired", "REFRESH_TOKEN_EXPIRED")

    user = db.get(User, token.user_id)
    if user is None or not user.is_active:
        _revoke_family(db, token.family_id)
        db.commit()
        raise UnauthorizedError("User not found or inactive", "INVALID_REFRESH_TOKEN")

    token.revoked_at = datetime.now(UTC)
    new_raw = _new_refresh_token(db, user, token.family_id, user_agent)
    db.commit()
    logger.info("Refresh token rotated: user id=%s", user.id)
    return user, create_access_token(user.id, user.role), new_raw


def revoke_session(db: Session, raw_token: str | None) -> None:
    """Logout: revoke the whole session family of the given refresh token."""
    if not raw_token:
        return
    token = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_token))
    )
    if token is None:
        return
    _revoke_family(db, token.family_id)
    db.commit()
    logger.info("Session revoked: user id=%s", token.user_id)


def revoke_all_sessions(db: Session, user: User) -> None:
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    db.commit()
    logger.info("All sessions revoked: user id=%s", user.id)
