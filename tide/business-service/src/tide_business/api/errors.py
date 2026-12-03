"""Stable HTTP errors without echoing untrusted request values."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from tide_business.errors import BusinessError

logger = logging.getLogger(__name__)


class ValidationIssue(BaseModel):
    field: list[str | int]
    type: str
    message: str


class ApiFailure(BaseModel):
    code: str
    message: str
    details: list[ValidationIssue] | None = None


class ApiErrorResponse(BaseModel):
    error: ApiFailure
    request_id: str | None = None


def error_response(
    request: Request,
    status: int,
    code: str,
    message: str,
    details: list[ValidationIssue] | None = None,
) -> JSONResponse:
    return JSONResponse(
        ApiErrorResponse(
            error=ApiFailure(code=code, message=message, details=details),
            request_id=getattr(request.state, "request_id", None),
        ).model_dump(exclude_none=True),
        status_code=status,
    )


def register_errors(app: FastAPI) -> None:
    @app.exception_handler(BusinessError)
    async def business_error(request: Request, exc: BusinessError) -> JSONResponse:
        return error_response(request, exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = [
            ValidationIssue(
                field=list(error["loc"]),
                type=error["type"],
                message=error["msg"],
            )
            for error in exc.errors()
        ]
        return error_response(
            request, 422, "VALIDATION_ERROR", "请求参数无效。", details
        )

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        return error_response(
            request, exc.status_code, f"HTTP_{exc.status_code}", str(exc.detail)
        )

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "request_failed request_id=%s error_type=%s",
            getattr(request.state, "request_id", ""),
            type(exc).__name__,
            exc_info=True,
        )
        return error_response(request, 500, "INTERNAL_ERROR", "服务处理失败。")
