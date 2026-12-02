from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.cookies import (
    CSRF_COOKIE,
    REFRESH_COOKIE,
    clear_auth_cookies,
    set_auth_cookies,
    set_csrf_cookie,
    verify_csrf,
)
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.response import ERROR_RESPONSES, ApiResponse, success_response
from app.core.security import generate_opaque_token
from app.models import User
from app.schemas.auth import (
    CsrfData,
    LoginRequest,
    RegisterRequest,
    SessionData,
    UserOut,
)
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["Auth"], responses=ERROR_RESPONSES)


def _user_agent(request: Request) -> str | None:
    return request.headers.get("user-agent")


@router.post("/register", response_model=ApiResponse[UserOut], status_code=201)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    user = auth_service.register_user(db, data)
    return success_response(
        UserOut.model_validate(user), "User registered successfully", 201
    )


@router.post("/login", response_model=ApiResponse[SessionData])
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)):
    user = auth_service.authenticate_user(db, data)
    access, refresh = auth_service.start_session(db, user, _user_agent(request))
    csrf_token = generate_opaque_token()
    data = SessionData(user=UserOut.model_validate(user), csrf_token=csrf_token)
    response = success_response(data, "Login successful")
    set_auth_cookies(response, access, refresh, csrf_token)
    return response


@router.post(
    "/refresh",
    response_model=ApiResponse[SessionData],
    dependencies=[Depends(verify_csrf)],
)
def refresh(request: Request, db: Session = Depends(get_db)):
    user, access, new_refresh = auth_service.rotate_refresh_token(
        db, request.cookies.get(REFRESH_COOKIE), _user_agent(request)
    )
    csrf_token = generate_opaque_token()
    data = SessionData(user=UserOut.model_validate(user), csrf_token=csrf_token)
    response = success_response(data, "Token refreshed")
    set_auth_cookies(response, access, new_refresh, csrf_token)
    return response


@router.post(
    "/logout", response_model=ApiResponse[None], dependencies=[Depends(verify_csrf)]
)
def logout(request: Request, db: Session = Depends(get_db)):
    auth_service.revoke_session(db, request.cookies.get(REFRESH_COOKIE))
    response = success_response(None, "Logged out successfully")
    clear_auth_cookies(response)
    return response


@router.post("/logout-all", response_model=ApiResponse[None])
def logout_all(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    auth_service.revoke_all_sessions(db, current_user)
    response = success_response(None, "Logged out from all devices")
    clear_auth_cookies(response)
    return response


@router.get("/csrf", response_model=ApiResponse[CsrfData])
def csrf(request: Request):
    """Return the CSRF token (creating the cookie if needed) for the frontend."""
    token = request.cookies.get(CSRF_COOKIE) or generate_opaque_token()
    response = success_response(CsrfData(csrf_token=token), "CSRF token issued")
    set_csrf_cookie(response, token)
    return response


@router.get("/me", response_model=ApiResponse[UserOut])
def me(current_user: User = Depends(get_current_user)):
    return success_response(
        UserOut.model_validate(current_user), "Profile fetched successfully"
    )
