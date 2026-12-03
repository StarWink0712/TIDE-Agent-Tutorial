"""Assemble HTTP routes, local access and packaged frontend assets."""

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from importlib.resources import files
from pathlib import Path

from fastapi import FastAPI, Request
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import FileResponse, Response

from tide_business import __version__
from tide_business.api.agent import router as agent_router
from tide_business.api.errors import ApiErrorResponse, error_response, register_errors
from tide_business.api.system import router as system_router
from tide_business.modules.alerts.router import router as alerts_router
from tide_business.modules.analytics.router import router as analytics_router
from tide_business.modules.data_connection.router import router as data_router
from tide_business.modules.history.router import router as history_router
from tide_business.modules.instruments.router import router as instruments_router
from tide_business.modules.market.router import router as market_router
from tide_business.modules.preferences.router import router as preferences_router
from tide_business.modules.research.router import router as research_router
from tide_business.runtime.lifecycle import BusinessRuntime, lifespan
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def create_app(
    settings: Settings | None = None,
    paths: AppPaths | None = None,
    access: LocalAccess | None = None,
    web_dir: Path | None = None,
) -> FastAPI:
    """Create an isolated app; resource initialization happens during lifespan."""
    runtime = BusinessRuntime(
        paths or AppPaths.resolve(), settings or Settings(), access or LocalAccess()
    )

    @asynccontextmanager
    async def application_lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with lifespan(runtime, app):
            yield

    app = FastAPI(
        title="TIDE Business API",
        version=__version__,
        lifespan=application_lifespan,
        responses={
            status: {"model": ApiErrorResponse}
            for status in (401, 403, 404, 409, 422, 500, 503, 504)
        },
    )
    app.state.runtime = runtime
    register_errors(app)

    @app.middleware("http")
    async def local_access(
        request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        request.state.request_id = uuid.uuid4().hex
        allowed_hosts = {
            f"127.0.0.1:{runtime.settings.port}",
            f"localhost:{runtime.settings.port}",
        }
        if request.headers.get("host") not in allowed_hosts:
            return error_response(request, 403, "INVALID_HOST", "请求地址无效。")
        origin = request.headers.get("origin")
        if origin is not None and origin not in runtime.settings.allowed_origins:
            return error_response(request, 403, "INVALID_ORIGIN", "请求来源无效。")
        launcher = runtime.access.is_launcher(
            request.headers.get("X-Tide-Launcher", "")
        )
        path = request.url.path
        protected = path.startswith("/api") or path in {
            "/openapi.json",
            "/docs",
            "/redoc",
        }
        bootstrap = path in {"/api/v1/session", "/api/v1/session/launch"}
        agent_read = (
            origin is None
            and runtime.agent is not None
            and runtime.agent.permits_read(
                request.method, path, request.headers.get("authorization", "")
            )
        )
        if (
            request.method not in {"GET", "HEAD", "OPTIONS"}
            and not origin
            and not launcher
            and not agent_read
        ):
            return error_response(request, 403, "INVALID_ORIGIN", "缺少请求来源。")
        if (
            protected
            and not bootstrap
            and not agent_read
            and not runtime.access.authenticated(
                request.cookies.get(runtime.access.cookie_name)
            )
        ):
            return error_response(
                request, 401, "AUTH_REQUIRED", "请通过本地启动入口打开 TIDE。"
            )
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/healthz", include_in_schema=False)
    async def health() -> dict[str, str]:
        return {"status": "alive"}

    app.include_router(system_router)
    app.include_router(agent_router)
    app.include_router(data_router)
    app.include_router(instruments_router)
    app.include_router(market_router)
    app.include_router(history_router)
    app.include_router(preferences_router)
    app.include_router(research_router)
    app.include_router(analytics_router)
    app.include_router(alerts_router)
    assets = (web_dir or Path(str(files("tide_business") / "web"))).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    async def frontend(path: str, request: Request) -> Response:
        if path == "api" or path.startswith(("api/", "ws/")):
            return error_response(request, 404, "NOT_FOUND", "接口不存在。")
        candidate = (assets / path).resolve()
        if not candidate.is_relative_to(assets):
            return error_response(request, 404, "NOT_FOUND", "文件不存在。")
        if candidate.is_file():
            return FileResponse(candidate)
        page = path.split("/", 1)[0] in {
            "",
            "market",
            "trade",
            "accounts",
            "assistant",
            "settings",
        }
        if not page or path.startswith("assets/"):
            return error_response(request, 404, "NOT_FOUND", "文件不存在。")
        index = assets / "index.html"
        if index.is_file():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return error_response(request, 503, "UI_NOT_BUILT", "前端尚未构建。")

    return app
