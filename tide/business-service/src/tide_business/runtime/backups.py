"""Explicit local business-database backup and stopped-service recovery."""

import sqlite3
import tempfile
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from alembic.script import ScriptDirectory
from filelock import FileLock, Timeout

from tide_business.adapters.storage import backup_database, migration_config
from tide_business.runtime.paths import AppPaths


def backup_path(paths: AppPaths, prefix: str = "business") -> Path:
    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    return paths.data / "backups" / f"{prefix}-{timestamp}.db"


def create_backup(paths: AppPaths, destination: Path | None = None) -> Path:
    """Save committed business data without changing the running application's state."""
    if not paths.database.is_file():
        raise RuntimeError("尚无业务数据库，请先启动 TIDE 完成初始化。")
    target = (
        destination.expanduser().resolve()
        if destination is not None
        else backup_path(paths)
    )
    return backup_database(paths.database, target)


def validate_backup(database: Path) -> None:
    """Accept a consistent SQLite snapshot with a migration known to this release."""
    with closing(
        sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
    ) as connection:
        if connection.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise RuntimeError("备份数据库完整性检查失败，未恢复。")
        try:
            rows = connection.execute(
                "SELECT version_num FROM alembic_version"
            ).fetchall()
        except sqlite3.DatabaseError:
            raise RuntimeError("备份中没有有效的 TIDE 数据库版本，未恢复。") from None
    known = {
        revision.revision
        for revision in ScriptDirectory.from_config(migration_config()).walk_revisions()
    }
    if len(rows) != 1 or rows[0][0] not in known:
        raise RuntimeError("备份的数据库版本不受当前程序支持，请使用对应版本的 TIDE。")


def restore_backup(paths: AppPaths, backup: Path) -> Path | None:
    """Restore a validated snapshot while holding the application's instance lock."""
    source = backup.expanduser().resolve()
    if not source.is_file():
        raise RuntimeError("找不到备份文件。")
    if source == paths.database:
        raise RuntimeError("请选择独立备份文件，不能从当前数据库恢复自身。")
    paths.ensure()
    lock = FileLock(paths.data / "business.lock", timeout=0)
    try:
        lock.acquire()
    except Timeout:
        raise RuntimeError("TIDE 正在使用此数据目录，请先停止服务再恢复。") from None
    try:
        with tempfile.TemporaryDirectory(
            prefix=".restore-", dir=paths.data
        ) as directory:
            staged = backup_database(source, Path(directory) / "business.db")
            validate_backup(staged)
            previous = None
            if paths.database.exists():
                previous = backup_database(
                    paths.database, backup_path(paths, "before-restore")
                )
            with (
                closing(
                    sqlite3.connect(staged.as_uri() + "?mode=ro", uri=True)
                ) as snapshot,
                closing(sqlite3.connect(paths.database)) as destination,
            ):
                snapshot.backup(destination)
            return previous
    finally:
        lock.release()
