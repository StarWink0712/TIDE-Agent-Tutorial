"""Thread-safe consumer registry; SDK references remain in TqClient."""

from collections.abc import Hashable
from threading import Lock

from tide_business.errors import BusinessError


class WindowRegistry[K: Hashable, V]:
    def __init__(
        self, *, limit: int = 32, label: str = "图表", limit_code: str = "SERIES_LIMIT"
    ) -> None:
        self._lock = Lock()
        self._limit = limit
        self._label = label
        self._limit_code = limit_code
        self._owners: dict[str, K] = {}
        self._requested: set[K] = set()
        self._windows: dict[K, V] = {}
        self._errors: dict[K, str] = {}

    def subscribe(self, owner: str, key: K) -> None:
        with self._lock:
            wanted = {value for name, value in self._owners.items() if name != owner}
            if len(wanted | self._requested | {key}) > self._limit:
                raise BusinessError(
                    self._limit_code,
                    f"本次数据会话的{self._label}序列已达上限，请重新连接数据服务。",
                    409,
                )
            self._owners[owner] = key

    def unsubscribe(self, owner: str) -> None:
        with self._lock:
            self._owners.pop(owner, None)

    def take_new(self) -> set[K]:
        with self._lock:
            new = set(self._owners.values()) - self._requested
            self._requested.update(new)
            return new

    def publish(self, key: K, window: V) -> None:
        with self._lock:
            self._windows[key] = window

    def fail(self, key: K, code: str) -> None:
        with self._lock:
            self._errors[key] = code

    def read(self, key: K) -> V | None:
        with self._lock:
            if key in self._errors:
                code = self._errors[key]
                raise BusinessError(
                    code,
                    f"{self._label}数据读取失败，请检查数据权限或重新连接。",
                    504 if code == "UPSTREAM_TIMEOUT" else 503,
                )
            return self._windows.get(key)

    def reset(self) -> None:
        with self._lock:
            self._owners.clear()
            self._requested.clear()
            self._windows.clear()
            self._errors.clear()
