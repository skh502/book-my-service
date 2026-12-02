from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import Depends
from sqlalchemy import select

from app.core.config import settings
from app.core.dependencies import get_current_admin, get_current_user
from app.main import app
from app.models import RefreshToken
from tests.conftest import ADMIN_PASSWORD, CUSTOMER_PASSWORD, login_as

API = "/api/v1/auth"
REGISTER = f"{API}/register"
LOGIN = f"{API}/login"
REFRESH = f"{API}/refresh"
LOGOUT = f"{API}/logout"
LOGOUT_ALL = f"{API}/logout-all"
ME = f"{API}/me"

VALID = {"name": "Jane", "email": "jane@example.com", "password": "password123"}


def make_access_token(user, **overrides):
    payload = {
        "sub": str(user.id),
        "role": user.role.value,
        "type": "access",
        "exp": datetime.now(UTC) + timedelta(minutes=5),
        **overrides,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def set_cookie_headers(res):
    return [v for k, v in res.headers.multi_items() if k.lower() == "set-cookie"]


# ---------- Register ----------
def test_register_success(client):
    res = client.post(REGISTER, json=VALID)
    assert res.status_code == 201
    body = res.json()
    assert body["success"] is True
    assert body["data"]["email"] == "jane@example.com"
    assert body["data"]["name"] == "Jane"
    assert "id" in body["data"]


def test_register_duplicate_email(client):
    client.post(REGISTER, json=VALID)
    res = client.post(REGISTER, json=VALID)
    assert res.status_code == 409
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "EMAIL_ALREADY_EXISTS"


@pytest.mark.parametrize(
    "payload,field",
    [
        ({**VALID, "email": "not-an-email"}, "email"),
        ({**VALID, "password": "short"}, "password"),
        ({"email": "a@b.com", "password": "password123"}, "name"),
    ],
)
def test_register_validation_error(client, payload, field):
    res = client.post(REGISTER, json=payload)
    assert res.status_code == 422
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert field in [d["field"] for d in body["error"]["details"]]


def test_register_response_has_no_password(client):
    res = client.post(REGISTER, json=VALID)
    text = res.text.lower()
    assert "password" not in text
    assert "$2b$" not in text


def test_register_ignores_role_field(client):
    res = client.post(REGISTER, json={**VALID, "role": "ADMIN"})
    assert res.status_code == 201
    assert res.json()["data"]["role"] == "CUSTOMER"


# ---------- Login ----------
def test_login_success_sets_httponly_cookies(client, customer_user):
    res = client.post(
        LOGIN, json={"email": customer_user.email, "password": CUSTOMER_PASSWORD}
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["user"]["email"] == customer_user.email
    assert data["csrf_token"]
    # Tokens are never in the body
    assert "access_token" not in res.text
    assert "refresh_token" not in res.text
    assert "password" not in res.text.lower()

    cookies = {c.split("=", 1)[0]: c for c in set_cookie_headers(res)}
    assert set(cookies) == {"access_token", "refresh_token", "csrf_token"}
    for name in ("access_token", "refresh_token"):
        assert "HttpOnly" in cookies[name]
        assert "SameSite=lax" in cookies[name]
    assert "HttpOnly" not in cookies["csrf_token"]
    assert "Path=/api/v1/auth" in cookies["refresh_token"]


def test_login_cookie_secure_flag(client, customer_user, monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_SECURE", True)
    res = client.post(
        LOGIN, json={"email": customer_user.email, "password": CUSTOMER_PASSWORD}
    )
    assert all("Secure" in c for c in set_cookie_headers(res))


def test_login_wrong_password(client, customer_user):
    res = client.post(LOGIN, json={"email": customer_user.email, "password": "wrong"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "INVALID_CREDENTIALS"
    assert not set_cookie_headers(res)


def test_login_unknown_email(client, customer_user):
    wrong_pw = client.post(
        LOGIN, json={"email": customer_user.email, "password": "wrong"}
    )
    unknown = client.post(LOGIN, json={"email": "nobody@test.com", "password": "x"})
    assert unknown.status_code == 401
    assert unknown.json()["error"]["code"] == "INVALID_CREDENTIALS"
    assert unknown.json()["message"] == wrong_pw.json()["message"]


def test_login_inactive_user(client, db, customer_user):
    customer_user.is_active = False
    db.commit()
    res = client.post(
        LOGIN, json={"email": customer_user.email, "password": CUSTOMER_PASSWORD}
    )
    assert res.status_code == 401


def test_refresh_token_stored_hashed(client, db, customer_user, customer_auth):
    raw = client.cookies.get("refresh_token")
    rows = db.scalars(select(RefreshToken)).all()
    assert len(rows) == 1
    assert rows[0].token_hash != raw
    assert raw not in (rows[0].token_hash, rows[0].family_id)


# ---------- Token and roles ----------
def test_me_with_valid_cookie(client, customer_user, customer_auth):
    res = client.get(ME)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["id"] == customer_user.id
    assert data["email"] == customer_user.email
    assert data["role"] == "CUSTOMER"
    assert "created_at" in data
    assert "password" not in res.text.lower()


def test_me_works_for_admin(client, admin_auth):
    res = client.get(ME)
    assert res.status_code == 200
    assert res.json()["data"]["role"] == "ADMIN"


def test_me_without_token(client):
    res = client.get(ME)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "INVALID_TOKEN"


def test_me_ignores_bearer_header(client, customer_user):
    token = make_access_token(customer_user)
    res = client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


def test_me_with_invalid_token(client):
    client.cookies.set("access_token", "garbage")
    res = client.get(ME)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "INVALID_TOKEN"


def test_me_with_expired_token(client, customer_user):
    expired = make_access_token(
        customer_user, exp=datetime.now(UTC) - timedelta(minutes=1)
    )
    client.cookies.set("access_token", expired)
    res = client.get(ME)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_me_rejects_token_of_wrong_type(client, customer_user):
    client.cookies.set("access_token", make_access_token(customer_user, type="other"))
    assert client.get(ME).status_code == 401


def test_me_with_inactive_user(client, db, customer_user, customer_auth):
    customer_user.is_active = False
    db.commit()
    assert client.get(ME).status_code == 401


@pytest.fixture()
def test_routes():
    @app.get("/test-only/admin")
    def admin_only(user=Depends(get_current_admin)):
        return {"ok": True}

    @app.post("/test-only/write")
    def write(user=Depends(get_current_user)):
        return {"ok": True}

    yield
    app.router.routes[:] = [
        r
        for r in app.router.routes
        if not getattr(r, "path", "").startswith("/test-only/")
    ]


def test_customer_forbidden_on_admin_route(client, test_routes, customer_auth):
    res = client.get("/test-only/admin")
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_admin_allowed_on_admin_route(client, test_routes, admin_auth):
    assert client.get("/test-only/admin").status_code == 200


# ---------- CSRF ----------
def test_unsafe_request_without_csrf_header_is_rejected(
    client, test_routes, customer_auth
):
    res = client.post("/test-only/write")
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "CSRF_FAILED"


def test_unsafe_request_with_wrong_csrf_header_is_rejected(
    client, test_routes, customer_auth
):
    res = client.post("/test-only/write", headers={"X-CSRF-Token": "wrong"})
    assert res.status_code == 403


def test_unsafe_request_with_valid_csrf_header(client, test_routes, customer_auth):
    assert client.post("/test-only/write", headers=customer_auth).status_code == 200


def test_csrf_rejects_foreign_origin(client, test_routes, customer_auth):
    res = client.post(
        "/test-only/write", headers={**customer_auth, "Origin": "https://evil.example"}
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "CSRF_FAILED"


def test_csrf_endpoint_returns_token_matching_cookie(client):
    res = client.get(f"{API}/csrf")
    assert res.status_code == 200
    assert res.json()["data"]["csrf_token"] == client.cookies.get("csrf_token")


# ---------- Refresh and rotation ----------
def test_refresh_rotates_tokens(client, db, customer_auth):
    old_refresh = client.cookies.get("refresh_token")
    res = client.post(REFRESH, headers=customer_auth)
    assert res.status_code == 200
    assert res.json()["data"]["user"]["role"] == "CUSTOMER"
    new_refresh = client.cookies.get("refresh_token")
    assert new_refresh and new_refresh != old_refresh
    assert client.get(ME).status_code == 200

    rows = db.scalars(select(RefreshToken).order_by(RefreshToken.id)).all()
    assert len(rows) == 2
    assert rows[0].revoked_at is not None
    assert rows[1].revoked_at is None
    assert rows[0].family_id == rows[1].family_id


def test_refresh_requires_csrf(client, customer_auth):
    res = client.post(REFRESH)
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "CSRF_FAILED"


def test_refresh_without_cookie(client):
    csrf = client.get(f"{API}/csrf").json()["data"]["csrf_token"]
    res = client.post(REFRESH, headers={"X-CSRF-Token": csrf})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"


def test_refresh_with_unknown_token(client):
    csrf = client.get(f"{API}/csrf").json()["data"]["csrf_token"]
    client.cookies.set("refresh_token", "not-a-real-token", path=f"{API}")
    res = client.post(REFRESH, headers={"X-CSRF-Token": csrf})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"


def test_refresh_token_reuse_revokes_whole_session(client, db, customer_auth):
    stolen = client.cookies.get("refresh_token")
    res = client.post(REFRESH, headers=customer_auth)
    new_csrf = {"X-CSRF-Token": res.json()["data"]["csrf_token"]}

    # Attacker replays the old (already rotated) token
    client.cookies.set("refresh_token", stolen, path=API)
    res = client.post(REFRESH, headers=new_csrf)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # The legitimate newer token in the same family is now revoked too
    assert all(t.revoked_at is not None for t in db.scalars(select(RefreshToken)))


def test_expired_refresh_token(client, db, customer_auth):
    row = db.scalars(select(RefreshToken)).one()
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    res = client.post(REFRESH, headers=customer_auth)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "REFRESH_TOKEN_EXPIRED"


def test_refresh_for_inactive_user(client, db, customer_user, customer_auth):
    customer_user.is_active = False
    db.commit()
    res = client.post(REFRESH, headers=customer_auth)
    assert res.status_code == 401
    assert all(t.revoked_at is not None for t in db.scalars(select(RefreshToken)))


# ---------- Logout ----------
def test_logout_revokes_refresh_token_and_clears_cookies(client, db, customer_auth):
    refresh_value = client.cookies.get("refresh_token")
    res = client.post(LOGOUT, headers=customer_auth)
    assert res.status_code == 200
    assert res.json()["success"] is True
    assert all("Max-Age=0" in c for c in set_cookie_headers(res))
    assert db.scalars(select(RefreshToken)).one().revoked_at is not None

    # The old refresh token can no longer be used
    csrf = client.get(f"{API}/csrf").json()["data"]["csrf_token"]
    client.cookies.set("refresh_token", refresh_value, path=API)
    res = client.post(REFRESH, headers={"X-CSRF-Token": csrf})
    assert res.status_code == 401


def test_logout_requires_csrf(client, customer_auth):
    assert client.post(LOGOUT).status_code == 403


def test_logout_all_revokes_every_session(client, db, customer_user, customer_auth):
    login_as(client, customer_user.email, CUSTOMER_PASSWORD)  # second session
    headers = {"X-CSRF-Token": client.cookies.get("csrf_token")}
    res = client.post(LOGOUT_ALL, headers=headers)
    assert res.status_code == 200
    tokens = db.scalars(select(RefreshToken)).all()
    assert len(tokens) == 2
    assert all(t.revoked_at is not None for t in tokens)


def test_logout_all_requires_login(client):
    assert client.post(LOGOUT_ALL).status_code == 401


def test_admin_can_login_and_refresh(client, admin_user):
    headers = login_as(client, admin_user.email, ADMIN_PASSWORD)
    assert client.post(REFRESH, headers=headers).status_code == 200
