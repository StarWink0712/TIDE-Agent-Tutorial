"""Durable per-conversation queues; execution remains in Deep Agents."""

# 学习入口：第 06 章。这里排的是“下一条用户消息”，不是框架中的每一个工具步骤。
# 队列保存在 Conversation 里，页面刷新后仍能读取；真正的模型循环仍在 tasks.py。
# 当前是单个 Agent 服务进程里的调度，没有 Redis、独立 worker 集群或分布式锁。

import asyncio
import logging
from typing import TYPE_CHECKING

from tide_agent.errors import AgentError
from tide_agent.schemas import (
    TERMINAL,
    Decision,
    QueueControl,
    StartTask,
    TaskRecord,
)

if TYPE_CHECKING:
    from tide_agent.tasks import TaskService

logger = logging.getLogger(__name__)

# 这是产品的自动批准清单。新增工具除了给模型注册，还要决定是否进入此清单。
# 不在清单中的工具不会因为名字听起来像查询就自动放行。
AUTO_TOOLS = frozenset(
    {
        "search_contracts",
        "get_quotes",
        "get_bars",
        "read_content",
        "publish_content",
        "get_indicator_catalog",
        "query_indicators",
        "compare_contracts",
        "calculate_spread",
        "get_term_structure",
        "get_settlements",
        "get_member_ranking",
        "get_trading_calendar",
        "web_search",
        "read_webpage",
        "list_workspace_files",
        "read_workspace_file",
        "write_workspace_file",
        "search_workspace_files",
        "read_document",
        "calculate",
        "current_time",
        "run_python",
        "download_research_data",
        "run_research_script",
    }
)


class TaskQueue:
    def __init__(self, service: "TaskService") -> None:
        self.service = service
        self.workers: set[asyncio.Task[None]] = set()
        self.closed = False

    def active(self, id: str) -> TaskRecord | None:
        return next(
            (
                task
                for task in self.service.tasks.values()
                if task.request.conversation_id == id and task.status not in TERMINAL
            ),
            None,
        )

    def wake(self, id: str) -> None:
        if self.closed:
            return
        worker = asyncio.create_task(self.advance(id))
        self.workers.add(worker)
        worker.add_done_callback(self.workers.discard)

    async def enqueue(self, request: StartTask, interrupt: bool) -> None:
        # 入队时也固定模型/Skill/问题快照，而不是只存一段文字，出队时才随便选模型。
        # “调整方向”在这里是先保存新请求，再停止旧任务，让新请求优先执行；
        # 并不是把新文字直接塞进模型正在处理的那次 HTTP 请求。
        service = self.service
        async with service.control:
            candidates = [
                *service.tasks.values(),
                *(task for c in service.conversations.values() for task in c.queue),
            ]
            previous = next(
                (task for task in candidates if task.request.id == request.id), None
            )
            if previous:
                if previous.request != request:
                    raise AgentError("CONFLICT", "任务标识已用于其他请求。", 409)
                return
            conversation = await service.ensure_conversation(
                request.conversation_id, request.question[:40]
            )
            if len(conversation.queue) >= 50:
                raise AgentError("CONFLICT", "每个对话最多排队50条任务。", 409)
            task = await service.prepare(request, conversation)
            next_conversation = conversation.model_copy(deep=True)
            active = self.active(conversation.id)
            if not next_conversation.queue:
                next_conversation.queue_after_task_id = (
                    active.request.id if active else None
                )
            if interrupt:
                if active is None:
                    raise AgentError("CONFLICT", "当前没有可调整的运行任务。", 409)
                next_conversation.queue.insert(0, task)
                next_conversation.interrupt_task_id = active.request.id
                next_conversation.queue_paused = False
                next_conversation.queue_reason = ""
            else:
                next_conversation.queue.append(task)
            next_conversation.queue_revision += 1
            await service.store.save_conversation(next_conversation)
            service.conversations[conversation.id] = next_conversation
        if interrupt and active:
            await service.stop(active.request.id, pause_queue=False)
        self.wake(conversation.id)

    async def control(self, id: str, body: QueueControl) -> None:
        # expected_revision 是乐观锁：页面操作的是它看到的那一版队列。
        # 期间如果任务已出队，拒绝过期的排序/删除请求，避免操作到另一条消息。
        service = self.service
        async with service.control:
            current = service.conversations.get(id)
            if current is None:
                raise AgentError("NOT_FOUND", "对话不存在。", 404)
            if current.queue_revision != body.expected_revision:
                raise AgentError("CONFLICT", "队列已变化，请重新读取。", 409)
            updated = current.model_copy(deep=True)
            if body.action in {"pause", "resume"}:
                updated.queue_paused = body.action == "pause"
                updated.queue_reason = ""
                if body.action == "resume":
                    updated.queue_after_task_id = None
            else:
                index = next(
                    (
                        i
                        for i, item in enumerate(updated.queue)
                        if item.request.id == body.item_id
                    ),
                    None,
                )
                if index is None:
                    raise AgentError("CONFLICT", "任务已出队或已移除。", 409)
                if body.action == "remove":
                    updated.queue.pop(index)
                    if index == 0 and updated.interrupt_task_id:
                        updated.interrupt_task_id = None
                        updated.queue_paused = True
                else:
                    if updated.interrupt_task_id:
                        raise AgentError(
                            "CONFLICT", "正在停止原任务，请稍后调整顺序。", 409
                        )
                    target = index + (-1 if body.action == "up" else 1)
                    if not 0 <= target < len(updated.queue):
                        raise AgentError("CONFLICT", "任务已在队列边缘。", 409)
                    updated.queue[index], updated.queue[target] = (
                        updated.queue[target],
                        updated.queue[index],
                    )
            updated.queue_revision += 1
            await service.store.save_conversation(updated)
            service.conversations[id] = updated
        self.wake(id)

    async def pause(self, id: str, reason: str) -> None:
        current = self.service.conversations[id]
        updated = current.model_copy(
            update={
                "queue_paused": True,
                "queue_reason": reason,
                "queue_revision": current.queue_revision + 1,
                "interrupt_task_id": None,
            }
        )
        await self.service.store.save_conversation(updated)
        self.service.conversations[id] = updated

    async def advance(self, id: str) -> None:
        # 唤醒有两件事：继续可自动批准的工具调用；空闲时派发下一条用户任务。
        # 多处可同时调用 wake，下面再在 control 锁内检查 active，避免重复派发。
        if self.closed:
            return
        service = self.service
        try:
            active = self.active(id)
            if active and active.status == "awaiting_approval":
                for call in active.pending:
                    memory = call.name in {"write_file", "edit_file"} and str(
                        call.arguments.get("file_path", "")
                    ).startswith("/memories/")
                    if call.decision is None and (call.name in AUTO_TOOLS or memory):
                        await service.decide(
                            active.request.id,
                            Decision(call_id=call.id, decision="approve"),
                        )
            async with service.control:
                current = service.conversations.get(id)
                if (
                    self.closed
                    or current is None
                    or self.active(id)
                    or current.queue_paused
                    or not current.queue
                ):
                    return
                previous = service.tasks.get(current.queue_after_task_id or "")
                if (
                    previous
                    and previous.status in {"failed", "stopped"}
                    and current.interrupt_task_id != previous.request.id
                ):
                    await self.pause(id, "上一条任务失败或已停止，队列已暂停。")
                    return
                task = current.queue[0].model_copy(deep=True)
                provider = await service.providers.get(task.provider.id)
                if not provider.enabled or provider.revision != task.provider.revision:
                    raise AgentError(
                        "CONFLICT", "排队任务的模型配置已变化，请移除后重新发送。", 409
                    )
                await service.skills.selected(task.request.skills)
                model = service.model_factory(
                    provider.config, service.providers.read_key(provider)
                )
                # 问题和配置在入队时固定，历史位置却要在出队时更新，
                # 才能让“接着刚才的回答”接上前一条刚完成的内容。
                task.thread_id = current.thread_id
                task.base_checkpoint = current.checkpoint_id
                updated = current.model_copy(deep=True)
                updated.queue.pop(0)
                updated.queue_revision += 1
                updated.interrupt_task_id = None
                updated.queue_after_task_id = task.request.id
                try:
                    # 出队与加入任务历史一起提交，避免只删了队列项却没有创建任务。
                    await service.store.dispatch_task(updated, task)
                except BaseException:
                    await model.aclose()
                    raise
                service.conversations[id] = updated
                service.tasks[task.request.id] = task
                service.changed[task.request.id] = asyncio.Condition()
                service.running[task.request.id] = asyncio.create_task(
                    service.run(task, model)
                )
        except AgentError as error:
            async with service.control:
                if id in service.conversations:
                    await self.pause(id, error.message)
        except Exception as error:
            logger.error("queue_dispatch_failed error_type=%s", type(error).__name__)
            async with service.control:
                if id in service.conversations:
                    await self.pause(id, "任务调度失败，请重新连接后继续队列。")

    async def close(self) -> None:
        self.closed = True
        await asyncio.gather(*self.workers, return_exceptions=True)
