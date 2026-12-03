import asyncio
import json
import logging
import os
import sys
import tempfile
from pathlib import Path

from pydantic import ValidationError

from tide_business.errors import BusinessError
from tide_business.modules.data_connection.service import DataConnectionService
from tide_business.modules.history.range_schemas import (
    HistoryRangeQuery,
    HistoryRangeResult,
    RangeReply,
)
from tide_business.modules.instruments.service import require_instrument

logger = logging.getLogger(__name__)


class HistoryRangeService:
    def __init__(
        self, connection: DataConnectionService, cache: Path, timeout: float = 90
    ) -> None:
        self.connection = connection
        self.cache = cache
        self.timeout = timeout
        self._busy = False
        self._closed = False
        self._process: asyncio.subprocess.Process | None = None
        self._finished = asyncio.Event()
        self._finished.set()

    async def close(self) -> None:
        """Reap the child and wait for its owning query to remove temporary files."""
        self._closed = True
        if self._process is not None:
            await self._stop(self._process)
        await self._finished.wait()

    @staticmethod
    async def _stop(process: asyncio.subprocess.Process) -> None:
        if process.returncode is None:
            try:
                process.terminate()
            except ProcessLookupError:
                pass
        try:
            await asyncio.wait_for(process.wait(), 2)
        except TimeoutError:
            try:
                process.kill()
            except ProcessLookupError:
                pass
            await process.wait()

    async def query(self, query: HistoryRangeQuery) -> HistoryRangeResult:
        """Run one isolated, bounded history read without blocking live quotes."""
        if self._closed:
            raise BusinessError("NOT_READY", "历史查询服务已停止。")
        if self._busy:
            raise BusinessError(
                "HISTORY_BUSY", "已有历史区间查询正在执行，请稍后重试。", 409
            )
        self._busy = True
        self._finished.clear()
        process = None
        communication = None
        temporary = None
        try:
            session = await asyncio.to_thread(self.connection.read_session)
            require_instrument(session.catalog, query.symbol)
            if self._closed:
                raise BusinessError("NOT_READY", "历史查询服务已停止。")
            self.cache.mkdir(parents=True, exist_ok=True)
            temporary = tempfile.TemporaryDirectory(
                prefix="history-range-", dir=self.cache
            )
            environment = {
                **os.environ,
                "HOME": temporary.name,
                "USERPROFILE": temporary.name,
            }
            process = await asyncio.create_subprocess_exec(
                sys.executable,
                "-m",
                "tide_business.adapters.tqsdk.range_process",
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env=environment,
            )
            self._process = process
            payload = json.dumps(
                {
                    "username": session.username,
                    "password": session.password,
                    "query": query.model_dump(mode="json"),
                }
            ).encode()
            communication = asyncio.create_task(process.communicate(payload))
            deadline = asyncio.get_running_loop().time() + self.timeout
            while True:
                if (
                    self._closed
                    or self.connection.worker.catalog().catalog_version
                    != session.catalog.catalog_version
                ):
                    raise BusinessError(
                        "DISCONNECTED", "数据连接已改变，历史查询已停止。"
                    )
                done, _ = await asyncio.wait({communication}, timeout=0.1)
                if done:
                    output, _ = communication.result()
                    break
                if asyncio.get_running_loop().time() >= deadline:
                    raise BusinessError(
                        "UPSTREAM_TIMEOUT", "历史区间查询超时，请缩小范围后重试。", 504
                    )
            if (
                self._closed
                or self.connection.worker.catalog().catalog_version
                != session.catalog.catalog_version
            ):
                raise BusinessError("DISCONNECTED", "数据连接已改变，历史查询已停止。")
            if process.returncode != 0 or len(output) > 8 * 1024 * 1024:
                raise BusinessError("HISTORY_WORKER_FAILED", "历史查询进程未正常完成。")
            try:
                reply = RangeReply.model_validate_json(output)
            except ValidationError:
                raise BusinessError(
                    "HISTORY_WORKER_FAILED", "历史查询进程返回格式无效。"
                ) from None
            if reply.error is not None:
                raise BusinessError(
                    reply.error.code, reply.error.message, reply.error.status
                )
            result = reply.result
            assert result is not None
            if (
                result.symbol != query.symbol
                or result.period != query.period
                or result.requested_start != query.start
                or result.requested_end != query.end
            ):
                raise BusinessError(
                    "INVALID_UPSTREAM_DATA", "历史区间响应与查询不匹配。"
                )
            return result
        except OSError as error:
            logger.warning(
                "history_worker_io_failed error_type=%s", type(error).__name__
            )
            raise BusinessError(
                "HISTORY_WORKER_FAILED",
                "历史查询进程无法运行，请检查本地存储和进程资源。",
            ) from None
        finally:
            try:
                if process is not None:
                    await self._stop(process)
                if communication is not None:
                    communication.cancel()
                    await asyncio.gather(communication, return_exceptions=True)
                if temporary is not None:
                    try:
                        await asyncio.to_thread(temporary.cleanup)
                    except OSError as error:
                        logger.warning(
                            "history_cache_cleanup_failed error_type=%s",
                            type(error).__name__,
                        )
            finally:
                self._process = None
                self._busy = False
                self._finished.set()
