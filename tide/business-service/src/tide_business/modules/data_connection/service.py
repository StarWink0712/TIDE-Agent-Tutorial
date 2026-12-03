from dataclasses import dataclass, field
from importlib.metadata import PackageNotFoundError, version
from threading import RLock

from tide_business.adapters.credentials import Credentials
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.data_connection.schemas import (
    CredentialsRequest,
    DataConnectionStatus,
)
from tide_business.modules.instruments.schemas import Catalog


@dataclass(frozen=True)
class ReadSession:
    catalog: Catalog
    username: str = field(repr=False)
    password: str = field(repr=False)


class DataConnectionService:
    def __init__(self, credentials: Credentials, worker: MarketWorker) -> None:
        self.credentials = credentials
        self.worker = worker
        self._operation_lock = RLock()

    def status(self) -> DataConnectionStatus:
        try:
            sdk_version = version("tqsdk")
        except PackageNotFoundError:
            sdk_version = None
        snapshot = self.worker.snapshot()
        catalog_count = 0
        if snapshot.status == "connected":
            try:
                catalog_count = len(self.worker.catalog().items)
            except BusinessError:
                snapshot = self.worker.snapshot()
        return DataConnectionStatus(
            username=self.credentials.profile.username,
            configured=self.credentials.storage != "none",
            credential_storage=self.credentials.storage,
            connection=snapshot,
            sdk_version=sdk_version,
            catalog_count=catalog_count,
        )

    def save(self, request: CredentialsRequest) -> DataConnectionStatus:
        with self._operation_lock:
            if self.worker.snapshot().status in {
                "connecting",
                "connected",
                "disconnecting",
            }:
                raise BusinessError(
                    "CONNECTION_ACTIVE", "请先断开数据服务再修改账户。", 409
                )
            self.credentials.save(
                request.username, request.password.get_secret_value(), request.remember
            )
            return self.status()

    def connect(self) -> DataConnectionStatus:
        with self._operation_lock:
            username, password = self.credentials.read()
            self.worker.start(username, password)
            return self.status()

    def disconnect(self) -> DataConnectionStatus:
        with self._operation_lock:
            self.worker.stop()
            return self.status()

    def read_session(self) -> ReadSession:
        with self._operation_lock:
            catalog = self.worker.catalog()
            username, password = self.credentials.read()
            return ReadSession(catalog, username, password)
