from fastapi import APIRouter

from tide_business.api.dependencies import RuntimeDependency
from tide_business.modules.data_connection.schemas import (
    CredentialsRequest,
    DataConnectionStatus,
)

router = APIRouter(prefix="/api/v1/data", tags=["data-connection"])


@router.get("/connection", operation_id="get_data_connection")
def connection(runtime: RuntimeDependency) -> DataConnectionStatus:
    return runtime.data_connection.status()


@router.put("/credentials", operation_id="save_data_credentials")
def save_credentials(
    body: CredentialsRequest, runtime: RuntimeDependency
) -> DataConnectionStatus:
    return runtime.data_connection.save(body)


@router.post("/connect", status_code=202, operation_id="connect_data_service")
def connect(runtime: RuntimeDependency) -> DataConnectionStatus:
    return runtime.data_connection.connect()


@router.post("/disconnect", operation_id="disconnect_data_service")
def disconnect(runtime: RuntimeDependency) -> DataConnectionStatus:
    return runtime.data_connection.disconnect()
