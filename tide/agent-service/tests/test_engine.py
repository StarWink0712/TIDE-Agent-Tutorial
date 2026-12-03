from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, HumanMessage
from langchain_mcp_adapters.tools import load_mcp_tools
from langgraph.types import Command
from mcp.server.fastmcp import FastMCP
from mcp.shared.memory import create_connected_server_and_client_session
from pydantic import Field

from tide_agent.engine.factory import build_agent
from tide_agent.engine.models import ModelBinding
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings


class OfflineModel(FakeMessagesListChatModel):
    # 框架层测试用可预测模型。预设工具请求，记录真正送入模型的消息，
    # 用于观察中断、记忆与上下文压缩；不把厂商网络可用性混进机制测试。
    model_name: str = "tide:offline"
    offered_tools: list[str] = Field(default_factory=list)
    seen_messages: list[list] = Field(default_factory=list)

    def bind_tools(self, tools, **kwargs):
        self.offered_tools = [tool.name for tool in tools]
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.seen_messages.append(messages)
        return super()._generate(messages, stop, run_manager, **kwargs)


def binding(*responses, max_input_tokens=32_000):
    model = OfflineModel(
        responses=list(responses), profile={"max_input_tokens": max_input_tokens}
    )
    return ModelBinding(chat=model, profile_key="tide:offline")


def thread(name):
    return {"configurable": {"thread_id": name}, "recursion_limit": 20}


async def test_mcp_tool_interrupt_survives_restart_and_runs_only_after_approval(
    tmp_path,
):
    server = FastMCP("offline-research")
    calls = []

    @server.tool()
    async def lookup(symbol: str) -> str:
        """Read a test contract, without an external data connection."""
        calls.append(symbol)
        return f"contract:{symbol}"

    paths = AgentPaths.resolve(tmp_path)
    config = thread("research-1")
    async with create_connected_server_and_client_session(server) as session:
        tools = await load_mcp_tools(session)
        first = binding(
            AIMessage(
                content="",
                tool_calls=[
                    {"name": "lookup", "args": {"symbol": "SHFE.rb2705"}, "id": "c1"}
                ],
            )
        )
        async with AgentRuntime(paths, Settings()).open() as runtime:
            graph = build_agent(first, paths, runtime.checkpointer, tools=tools)
            result = await graph.ainvoke(
                {"messages": [HumanMessage(content="查螺纹主力")]}, config
            )
            assert result["__interrupt__"]
            assert calls == []
            assert "execute" not in first.chat.offered_tools
            assert "task" not in first.chat.offered_tools
        second = binding(AIMessage(content="已读取合约。"))
        async with AgentRuntime(paths, Settings()).open() as runtime:
            graph = build_agent(second, paths, runtime.checkpointer, tools=tools)
            state = await graph.aget_state(config)
            assert state.next
            result = await graph.ainvoke(
                Command(resume={"decisions": [{"type": "approve"}]}), config
            )
            assert calls == ["SHFE.rb2705"]
            assert result["messages"][-1].content == "已读取合约。"
            assert any(
                message.type == "tool" and "SHFE.rb2705" in str(message.content)
                for message in result["messages"]
            )
            await graph.ainvoke(
                {"messages": [HumanMessage(content="继续这个问题")]}, config
            )
            assert any(
                message.content == "查螺纹主力"
                for message in second.chat.seen_messages[-1]
            )
            await graph.ainvoke(
                {"messages": [HumanMessage(content="一个独立的问题")]}, thread("other")
            )
            assert all(
                message.content != "查螺纹主力"
                for message in second.chat.seen_messages[-1]
            )
    assert paths.database.exists()
    assert not paths.control_file.exists()


async def test_memory_write_approval_and_cross_thread_loading(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    preference = "用户偏好：图表使用日线。"
    first = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "write_file",
                    "args": {"file_path": "/memories/AGENTS.md", "content": preference},
                    "id": "memory-1",
                }
            ],
        ),
        AIMessage(content="已保存。"),
    )
    config = thread("remember")
    async with AgentRuntime(paths, Settings()).open() as runtime:
        graph = build_agent(first, paths, runtime.checkpointer)
        result = await graph.ainvoke(
            {"messages": [HumanMessage(content="记住我喜欢日线图")]}, config
        )
        assert result["__interrupt__"]
        assert not (paths.memories / "AGENTS.md").exists()
        await graph.ainvoke(
            Command(resume={"decisions": [{"type": "approve"}]}), config
        )
    assert (paths.memories / "AGENTS.md").read_text() == preference
    second = binding(AIMessage(content="按日线查看。"))
    async with AgentRuntime(paths, Settings()).open() as runtime:
        graph = build_agent(second, paths, runtime.checkpointer)
        await graph.ainvoke(
            {"messages": [HumanMessage(content="我平时用什么周期？")]}, thread("new")
        )
    assert preference in str(second.chat.seen_messages[-1][0].content)


async def test_rejected_tool_does_not_write_memory(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "write_file",
                    "args": {"file_path": "/memories/AGENTS.md", "content": "不应保存"},
                    "id": "rejected",
                }
            ],
        ),
        AIMessage(content="未保存。"),
    )
    async with AgentRuntime(paths, Settings()).open() as runtime:
        graph = build_agent(model, paths, runtime.checkpointer)
        config = thread("reject")
        await graph.ainvoke({"messages": [HumanMessage(content="提出偏好")]}, config)
        await graph.ainvoke(
            Command(resume={"decisions": [{"type": "reject", "message": "不保存"}]}),
            config,
        )
    assert not (paths.memories / "AGENTS.md").exists()


async def test_framework_compresses_context_and_checkpoints_offloaded_history(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    model = binding(
        AIMessage(content="用户讨论了多个合约，需继续比较。"),
        AIMessage(content="继续比较。"),
        max_input_tokens=8192,
    )
    messages = []
    for index in range(12):
        messages.extend(
            [
                HumanMessage(content=f"研究问题 {index} " + "market " * 600),
                AIMessage(content=f"历史回复 {index} " + "analysis " * 600),
            ]
        )
    messages.append(HumanMessage(content="继续比较"))
    async with AgentRuntime(paths, Settings()).open() as runtime:
        graph = build_agent(model, paths, runtime.checkpointer)
        await graph.ainvoke({"messages": messages}, thread("long"))
        state = await graph.aget_state(thread("long"))
        summary = state.values["_summarization_event"]
        assert summary["file_path"] in state.values["files"]
        assert "多个合约" in str(summary["summary_message"].content)
        assert len(model.chat.seen_messages[-1]) < len(messages)


async def test_host_files_are_not_exposed_as_virtual_scratch_files(tmp_path):
    private = tmp_path / "outside.txt"
    private.write_text("host-private-data")
    paths = AgentPaths.resolve(tmp_path / "data")
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "read_file",
                    "args": {"file_path": str(private)},
                    "id": "host-read",
                }
            ],
        ),
        AIMessage(content="无法读取。"),
    )
    async with AgentRuntime(paths, Settings()).open() as runtime:
        graph = build_agent(model, paths, runtime.checkpointer)
        result = await graph.ainvoke(
            {"messages": [HumanMessage(content="尝试访问未挂载的文件")]},
            thread("paths"),
        )
    assert "host-private-data" not in str(result["messages"])
    assert private.read_text() == "host-private-data"
