"""Local service readiness and browser session bootstrap."""

from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from tide_business import __version__
from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError

router = APIRouter(prefix="/api/v1", tags=["system"])


class SystemStatus(BaseModel):
    version: str
    api_version: Literal["v1"] = "v1"
    status: Literal["ready"] = "ready"
    storage: Literal["ready"] = "ready"
    schema_revision: str


class SessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=32, max_length=128)


class BootstrapResponse(BaseModel):
    token: str


@router.get("/system/status", operation_id="get_system_status")
def system_status(runtime: RuntimeDependency) -> SystemStatus:
    storage = runtime.storage
    if storage is None or storage.revision is None:
        raise BusinessError("NOT_READY", "本地业务服务尚未就绪。")
    with storage.engine.connect() as connection:
        connection.exec_driver_sql("SELECT 1")
    return SystemStatus(version=__version__, schema_revision=storage.revision)


@router.post("/session", status_code=204, operation_id="create_local_session")
def create_session(
    body: SessionRequest, response: Response, runtime: RuntimeDependency
) -> None:
    session = runtime.access.exchange(body.token)
    if session is None:
        raise BusinessError("AUTH_REQUIRED", "启动链接已失效，请重新打开 TIDE。", 401)
    response.set_cookie(
        runtime.access.cookie_name,
        session,
        httponly=True,
        samesite="strict",
        max_age=12 * 60 * 60,
        path="/",
    )
    response.headers["Cache-Control"] = "no-store"


@router.post(
    "/session/launch", operation_id="create_browser_launch", include_in_schema=False
)
def create_launch(request: Request, runtime: RuntimeDependency) -> BootstrapResponse:
    if not runtime.access.is_launcher(request.headers.get("X-Tide-Launcher", "")):
        raise BusinessError("AUTH_REQUIRED", "无法打开本地会话。", 401)
    return BootstrapResponse(token=runtime.access.issue_bootstrap())
