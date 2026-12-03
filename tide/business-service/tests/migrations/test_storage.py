import sqlite3
from pathlib import Path

import pytest

from tide_business.adapters.storage import Storage, backup_database


def test_initialize_and_restart_preserve_data(tmp_path: Path):
    database = tmp_path / "business.db"
    storage = Storage(database)
    storage.initialize()
    with storage.engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE saved(value TEXT)")
        connection.exec_driver_sql("INSERT INTO saved VALUES ('kept')")
    backup = backup_database(database, tmp_path / "copy.db")
    with sqlite3.connect(backup) as connection:
        assert connection.execute("SELECT value FROM saved").fetchone()[0] == "kept"
    storage.close()
    storage = Storage(database)
    storage.initialize()
    with storage.engine.connect() as connection:
        assert (
            connection.exec_driver_sql("SELECT value FROM saved").scalar_one() == "kept"
        )
    storage.close()


def test_newer_schema_is_not_overwritten(tmp_path: Path):
    storage = Storage(tmp_path / "business.db")
    storage.initialize()
    with storage.engine.begin() as connection:
        connection.exec_driver_sql(
            "UPDATE alembic_version SET version_num='future-version'"
        )
    with pytest.raises(RuntimeError, match="数据库版本"):
        storage.initialize()
    storage.close()
