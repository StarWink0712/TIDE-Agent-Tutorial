"""Small product index; LangGraph owns its checkpoint tables and message history."""

# 学习入口：第 04、06、07 章。数据库里有两套职责不同的记录：
# 本文件的 tide_* 表供产品展示、排队、版本管理使用；框架检查点表由 LangGraph 管理。
# 同一个 agent.db 文件不代表所有操作共用一个事务，也不要手写框架内部表。

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import aiosqlite

from tide_agent.content_schemas import ContentInput, ContentItem, ContentVersion
from tide_agent.errors import AgentError
from tide_agent.schemas import Conversation, Event, Provider, TaskRecord, now
from tide_agent.tools.contracts import ToolPreferences


class AgentStore:
    def __init__(self, connection: aiosqlite.Connection) -> None:
        self.connection = connection
        self.lock = asyncio.Lock()

    @classmethod
    @asynccontextmanager
    async def open(cls, path: Path) -> AsyncIterator["AgentStore"]:
        async with aiosqlite.connect(path) as connection:
            await connection.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS tide_schema (version INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_models (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_settings (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_conversations (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_tasks (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_events (task_id TEXT, sequence INTEGER, body TEXT NOT NULL, PRIMARY KEY(task_id, sequence));
                CREATE TABLE IF NOT EXISTS tide_contents (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_content_operations (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS tide_skills (id TEXT PRIMARY KEY, body TEXT NOT NULL);
            """)
            async with connection.execute("SELECT version FROM tide_schema") as cursor:
                version = await cursor.fetchone()
            if version is None:
                await connection.execute("INSERT INTO tide_schema VALUES (3)")
                await connection.commit()
            elif version[0] in {1, 2}:
                await connection.execute("UPDATE tide_schema SET version=3")
                await connection.commit()
            elif version[0] != 3:
                raise RuntimeError("Agent 数据库版本不受当前程序支持。")
            yield cls(connection)

    async def providers(self) -> list[Provider]:
        async with self.connection.execute(
            "SELECT body FROM tide_models ORDER BY id"
        ) as cursor:
            return [
                Provider.model_validate_json(row[0]) for row in await cursor.fetchall()
            ]

    async def save_provider(self, provider: Provider) -> None:
        async with self.lock:
            await self.connection.execute(
                "INSERT OR REPLACE INTO tide_models VALUES (?, ?)",
                (provider.id, provider.model_dump_json()),
            )
            await self.connection.commit()

    async def default_provider(self) -> str | None:
        async with self.connection.execute(
            "SELECT body FROM tide_settings WHERE id='default_model'"
        ) as cursor:
            row = await cursor.fetchone()
        return json.loads(row[0]) if row else None

    async def set_default_provider(self, value: str | None) -> None:
        async with self.lock:
            await self.connection.execute(
                "INSERT OR REPLACE INTO tide_settings VALUES ('default_model', ?)",
                (json.dumps(value),),
            )
            await self.connection.commit()

    async def conversations(self) -> list[Conversation]:
        async with self.connection.execute(
            "SELECT body FROM tide_conversations"
        ) as cursor:
            return [
                Conversation.model_validate_json(row[0])
                for row in await cursor.fetchall()
            ]

    async def tool_preferences(self) -> ToolPreferences:
        async with self.connection.execute(
            "SELECT body FROM tide_settings WHERE id='tools'"
        ) as cursor:
            row = await cursor.fetchone()
        return ToolPreferences.model_validate_json(row[0]) if row else ToolPreferences()

    async def save_tool_preferences(self, value: ToolPreferences) -> ToolPreferences:
        async with self.lock:
            current = await self.tool_preferences()
            if current.revision != value.revision:
                raise AgentError("CONFLICT", "工具配置已变化，请重新读取。", 409)
            saved = value.model_copy(update={"revision": value.revision + 1})
            await self.connection.execute(
                "INSERT OR REPLACE INTO tide_settings VALUES ('tools', ?)",
                (saved.model_dump_json(),),
            )
            await self.connection.commit()
            return saved

    async def tasks(self) -> list[TaskRecord]:
        async with self.connection.execute(
            "SELECT body FROM tide_tasks ORDER BY rowid"
        ) as cursor:
            tasks = [
                TaskRecord.model_validate_json(row[0])
                for row in await cursor.fetchall()
            ]
        by_id = {task.request.id: task for task in tasks}
        async with self.connection.execute(
            "SELECT body FROM tide_events ORDER BY task_id, sequence"
        ) as cursor:
            for row in await cursor.fetchall():
                event = Event.model_validate_json(row[0])
                if event.task_id in by_id:
                    by_id[event.task_id].events.append(event)
        return tasks

    async def save_conversation(self, value: Conversation) -> None:
        async with self.lock:
            await self.connection.execute(
                "INSERT OR REPLACE INTO tide_conversations VALUES (?, ?)",
                (value.id, value.model_dump_json()),
            )
            await self.connection.commit()

    async def save_task(self, task: TaskRecord) -> None:
        async with self.lock:
            await self.connection.execute(
                "INSERT OR REPLACE INTO tide_tasks VALUES (?, ?)",
                (task.request.id, task.model_dump_json(exclude={"events"})),
            )
            await self.connection.commit()

    async def dispatch_task(self, conversation: Conversation, task: TaskRecord) -> None:
        """Move a queue item into task history in one commit."""
        # 两条 SQL 成功后一起 commit，异常时一起 rollback。
        # 对已排队消息，这保证“从队列删除”和“进入可执行任务历史”成对发生。
        async with self.lock:
            try:
                await self.connection.execute(
                    "INSERT INTO tide_tasks VALUES (?, ?)",
                    (task.request.id, task.model_dump_json(exclude={"events"})),
                )
                await self.connection.execute(
                    "UPDATE tide_conversations SET body=? WHERE id=?",
                    (conversation.model_dump_json(), conversation.id),
                )
                await self.connection.commit()
            except BaseException:
                await self.connection.rollback()
                raise

    async def append_event(self, task: TaskRecord, event: Event) -> None:
        # 任务保存当前状态，事件保存过程。二者一起更新，前端既能直接恢复页面，
        # 又能从某个 sequence 补读增量；事件不重复塞进任务 JSON，避免越存越大。
        async with self.lock:
            await self.connection.execute(
                "INSERT INTO tide_events VALUES (?, ?, ?)",
                (event.task_id, event.sequence, event.model_dump_json()),
            )
            await self.connection.execute(
                "UPDATE tide_tasks SET body=? WHERE id=?",
                (task.model_dump_json(exclude={"events"}), task.request.id),
            )
            await self.connection.commit()

    async def delete_conversation(self, id: str, task_ids: list[str]) -> None:
        async with self.lock:
            await self.connection.execute(
                "DELETE FROM tide_conversations WHERE id=?", (id,)
            )
            await self.connection.executemany(
                "DELETE FROM tide_tasks WHERE id=?", [(id,) for id in task_ids]
            )
            await self.connection.executemany(
                "DELETE FROM tide_events WHERE task_id=?", [(id,) for id in task_ids]
            )
            await self.connection.execute(
                "DELETE FROM tide_contents WHERE conversation_id=?", (id,)
            )
            await self.connection.execute(
                "DELETE FROM tide_content_operations WHERE conversation_id=?", (id,)
            )
            await self.connection.commit()

    async def contents(self) -> list[ContentItem]:
        async with self.connection.execute(
            "SELECT body FROM tide_contents ORDER BY rowid"
        ) as cursor:
            return [
                ContentItem.model_validate_json(row[0])
                for row in await cursor.fetchall()
            ]

    async def content(self, conversation_id: str, id: str) -> ContentItem:
        async with self.connection.execute(
            "SELECT body FROM tide_contents WHERE id=? AND conversation_id=?",
            (id, conversation_id),
        ) as cursor:
            row = await cursor.fetchone()
        if row is None:
            raise AgentError("NOT_FOUND", "内容不存在。", 404)
        return ContentItem.model_validate_json(row[0])

    async def save_content(
        self,
        conversation_id: str,
        id: str,
        body: ContentInput,
        operation: str | None = None,
    ) -> ContentItem:
        async with self.lock:
            # operation 来自 task id + tool call id。同一次工具调用重试时，
            # 返回已保存的结果，不重复增加一个内容版本；这叫幂等处理。
            if operation:
                async with self.connection.execute(
                    "SELECT body FROM tide_content_operations WHERE id=? AND conversation_id=?",
                    (operation, conversation_id),
                ) as cursor:
                    previous = await cursor.fetchone()
                if previous:
                    return ContentItem.model_validate_json(previous[0])
            async with self.connection.execute(
                "SELECT body FROM tide_contents WHERE id=?", (id,)
            ) as cursor:
                row = await cursor.fetchone()
            item = (
                ContentItem.model_validate_json(row[0])
                if row
                else ContentItem(id=id, conversation_id=conversation_id, versions=[])
            )
            if item.conversation_id != conversation_id:
                raise AgentError("NOT_FOUND", "内容不存在。", 404)
            # 修改者必须说清“我基于第几版改”。当前版不匹配就拒绝覆盖，
            # 要求重新读取；这样用户编辑和 Agent 编辑不会悄悄互相覆盖。
            revision = item.versions[-1].revision if item.versions else 0
            if revision != body.expected_revision:
                if (
                    revision == 1
                    and body.expected_revision == 0
                    and item.versions[0].title == body.title
                    and item.versions[0].body == body.body
                ):
                    return item
                raise AgentError("CONFLICT", "内容已更新，请重新读取后修改。", 409)
            # 每次修改追加版本，旧正文仍保留。右侧工作区的版本选择就是读这个列表。
            item.versions.append(
                ContentVersion(
                    revision=revision + 1,
                    title=body.title,
                    body=body.body,
                    updated_at=now(),
                )
            )
            try:
                await self.connection.execute(
                    "INSERT OR REPLACE INTO tide_contents VALUES (?, ?, ?)",
                    (id, conversation_id, item.model_dump_json()),
                )
                if operation:
                    await self.connection.execute(
                        "INSERT INTO tide_content_operations VALUES (?, ?, ?)",
                        (operation, conversation_id, item.model_dump_json()),
                    )
                await self.connection.commit()
            except BaseException:
                await self.connection.rollback()
                raise
            return item
