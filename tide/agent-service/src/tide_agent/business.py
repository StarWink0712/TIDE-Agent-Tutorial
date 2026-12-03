"""Read-only HTTP bridge; model arguments cannot choose an endpoint or credentials."""

# 学习入口：第 02、03 章。Agent 工具不直接创建 TqApi，而是通过此客户端调用业务 API。
# 路径由已注册的工具代码固定，端口和令牌由本地启动流程传入。
# “只能读什么”还会在业务服务校验；仅在客户端自称只读不能替代服务端权限检查。

import httpx
from langchain_core.tools import ToolException
from pydantic import JsonValue, RootModel


class BusinessResult(RootModel[JsonValue]):
    pass


class BusinessClient:
    def __init__(self, port: int | None, token: str) -> None:
        self.port = port
        self.token = token

    async def read(self, path: str, params: dict[str, str | int]) -> JsonValue:
        return await self.request("GET", path, params=params)

    async def query(self, path: str, body: dict[str, JsonValue]) -> JsonValue:
        # POST 在这里用于带结构化参数的研究查询；HTTP 动词不自动代表交易写操作。
        return await self.request("POST", path, body=body)

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, str | int] | None = None,
        body: dict[str, JsonValue] | None = None,
    ) -> JsonValue:
        if self.port is None:
            raise ToolException("业务服务未连接，请通过 tide start 启动。")
        async with httpx.AsyncClient(
            base_url=f"http://127.0.0.1:{self.port}",
            headers={"Authorization": f"Bearer {self.token}"},
            timeout=120 if path == "history/range" else 30,
            trust_env=False,
        ) as client:
            try:
                response = await client.request(
                    method, f"/api/v1/{path}", params=params, json=body
                )
            except httpx.HTTPError:
                raise ToolException("业务服务连接失败。") from None
        if not response.is_success:
            if response.status_code in {401, 403}:
                raise ToolException("业务读取未授权，请重新启动本地服务。")
            value = response.json()
            message = value.get("error", {}).get("message", "行情读取失败。")
            raise ToolException(str(message))
        return BusinessResult.model_validate(response.json()).root
