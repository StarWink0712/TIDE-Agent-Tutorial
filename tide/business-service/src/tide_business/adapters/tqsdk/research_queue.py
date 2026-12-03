from concurrent.futures import Future
from threading import Lock

from tide_business.errors import BusinessError
from tide_business.modules.research.schemas import ResearchQuery, ResearchResult


class ResearchQueue:
    """Bound pending and active SDK reads, including abandoned HTTP requests."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._pending: dict[Future[ResearchResult], ResearchQuery] = {}
        self._active: set[Future[ResearchResult]] = set()

    def submit(self, query: ResearchQuery) -> Future[ResearchResult]:
        with self._lock:
            if len(self._pending) + len(self._active) >= 8:
                raise BusinessError("RESEARCH_BUSY", "研究查询繁忙，请稍后重试。", 503)
            future: Future[ResearchResult] = Future()
            self._pending[future] = query
            return future

    def take_new(self) -> list[tuple[Future[ResearchResult], ResearchQuery]]:
        with self._lock:
            pending = [
                (future, query)
                for future, query in self._pending.items()
                if future.set_running_or_notify_cancel()
            ]
            self._pending.clear()
            self._active.update(future for future, _ in pending)
            return pending

    def finish(
        self,
        future: Future[ResearchResult],
        result: ResearchResult | BusinessError,
    ) -> None:
        with self._lock:
            self._active.remove(future)
        if isinstance(result, BusinessError):
            future.set_exception(result)
        else:
            future.set_result(result)

    def close(self) -> None:
        with self._lock:
            pending, active = self._pending, self._active
            self._pending = {}
            self._active = set()
        for future in (*pending, *active):
            if future in pending and not future.set_running_or_notify_cancel():
                continue
            future.set_exception(BusinessError("DISCONNECTED", "数据服务已断开。"))
