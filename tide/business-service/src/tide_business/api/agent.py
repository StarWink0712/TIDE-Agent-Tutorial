"""Same-origin forwarding for the owned Agent process."""

# 学习入口：第 02 章。前端 localAgent.ts 只认识 /api/v1/agent 这个同源入口。
# 这里去掉 agent 前缀，附加服务端持有的临时令牌，再转发给独立 Agent 进程。
# ROUTES 限定可转发的方法和路径，不是浏览器能随意指定目标地址的通用代理。

import re
from collections.abc import AsyncIterator

import httpx
from fastapi import APIRouter, Request
from starlette.responses import Response, StreamingResponse

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError

router = APIRouter(prefix="/api/v1/agent", tags=["agent"])
ROUTES = {
    "GET": r"(?:status|models|history|queue|skills|memory|tools|tasks/[\w.-]+(?:/events)?|conversations/[\w.-]+/(?:contents/[\w.-]+|files(?:/content)?))",
    "PUT": r"(?:memory|tools|(?:models|skills)/[\w.-]+|conversations/[\w.-]+/contents/[\w.-]+)",
    "POST": r"(?:queue|skills/(?:official|import)|models/[\w.-]+/(?:check|default)|tasks(?:/[\w.-]+/(?:stop|decisions))?|conversations/[\w.-]+/(?:files|queue))",
    "PATCH": r"conversations/[\w.-]+",
    "DELETE": r"(?:conversations|skills)/[\w.-]+",
}


@router.api_route("/{path:path}", methods=list(ROUTES), include_in_schema=False)
async def forward(path: str, request: Request, runtime: RuntimeDependency) -> Response:
    if not re.fullmatch(ROUTES[request.method], path):
        raise BusinessError("NOT_FOUND", "Agent 接口不存在。", 404)
    worker = runtime.agent
    if worker is None or not worker.ready:
        raise BusinessError("AGENT_UNAVAILABLE", "Agent 服务未连接。")
    limit = 1_000_000
    if path == "skills/import":
        limit = 2_000_000
    elif re.fullmatch(r"conversations/[\w.-]+/files", path):
        limit = 6_800_000
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            raise BusinessError("VALIDATION_ERROR", "请求内容过大。", 413)
    client = httpx.AsyncClient(timeout=httpx.Timeout(30, connect=2), trust_env=False)
    url = f"{worker.origin}/api/v1/{path}"
    try:
        response = await client.send(
            client.build_request(
                request.method,
                url,
                params=request.query_params,
                content=bytes(body),
                headers={
                    "Authorization": f"Bearer {worker.token}",
                    "Content-Type": "application/json",
                },
            ),
            stream=True,
        )
    except httpx.HTTPError:
        await client.aclose()
        raise BusinessError("AGENT_UNAVAILABLE", "无法连接 Agent 服务。") from None
    if response.headers.get("content-type", "").startswith("text/event-stream"):

        # 回答是增量事件，不能 await 整个响应再交给浏览器，否则页面会等到最后才显示。
        # finally 负责释放上游连接；关闭这条连接不等于调用 Agent 的 stop 接口。

        async def stream() -> AsyncIterator[bytes]:
            try:
                async for chunk in response.aiter_bytes():
                    yield chunk
            finally:
                await response.aclose()
                await client.aclose()

        return StreamingResponse(
            stream(),
            status_code=response.status_code,
            media_type="text/event-stream",
            headers={"X-Accel-Buffering": "no"},
        )
    try:
        return Response(
            await response.aread(),
            status_code=response.status_code,
            media_type="application/json",
        )
    finally:
        await response.aclose()
        await client.aclose()
