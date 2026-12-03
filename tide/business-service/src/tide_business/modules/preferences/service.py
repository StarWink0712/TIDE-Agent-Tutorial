"""Atomic workspace replacement with optimistic revision checking."""

from datetime import UTC, datetime

from sqlalchemy import update

from tide_business.adapters.storage import Storage
from tide_business.errors import BusinessError
from tide_business.modules.alerts.service import register_activations
from tide_business.modules.preferences.models import WorkspaceRow
from tide_business.modules.preferences.schemas import (
    WorkspaceDocument,
    WorkspaceSnapshot,
    WorkspaceWrite,
)


def read_workspace(storage: Storage) -> WorkspaceSnapshot:
    with storage.sessions() as session:
        row = session.get(WorkspaceRow, 1)
        if row is None:
            raise BusinessError("NOT_READY", "工作区尚未初始化。")
        return WorkspaceSnapshot.model_validate(
            {
                "revision": row.revision,
                "document": WorkspaceDocument.model_validate_json(row.document_json)
                if row.document_json
                else None,
                "updated_at": row.updated_at,
                "migration_source": row.migration_source,
            }
        )


def write_workspace(storage: Storage, request: WorkspaceWrite) -> WorkspaceSnapshot:
    document = request.document.model_dump_json(by_alias=True)
    if len(document.encode("utf-8")) > 2 * 1024 * 1024:
        raise BusinessError("CONFIG_TOO_LARGE", "工作区配置不能超过 2 MB。", 413)
    if request.migration_source and request.expected_revision != 0:
        raise BusinessError(
            "MIGRATION_CONFLICT", "工作区已有配置，不能自动导入浏览器配置。", 409
        )
    now = datetime.now(UTC)
    with storage.sessions.begin() as session:
        values: dict[str, object] = {
            "revision": request.expected_revision + 1,
            "document_json": document,
            "updated_at": now.isoformat(),
        }
        if request.migration_source:
            values["migration_source"] = request.migration_source
        row = session.scalar(
            update(WorkspaceRow)
            .where(
                WorkspaceRow.id == 1, WorkspaceRow.revision == request.expected_revision
            )
            .values(**values)
            .returning(WorkspaceRow)
        )
        if row is None:
            raise BusinessError(
                "CONFIG_CONFLICT", "工作区已被其他窗口更新，请重新读取后再修改。", 409
            )
        register_activations(session, request.document.sections.alerts.rules)
        snapshot = WorkspaceSnapshot.model_validate(
            {
                "revision": request.expected_revision + 1,
                "document": request.document,
                "updated_at": now,
                "migration_source": row.migration_source,
            }
        )
    return snapshot
