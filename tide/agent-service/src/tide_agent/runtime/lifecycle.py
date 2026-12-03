"""Own the worker lock, access token and framework-managed checkpointer."""

# 学习入口：第 02、04 章。app.py 在 FastAPI lifespan 中进入 open，退出时释放资源。
# FileLock 防止同一数据目录重复启动；SQLite 管持久化；TaskService 管运行任务。
# control_file 中的临时 token 用于本机服务互认，不是用户的模型 API Key。

import json
import os
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from filelock import FileLock
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from tide_agent.business import BusinessClient
from tide_agent.engine.models import create_model
from tide_agent.providers import ModelProviders
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.storage import AgentStore
from tide_agent.tasks import ModelFactory, TaskService


class AgentRuntime:
    def __init__(
        self,
        paths: AgentPaths,
        settings: Settings,
        model_factory: ModelFactory = create_model,
    ) -> None:
        self.paths = paths
        self.settings = settings
        self.token = secrets.token_urlsafe(32)
        self.checkpointer: AsyncSqliteSaver | None = None
        self.tasks: TaskService | None = None
        self.model_factory = model_factory

    @asynccontextmanager
    async def open(self) -> AsyncIterator["AgentRuntime"]:
        self.paths.ensure()
        with FileLock(self.paths.lock_file, timeout=0):
            async with AsyncSqliteSaver.from_conn_string(
                str(self.paths.database)
            ) as checkpointer:
                await checkpointer.setup()
                self.paths.database.chmod(0o600)
                self.checkpointer = checkpointer
                try:
                    descriptor = os.open(
                        self.paths.control_file,
                        os.O_WRONLY | os.O_CREAT | os.O_TRUNC,
                        0o600,
                    )
                    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
                        json.dump(
                            {
                                "pid": os.getpid(),
                                "port": self.settings.port,
                                "token": self.token,
                            },
                            stream,
                        )
                    # 两种存储共用数据库文件但分工不同：checkpointer 读写框架状态，
                    # AgentStore 读写产品记录。资源的打开/关闭都集中在此处。
                    async with AgentStore.open(self.paths.database) as store:
                        providers = ModelProviders(store)
                        self.tasks = TaskService(
                            store,
                            providers,
                            self.paths,
                            checkpointer,
                            self.model_factory,
                            BusinessClient(self.settings.business_port, self.token),
                        )
                        await self.tasks.initialize()
                        try:
                            yield self
                        finally:
                            await self.tasks.close()
                            self.tasks = None
                finally:
                    self.checkpointer = None
                    self.paths.control_file.unlink(missing_ok=True)
