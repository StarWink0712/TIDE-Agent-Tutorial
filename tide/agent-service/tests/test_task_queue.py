import asyncio

import pytest
from langchain_core.messages import AIMessage

from tests.test_engine import binding
from tests.test_tasks import configured, request
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.schemas import ConversationPatch, QueueControl


async def until(predicate):
    async with asyncio.timeout(10):
        while not predicate():
            await asyncio.sleep(0.01)


async def control(service, action, item_id=None):
    await service.queue.control(
        "conversation-1",
        QueueControl(
            expected_revision=service.conversations["conversation-1"].queue_revision,
            action=action,
            item_id=item_id,
        ),
    )


async def test_background_tools_and_fifo_continue_without_browser(tmp_path):
    # 第 06 章配套：不创建浏览器订阅，仍要自动批准内置工具并按顺序跑完队列。
    # 这验证“执行归服务端管理”，而不是靠页面每次收到事件后再点一下继续。
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {"name": "calculate", "id": "calc", "args": {"expression": "12*3"}}
            ],
        ),
        AIMessage(content="第一轮36"),
        AIMessage(content="第二轮"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime, background=True)
        first = await service.start(request())
        await service.queue.enqueue(request("task-2", "接着分析"), False)
        await until(
            lambda: (
                service.tasks.get("task-2")
                and service.tasks["task-2"].status == "completed"
            )
        )
        assert first.status == "completed"
        assert service.tasks["task-2"].base_checkpoint is not None
        assert any(
            message.content == "第一个问题" for message in model.chat.seen_messages[-1]
        )
        assert any(
            e.type == "call-result" and "36" in e.data["output"] for e in first.events
        )
        assert not service.conversations["conversation-1"].queue


async def test_queue_controls_idempotency_and_snapshot_revalidation(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = await configured(runtime, background=True)
        await service.ensure_conversation("conversation-1", "研究")
        await control(service, "pause")
        for id in ["a", "b", "c"]:
            await service.queue.enqueue(request(id), False)
        await service.queue.enqueue(request("a"), False)
        assert len(service.conversations["conversation-1"].queue) == 3
        with pytest.raises(AgentError, match="标识"):
            await service.queue.enqueue(request("a", "不同问题"), False)
        with pytest.raises(AgentError, match="待发送"):
            await service.start(request("a"))
        await control(service, "up", "c")
        await control(service, "remove", "b")
        current = service.conversations["conversation-1"]
        assert [item.request.id for item in current.queue] == ["a", "c"]
        with pytest.raises(AgentError, match="已变化"):
            await service.queue.control(
                current.id, QueueControl(expected_revision=0, action="resume")
            )
        with pytest.raises(AgentError, match="停止"):
            await service.delete_conversation(current.id)
        provider = await service.providers.get("deepseek")
        provider.revision += 1
        await service.store.save_provider(provider)
        await control(service, "resume")
        await until(lambda: service.conversations[current.id].queue_paused)
        assert "模型配置已变化" in service.conversations[current.id].queue_reason
        assert not service.tasks


async def test_stop_pauses_and_interrupt_runs_before_pending_messages(tmp_path):
    model = binding(AIMessage(content="回答"))
    model.chat.sleep = 0.15
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime, background=True)
        first = await service.start(request())
        await until(lambda: first.status == "running")
        await service.queue.enqueue(request("later", "稍后"), False)
        await service.stop(first.request.id)
        assert first.status == "stopped"
        assert service.conversations["conversation-1"].queue_paused
        await control(service, "resume")
        await until(
            lambda: (
                service.tasks.get("later")
                and service.tasks["later"].status == "running"
            )
        )
        await service.queue.enqueue(request("last", "最后"), False)
        await service.queue.enqueue(request("steer", "立即调整"), True)
        await until(
            lambda: (
                service.tasks.get("last")
                and service.tasks["last"].status == "completed"
            )
        )
        assert list(service.tasks) == ["task-1", "later", "steer", "last"]
        assert service.tasks["later"].status == "stopped"
        assert service.tasks["steer"].status == "completed"


async def test_pending_queue_and_metadata_survive_restart(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    runtime = AgentRuntime(paths, Settings())
    async with runtime.open():
        service = await configured(runtime, background=True)
        await service.ensure_conversation("conversation-1", "研究")
        await control(service, "pause")
        await service.queue.enqueue(request("pending"), False)
        await service.update_conversation(
            "conversation-1", ConversationPatch(title="改名", archived=False)
        )
    async with runtime.open():
        conversation = runtime.tasks.conversations["conversation-1"]
        assert conversation.title == "改名"
        assert conversation.queue_paused
        assert conversation.queue[0].request == request("pending")
        assert "offline-key" not in conversation.model_dump_json()


async def test_new_explicit_turn_does_not_inherit_an_empty_paused_queue(tmp_path):
    model = binding(AIMessage(content="继续"))
    model.chat.sleep = 0.1
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime, background=True)
        first = await service.start(request())
        await until(lambda: first.status == "running")
        await service.stop(first.request.id)
        await service.start(request("new-turn"))
        await service.queue.enqueue(request("next"), False)
        await until(
            lambda: (
                service.tasks.get("next")
                and service.tasks["next"].status == "completed"
            )
        )
        assert not service.conversations["conversation-1"].queue_paused


async def test_restart_marks_inflight_failed_and_pauses_its_successors(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = await configured(runtime)
        conversation = await service.ensure_conversation("conversation-1", "研究")
        interrupted = await service.prepare(request("interrupted"), conversation)
        interrupted.status = "running"
        await service.store.save_task(interrupted)
        conversation.queue_after_task_id = interrupted.request.id
        conversation.queue = [await service.prepare(request("successor"), conversation)]
        await service.store.save_conversation(conversation)
    async with runtime.open():
        service = runtime.tasks
        await until(lambda: service.conversations["conversation-1"].queue_paused)
        assert service.tasks["interrupted"].status == "failed"
        assert service.tasks["interrupted"].events[-1].data["error"] == "DISCONNECTED"
        assert (
            service.conversations["conversation-1"].queue[0].request.id == "successor"
        )


async def test_queue_dispatch_rolls_back_and_retains_message(tmp_path, monkeypatch):
    # 人为制造派发事务失败，检查队列消息仍在且没有半个新任务。
    # 这是验证 dispatch_task 事务用途的直接方式，比只测试正常出队更有解释力。
    runtime = AgentRuntime(
        AgentPaths.resolve(tmp_path),
        Settings(),
        lambda *_: binding(AIMessage(content="ok")),
    )
    async with runtime.open():
        service = await configured(runtime, background=True)
        original = service.store.connection.execute

        async def fail():
            raise RuntimeError("injected disk failure")

        def execute(sql, *args, **kwargs):
            if sql.startswith("UPDATE tide_conversations SET"):
                return fail()
            return original(sql, *args, **kwargs)

        monkeypatch.setattr(service.store.connection, "execute", execute)
        await service.queue.enqueue(request("pending"), False)
        await until(lambda: service.conversations["conversation-1"].queue_paused)
        monkeypatch.setattr(service.store.connection, "execute", original)
        assert await service.store.tasks() == []
        assert (await service.store.conversations())[0].queue[0].request.id == "pending"
        await control(service, "resume")
        await until(
            lambda: (
                service.tasks.get("pending")
                and service.tasks["pending"].status == "completed"
            )
        )
