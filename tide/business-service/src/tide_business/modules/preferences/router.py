from fastapi import APIRouter

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.preferences.schemas import WorkspaceSnapshot, WorkspaceWrite
from tide_business.modules.preferences.service import read_workspace, write_workspace

router = APIRouter(prefix="/api/v1/preferences", tags=["preferences"])


@router.get("/workspace", operation_id="get_workspace")
def get_workspace(runtime: RuntimeDependency) -> WorkspaceSnapshot:
    if runtime.storage is None:
        raise BusinessError("NOT_READY", "工作区尚未初始化。")
    return read_workspace(runtime.storage)


@router.put("/workspace", operation_id="replace_workspace")
def replace_workspace(
    request: WorkspaceWrite, runtime: RuntimeDependency
) -> WorkspaceSnapshot:
    if runtime.storage is None:
        raise BusinessError("NOT_READY", "工作区尚未初始化。")
    snapshot = write_workspace(runtime.storage, request)
    if runtime.alerts is not None:
        runtime.alerts.changed(config=True)
    return snapshot
