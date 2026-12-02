import secrets

from fastapi import Request, Response

from app.core.config import settings
from app.core.exceptions import ForbiddenError
from app.core.security import generate_opaque_token

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"
CSRF_COOKIE = "csrf_token"
CSRF_HEADER = "X-CSRF-Token"

REFRESH_COOKIE_PATH = "/api/v1/auth"

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _cookie_args() -> dict:
    return {
        "secure": settings.COOKIE_SECURE,
        "samesite": settings.COOKIE_SAMESITE,
        "domain": settings.COOKIE_DOMAIN,
    }


def set_auth_cookies(
    response: Response, access_token: str, refresh_token: str, csrf_token: str
) -> None:
    """Set the HttpOnly access/refresh cookies and the CSRF cookie."""
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
        httponly=True,
        **_cookie_args(),
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        **_cookie_args(),
    )
    set_csrf_cookie(response, csrf_token)


def set_csrf_cookie(response: Response, token: str | None = None) -> str:
    token = token or generate_opaque_token()
    response.set_cookie(
        CSRF_COOKIE,
        token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/",
        httponly=False,
        **_cookie_args(),
    )
    return token


def clear_auth_cookies(response: Response) -> None:
    args = {"secure": settings.COOKIE_SECURE, "domain": settings.COOKIE_DOMAIN}
    response.delete_cookie(
        ACCESS_COOKIE,
        path="/",
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
        **args,
    )
    response.delete_cookie(
        REFRESH_COOKIE,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
        **args,
    )
    response.delete_cookie(
        CSRF_COOKIE, path="/", samesite=settings.COOKIE_SAMESITE, **args
    )


def verify_csrf(request: Request) -> None:
    """CSRF check for cookie-authenticated, state-changing requests.

    1. If an Origin header is present it must be an allowed client origin.
    2. The X-CSRF-Token header must equal the csrf_token cookie (double submit).
    """
    origin = request.headers.get("origin")
    if origin and origin not in settings.CLIENT_URLS:
        raise ForbiddenError("Origin not allowed", "CSRF_FAILED")

    cookie = request.cookies.get(CSRF_COOKIE)
    header = request.headers.get(CSRF_HEADER)
    if not cookie or not header or not secrets.compare_digest(cookie, header):
        raise ForbiddenError("CSRF token missing or invalid", "CSRF_FAILED")


def verify_csrf_if_unsafe(request: Request) -> None:
    if request.method not in SAFE_METHODS:
        verify_csrf(request)
