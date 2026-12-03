"""Application tools bound to one conversation, with no arbitrary HTTP or code execution."""

# 学习入口：第 03、07 章；上游 tasks.py，下游 business.py 或 TaskService.publish_content。
# @tool 把函数签名、类型和 docstring 变成模型能理解的工具说明。
# 本学习版用 # 注释解释设计，保留原 docstring，避免改变模型实际看到的提示。

from typing import TYPE_CHECKING, Annotated, Literal
from uuid import uuid4

from langchain_core.tools import BaseTool, InjectedToolCallId, ToolException, tool
from pydantic import Field, JsonValue

from tide_agent.analysis_tools import analysis_tools
from tide_agent.content_schemas import ContentBody, ContentInput, Watchboard
from tide_agent.errors import AgentError
from tide_agent.schemas import TaskRecord

if TYPE_CHECKING:
    from tide_agent.tasks import TaskService


def research_tools(service: "TaskService", task: TaskRecord) -> list[BaseTool]:
    # 闭包的作用：工具函数记住当前对话。模型可以填 symbol，却不能填另一个
    # conversation_id 来读取别人的内容，也拿不到 BusinessClient 内部的访问令牌。
    conversation_id = task.request.conversation_id

    # 创建看板通常先走这一步：把“螺纹钢主力”转换成目录里的真实标识。
    # CONT 持续跟踪主力映射，FUTURE 固定具体月份；不能靠模型猜当前主力月份。
    @tool
    async def search_contracts(
        query: Annotated[str, Field(max_length=100)],
        instrument_class: Literal["FUTURE", "CONT", "INDEX"] = "CONT",
        limit: Annotated[int, Field(ge=1, le=50)] = 20,
    ) -> JsonValue:
        """按中文名、品种代码或合约代码查合约。主力跟踪用 CONT，月份合约用 FUTURE。
        CONT 的 symbol 用于持续跟踪主力，underlying_symbol 是当前实际月份。
        名称无结果可用短名称或品种代码重查，不推测合约 ID。
        """
        return await service.business.read(
            "instruments",
            {"q": query, "instrument_class": instrument_class, "limit": limit},
        )

    @tool
    async def get_quotes(
        symbols: Annotated[list[str], Field(min_length=1, max_length=16)],
    ) -> JsonValue:
        """读取指定合约的最新报价快照，保留来源时间、缺失值和等待状态。"""
        return await service.business.read(
            "market/quotes", {"symbols": ",".join(symbols)}
        )

    @tool
    async def get_bars(
        symbol: Annotated[str, Field(min_length=1, max_length=128)],
        period: Literal["1m", "5m", "15m", "1h", "1d", "1w", "1mo", "1y"] = "1d",
        limit: Annotated[int, Field(ge=1, le=300)] = 100,
    ) -> JsonValue:
        """读取合约 K 线窗口。周期依次为分钟、小时、日、周、月、年；不是完整交易日分时。"""
        return await service.business.read(
            "history/bars", {"symbol": symbol, "period": period, "limit": limit}
        )

    @tool
    async def read_content(id: str, revision: int | None = None) -> JsonValue:
        """读取当前对话的看板、文档或代码。revision 不填时读取最新版本。"""
        try:
            item = await service.store.content(conversation_id, id)
        except AgentError as error:
            raise ToolException(error.message) from None
        version = (
            item.versions[-1]
            if revision is None
            else next((v for v in item.versions if v.revision == revision), None)
        )
        if version is None:
            raise ToolException("内容版本不存在。")
        return {"id": id, **version.model_dump(mode="json")}

    # 这里的 body 是有类型约束的内容，不是任意 HTML/JS。
    # 看板只描述合约、列和周期；前端 ContentPane 再用已有组件订阅行情并绘图。
    # 工具调用 id 由框架注入，用来去重；不是让模型自己生成一个“去重密码”。
    @tool
    async def publish_content(
        title: Annotated[str, Field(min_length=1, max_length=80)],
        body: ContentBody,
        tool_call_id: Annotated[str, InjectedToolCallId],
        content_id: str | None = None,
        expected_revision: Annotated[int, Field(ge=0)] = 0,
    ) -> JsonValue:
        """在对话右侧创建或修订看板、Markdown 文档或代码文件。正文不会作为程序执行。
        新建时不传 content_id，expected_revision=0。修改时传已有 ID 和最新版本号。
        watchboard.symbols 必须来自 search_contracts；主力跟踪保留 CONT 的 symbol。
        watchboard.columns 只支持 last/bid/ask/change/position；period 为 1分钟 或 日K。
        看板只存布局，不写报价。成功后用户直接在右侧查看，无需复制代码。
        """
        if content_id is None and expected_revision != 0:
            raise ToolException("新建内容的 expected_revision 必须为 0。")
        if content_id is not None and expected_revision == 0:
            raise ToolException("修改内容请先读取最新版本号。")
        if isinstance(body, Watchboard):
            for symbol in body.symbols:
                await service.business.read("instruments/detail", {"symbol": symbol})
        try:
            item = await service.publish_content(
                task,
                content_id or str(uuid4()),
                ContentInput(
                    title=title, body=body, expected_revision=expected_revision
                ),
                f"{task.request.id}:{tool_call_id}",
            )
        except AgentError as error:
            raise ToolException(error.message) from None
        latest = item.versions[-1]
        return {
            "id": item.id,
            "revision": latest.revision,
            "title": latest.title,
            "kind": latest.body.kind,
        }

    result = [search_contracts, get_quotes, get_bars, read_content, publish_content, *analysis_tools(service.business)]
    # ToolException 会作为失败的工具结果交回模型，让它知道此次查询没成功。
    # 这与吞掉异常后返回 [] 不同，后者容易让模型误判为“确实没有合约”。
    for item in result:
        item.handle_tool_error = True
    return result
