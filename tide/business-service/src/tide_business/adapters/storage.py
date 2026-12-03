"""SQLite ownership, migrations and consistent backup."""

import os
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from importlib.resources import files
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker


def migration_config() -> Config:
    config = Config()
    config.set_main_option(
        "script_location", str(files("tide_business") / "migrations")
    )
    return config


def create_storage_engine(database: Path) -> Engine:
    engine = create_engine(f"sqlite:///{database}", connect_args={"timeout": 5})

    @event.listens_for(engine, "connect")
    def configure_connection(connection: sqlite3.Connection, _: object) -> None:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=5000")

    return engine


def backup_database(database: Path, destination: Path) -> Path:
    """Back up committed SQLite data, including pages currently held in WAL."""
    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(descriptor)
    complete = False
    try:
        with (
            closing(
                sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)
            ) as source,
            closing(sqlite3.connect(destination)) as target,
        ):
            source.backup(target)
        complete = True
    finally:
        if not complete:
            destination.unlink(missing_ok=True)
    return destination


class Storage:
    def __init__(self, database: Path) -> None:
        self.database = database
        self.engine = create_storage_engine(database)
        self.sessions = sessionmaker(self.engine, class_=Session)
        self.revision: str | None = None

    def initialize(self) -> None:
        config = migration_config()
        scripts = ScriptDirectory.from_config(config)
        expected = scripts.get_current_head()
        with self.engine.connect() as connection:
            current = MigrationContext.configure(connection).get_current_revision()
        known = {revision.revision for revision in scripts.walk_revisions()}
        if current is not None and current not in known:
            raise RuntimeError("数据库版本高于当前程序，请使用对应版本的 TIDE。")
        if current != expected:
            if current is not None:
                timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
                backup_database(
                    self.database,
                    self.database.parent / "backups" / f"business-{timestamp}.db",
                )
            with self.engine.begin() as connection:
                config.attributes["connection"] = connection
                command.upgrade(config, "head")
        with self.engine.connect() as connection:
            connection.exec_driver_sql("PRAGMA journal_mode=WAL")
            self.revision = MigrationContext.configure(
                connection
            ).get_current_revision()

    def close(self) -> None:
        self.engine.dispose()
