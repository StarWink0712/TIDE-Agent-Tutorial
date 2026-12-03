"""Own per-process resources and release them even on partial startup failure."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass

from fastapi import FastAPI
from filelock import FileLock

from tide_business.adapters.calendar import CalendarService
from tide_business.adapters.credentials import Credentials
from tide_business.adapters.storage import Storage
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.alerts.runner import AlertRunner
from tide_business.modules.data_connection.service import DataConnectionService
from tide_business.modules.history.range_service import HistoryRangeService
from tide_business.runtime.agent_worker import AgentWorker
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


@dataclass
class BusinessRuntime:
    paths: AppPaths
    settings: Settings
    access: LocalAccess
    storage: Storage | None = None
    _data_connection: DataConnectionService | None = None
    alerts: AlertRunner | None = None
    calendar: CalendarService | None = None
    history_ranges: HistoryRangeService | None = None
    agent: AgentWorker | None = None

    @property
    def data_connection(self) -> DataConnectionService:
        if self._data_connection is None:
            raise BusinessError("NOT_READY", "本地数据服务尚未就绪。")
        return self._data_connection


@asynccontextmanager
async def lifespan(runtime: BusinessRuntime, app: FastAPI) -> AsyncIterator[None]:
    runtime.paths.ensure()
    lock = FileLock(runtime.paths.data / "business.lock", timeout=0)
    with lock:
        storage = Storage(runtime.paths.database)
        try:
            storage.initialize()
            runtime.storage = storage
            runtime.calendar = CalendarService(runtime.paths.cache)
            runtime._data_connection = DataConnectionService(
                Credentials(runtime.paths.config), MarketWorker()
            )
            runtime.alerts = AlertRunner(storage, runtime.data_connection.worker)
            runtime.history_ranges = HistoryRangeService(
                runtime.data_connection, runtime.paths.cache
            )
            runtime.access.write_control(
                runtime.paths.control_file, runtime.settings.port
            )
            app.state.runtime = runtime
            runtime.agent = AgentWorker(runtime.paths, runtime.settings)
            await runtime.agent.start()
            yield
        finally:
            try:
                if runtime.agent is not None:
                    await runtime.agent.close()
                runtime.agent = None
                if runtime.history_ranges is not None:
                    await runtime.history_ranges.close()
                runtime.history_ranges = None
                if runtime.alerts is not None:
                    await runtime.alerts.close()
            finally:
                runtime.alerts = None
                if runtime._data_connection is not None:
                    runtime.data_connection.worker.stop(join_timeout=None)
                    runtime.data_connection.credentials.clear_session()
                    runtime._data_connection = None
                runtime.storage = None
                runtime.calendar = None
                storage.close()
                runtime.paths.control_file.unlink(missing_ok=True)
