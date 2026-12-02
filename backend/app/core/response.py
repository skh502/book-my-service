import math
from typing import Any

from fastapi import Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel

MAX_LIMIT = 100


class ApiResponse[T](BaseModel):
    success: bool = True
    message: str
    data: T


class PaginatedResponse[T](BaseModel):
    success: bool = True
    message: str
    data: list[T]
    page: int
    limit: int
    total: int
    total_pages: int


class ErrorDetail(BaseModel):
    code: str
    details: Any = None


class ErrorResponse(BaseModel):
    success: bool = False
    message: str
    error: ErrorDetail


# Common error responses to document in Swagger
ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": ErrorResponse, "description": "Unauthorized"},
    403: {"model": ErrorResponse, "description": "Forbidden"},
    404: {"model": ErrorResponse, "description": "Not found"},
    409: {"model": ErrorResponse, "description": "Conflict"},
    422: {"model": ErrorResponse, "description": "Validation error"},
}


def success_response(
    data: Any = None, message: str = "Success", status_code: int = 200
) -> JSONResponse:
    body = {"success": True, "message": message, "data": jsonable_encoder(data)}
    return JSONResponse(status_code=status_code, content=body)


def paginated_response(
    items: list[Any], page: int, limit: int, total: int, message: str = "Success"
) -> JSONResponse:
    body = {
        "success": True,
        "message": message,
        "data": jsonable_encoder(items),
        "page": page,
        "limit": limit,
        "total": total,
        "total_pages": math.ceil(total / limit) if limit else 0,
    }
    return JSONResponse(status_code=200, content=body)


def error_response(
    status_code: int, message: str, code: str, details: Any = None
) -> JSONResponse:
    body = {
        "success": False,
        "message": message,
        "error": {"code": code, "details": jsonable_encoder(details)},
    }
    return JSONResponse(status_code=status_code, content=body)


class PaginationParams:
    def __init__(
        self,
        page: int = Query(1, ge=1),
        limit: int = Query(10, ge=1, le=MAX_LIMIT),
    ):
        self.page = page
        self.limit = limit

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.limit
