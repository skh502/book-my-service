import logging
from collections.abc import Callable

import jwt
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.cookies import ACCESS_COOKIE, verify_csrf_if_unsafe
from app.core.database import get_db
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.models import User, UserRole

logger = logging.getLogger(__name__)


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise UnauthorizedError("Not authenticated", "INVALID_TOKEN")
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Token has expired", "TOKEN_EXPIRED")
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise UnauthorizedError("Invalid token", "INVALID_TOKEN")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("User not found or inactive", "INVALID_TOKEN")

    verify_csrf_if_unsafe(request)
    return user


def require_role(*roles: UserRole) -> Callable[[User], User]:
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            logger.warning("Forbidden access: user id=%s role=%s", user.id, user.role)
            raise ForbiddenError("You do not have permission to perform this action")
        return user

    return checker


get_current_admin = require_role(UserRole.ADMIN)
