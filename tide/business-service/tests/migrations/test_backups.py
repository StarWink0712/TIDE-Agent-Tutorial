import sqlite3
import sys
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from filelock import FileLock

from tide_business.adapters.storage import Storage, backup_database, migration_config
from tide_business.cli import main
from tide_business.runtime.backups import create_backup, restore_backup
from tide_business.runtime.paths import AppPaths


def initialized(root: Path):
    paths = AppPaths.resolve(root)
    paths.ensure()
    storage = Storage(paths.database)
    storage.initialize()
    with storage.engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE saved(value TEXT)")
        connection.exec_driver_sql("INSERT INTO saved VALUES ('original')")
    return paths, storage


def value(database):
    with closing(sqlite3.connect(database)) as connection:
        return connection.execute("SELECT value FROM saved").fetchone()[0]


def test_wal_backup_restore_and_pre_restore_snapshot(tmp_path):
    paths, storage = initialized(tmp_path / "data")
    backup = create_backup(paths)
    assert value(backup) == "original"
    if sys.platform != "win32":
        assert backup.stat().st_mode & 0o777 == 0o600
    with storage.engine.begin() as connection:
        connection.exec_driver_sql("UPDATE saved SET value='newer'")
    storage.close()
    previous = restore_backup(paths, backup)
    assert value(paths.database) == "original"
    assert previous is not None and value(previous) == "newer"
    assert not list(paths.data.glob(".restore-*"))


def test_backup_never_overwrites_and_missing_source_creates_no_empty_database(tmp_path):
    paths, storage = initialized(tmp_path / "data")
    target = tmp_path / "snapshot.db"
    create_backup(paths, target)
    with pytest.raises(FileExistsError):
        create_backup(paths, target)
    assert value(target) == "original"
    with pytest.raises(sqlite3.OperationalError):
        backup_database(tmp_path / "missing.db", tmp_path / "failed.db")
    assert not (tmp_path / "missing.db").exists()
    assert not (tmp_path / "failed.db").exists()
    storage.close()


def test_restore_refuses_running_service_corruption_and_unknown_revision(tmp_path):
    paths, storage = initialized(tmp_path / "data")
    backup = create_backup(paths)
    storage.close()
    with FileLock(paths.data / "business.lock"):
        with pytest.raises(RuntimeError, match="先停止"):
            restore_backup(paths, backup)
    corrupt = tmp_path / "corrupt.db"
    corrupt.write_text("not a database")
    with pytest.raises(sqlite3.DatabaseError):
        restore_backup(paths, corrupt)
    with closing(sqlite3.connect(backup)) as connection:
        connection.execute("UPDATE alembic_version SET version_num='future-schema'")
        connection.commit()
    with pytest.raises(RuntimeError, match="版本不受"):
        restore_backup(paths, backup)
    assert value(paths.database) == "original"
    assert not list(paths.data.glob(".restore-*"))
    assert not list((paths.data / "backups").glob("before-restore-*"))


def test_old_backup_restores_into_new_directory_then_migrates_normally(tmp_path):
    old = Storage(tmp_path / "old.db")
    config = migration_config()
    with old.engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "0001")
        connection.exec_driver_sql("CREATE TABLE saved(value TEXT)")
        connection.exec_driver_sql("INSERT INTO saved VALUES ('older')")
    old.close()
    paths = AppPaths.resolve(tmp_path / "restored")
    assert restore_backup(paths, tmp_path / "old.db") is None
    restored = Storage(paths.database)
    restored.initialize()
    assert restored.revision == "0003"
    assert value(paths.database) == "older"
    restored.close()


def test_cli_backup_and_restore_require_explicit_confirmation(
    tmp_path, monkeypatch, capsys
):
    paths, storage = initialized(tmp_path / "data")
    storage.close()
    target = tmp_path / "cli.db"
    monkeypatch.setattr(
        sys,
        "argv",
        ["tide", "backup", "--data-dir", str(paths.data), "--output", str(target)],
    )
    assert main() == 0
    assert target.exists()
    with closing(sqlite3.connect(paths.database)) as connection:
        connection.execute("UPDATE saved SET value='changed'")
        connection.commit()
    restore_args = [
        "tide",
        "restore",
        "--data-dir",
        str(paths.data),
        "--backup",
        str(target),
    ]
    monkeypatch.setattr(sys, "argv", restore_args)
    assert main() == 1
    assert "--confirm-replace" in capsys.readouterr().err
    assert value(paths.database) == "changed"
    monkeypatch.setattr(sys, "argv", [*restore_args, "--confirm-replace"])
    assert main() == 0
    assert value(paths.database) == "original"
