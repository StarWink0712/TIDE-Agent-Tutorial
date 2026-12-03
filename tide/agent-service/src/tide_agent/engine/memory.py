"""Reload editable memory at each turn while retaining framework prompt handling."""

# 学习入口：第 04 章。历史消息由 checkpointer 保存，长期偏好由这个文件加载。
# /memories/AGENTS.md 经 factory.py 映射到本机文件，可跨对话共享、由用户编辑。
# 当前实现是读取 Markdown，并没有向量数据库或语义检索链路。

from deepagents.backends.protocol import BackendProtocol
from deepagents.middleware.filesystem import FilesystemState
from deepagents.middleware.memory import MemoryMiddleware, MemoryState
from langchain.agents.middleware import AgentMiddleware
from langgraph.runtime import Runtime


class RefreshingMemory(AgentMiddleware[FilesystemState, None]):
    def __init__(self, backend: BackendProtocol) -> None:
        self.reader: MemoryMiddleware[None] = MemoryMiddleware(
            backend=backend, sources=["/memories/AGENTS.md"]
        )

    async def abefore_agent(
        self, state: FilesystemState, runtime: Runtime[None]
    ) -> dict[str, object] | None:
        # 每轮重新交给框架 MemoryMiddleware 读取，避免用户改完记忆后，
        # 后续任务还沿用上一轮状态中的旧内容；如何加入模型提示仍由框架处理。
        update = await self.reader.abefore_agent(
            MemoryState(messages=state["messages"]), runtime, {}
        )
        return {"memory_contents": update["memory_contents"]} if update else None
