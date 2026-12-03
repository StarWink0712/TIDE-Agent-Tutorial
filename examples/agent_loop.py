"""Trace TIDE's real Agent builder with scripted model messages and a local tool."""

import asyncio
import json
import tempfile
from pathlib import Path

from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.tools import tool
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command
from langsmith import tracing_context
from tide_agent.engine.factory import build_agent
from tide_agent.engine.models import ModelBinding
from tide_agent.runtime.paths import AgentPaths


class ScriptedModel(FakeMessagesListChatModel):
    model_name: str = "tide:tutorial"

    def bind_tools(self, tools, **kwargs):
        return self


async def run_example(decision: str = "approve") -> dict[str, object]:
    if decision not in {"approve", "reject"}:
        raise ValueError("Decision must be approve or reject")
    calls: list[str] = []

    @tool
    def lookup_contract(query: str) -> str:
        """Look up a contract in the tutorial fixture, not in a live market."""
        calls.append(query)
        return json.dumps({"symbol": "DEMO.copper", "source": "tutorial-fixture"})

    model = ScriptedModel(
        responses=[
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "lookup_contract",
                        "args": {"query": "copper"},
                        "id": "lookup-1",
                    }
                ],
            ),
            AIMessage(content="Tutorial turn finished."),
        ],
        profile={"max_input_tokens": 32_000},
    )
    binding = ModelBinding(chat=model, profile_key="tide:tutorial")
    config = {"configurable": {"thread_id": "tutorial-1"}, "recursion_limit": 20}
    with tempfile.TemporaryDirectory(prefix="tide-agent-tutorial-") as directory:
        paths = AgentPaths.resolve(Path(directory))
        paths.ensure()
        async with AsyncSqliteSaver.from_conn_string(str(paths.database)) as saver:
            await saver.setup()
            with tracing_context(enabled=False):
                graph = build_agent(binding, paths, saver, tools=[lookup_contract])
                pending = await graph.ainvoke(
                    {"messages": [HumanMessage(content="Look up copper.")]}, config
                )
                calls_before_decision = len(calls)
                completed = await graph.ainvoke(
                    Command(resume={"decisions": [{"type": decision}]}), config
                )
                checkpoint = await graph.aget_state(config)
            return {
                "interrupted": bool(pending.get("__interrupt__")),
                "calls_before_decision": calls_before_decision,
                "decision": decision,
                "calls_after_decision": len(calls),
                "message_roles": [message.type for message in completed["messages"]],
                "tool_results": [
                    message.content
                    for message in completed["messages"]
                    if message.type == "tool"
                ],
                "final_text": completed["messages"][-1].content,
                "checkpoint_saved": bool(
                    checkpoint.config["configurable"].get("checkpoint_id")
                ),
            }


if __name__ == "__main__":
    print(json.dumps(asyncio.run(run_example()), ensure_ascii=False, indent=2))
