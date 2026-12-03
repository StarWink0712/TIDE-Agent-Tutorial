"""Private HTTP shell; the public browser entry remains the business service."""

# 学习入口：第 02 章。浏览器先访问业务服务，业务网关再带临时令牌访问这里。
# Agent 端口不作为另一个网页入口：检查 loopback Host、拒绝 Origin、校验服务令牌。
# lifespan 管资源生命周期，api/ 管接口，tasks.py 管任务，不在 app.py 混写执行逻辑。

import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import JSONResponse, Response

from tide_agent import __version__
from tide_agent.api.conversations import router as conversations_router
from tide_agent.api.memory import router as memory_router
from tide_agent.api.system import router
from tide_agent.api.tools import router as tools_router
from tide_agent.engine.models import create_model
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.tasks import ModelFactory

logger = logging.getLogger(__name__)


def create_app(
    paths: AgentPaths | None = None,
    settings: Settings | None = None,
    model_factory: ModelFactory = create_model,
) -> FastAPI:
    runtime = AgentRuntime(
        paths or AgentPaths.resolve(), settings or Settings(), model_factory
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with runtime.open():
            yield

    app = FastAPI(
        title="TIDE Agent API",
        version=__version__,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )
    app.state.runtime = runtime

    @app.exception_handler(AgentError)
    async def agent_error(request: Request, error: AgentError) -> JSONResponse:
        return JSONResponse(
            {"error": {"code": error.code, "message": error.message}},
            status_code=error.status,
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_request(
        request: Request, error: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            {"error": {"code": "VALIDATION_ERROR", "message": "请求参数无效。"}},
            status_code=422,
        )

    @app.middleware("http")
    async def internal_access(
        request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        request_id = secrets.token_hex(16)

        def error(status: int, code: str, message: str) -> JSONResponse:
            return JSONResponse(
                status_code=status,
                content={
                    "error": {"code": code, "message": message},
                    "request_id": request_id,
                },
            )

        if request.headers.get("host") != f"127.0.0.1:{runtime.settings.port}":
            return error(403, "INVALID_HOST", "请求地址无效。")
        # The worker is server-to-server only; browsers use the main Web entry.
        if request.headers.get("origin") is not None:
            return error(403, "INVALID_ORIGIN", "请通过本地 Web 入口访问。")
        if request.url.path != "/healthz":
            token = request.headers.get("authorization", "")
            if not secrets.compare_digest(token, f"Bearer {runtime.token}"):
                return error(401, "AUTH_REQUIRED", "本地服务认证失败。")
        try:
            response = await call_next(request)
        except Exception as failure:
            logger.error(
                "agent_request_failed request=%s error_type=%s",
                request_id,
                type(failure).__name__,
            )
            response = error(500, "UNAVAILABLE", "Agent 处理失败。")
        response.headers["X-Request-ID"] = request_id
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/healthz", include_in_schema=False)
    async def health() -> dict[str, str]:
        return {"status": "alive"}

    app.include_router(router)
    app.include_router(conversations_router)
    app.include_router(memory_router)
    app.include_router(tools_router)
    return app
