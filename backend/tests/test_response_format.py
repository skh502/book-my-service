import json

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.exceptions import AppError, register_exception_handlers
from app.core.response import paginated_response, success_response


def test_success_shape():
    res = success_response({"a": 1}, "Done", 201)
    assert res.status_code == 201
    assert json.loads(res.body) == {
        "success": True,
        "message": "Done",
        "data": {"a": 1},
    }


def test_pagination_calculation():
    body = json.loads(paginated_response([1, 2], 1, 10, 42, "Fetched").body)
    assert body["total_pages"] == 5
    assert (body["page"], body["limit"], body["total"]) == (1, 10, 42)
    assert body["data"] == [1, 2]
    assert json.loads(paginated_response([], 1, 10, 0).body)["total_pages"] == 0


def test_error_shape(client):
    res = client.post(
        "/api/v1/auth/login", json={"email": "no@test.com", "password": "x"}
    )
    body = res.json()
    assert body["success"] is False
    assert set(body) == {"success", "message", "error"}
    assert set(body["error"]) == {"code", "details"}


def test_validation_error_shape(client):
    res = client.post("/api/v1/auth/login", json={"email": "bad"})
    assert res.status_code == 422
    body = res.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    for item in body["error"]["details"]:
        assert set(item) == {"field", "message"}


def test_unknown_route(client):
    res = client.get("/api/v1/does-not-exist")
    assert res.status_code == 404
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "NOT_FOUND"


def test_app_error_and_unexpected_error_hide_internals():
    app = FastAPI()
    register_exception_handlers(app)

    @app.get("/conflict")
    def conflict():
        raise AppError(409, "Nope", "SOME_CODE", {"x": 1})

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret internal detail")

    c = TestClient(app, raise_server_exceptions=False)
    res = c.get("/conflict")
    assert res.status_code == 409
    assert res.json()["error"] == {"code": "SOME_CODE", "details": {"x": 1}}

    res = c.get("/boom")
    assert res.status_code == 500
    assert "secret" not in res.text
    assert res.json()["success"] is False
