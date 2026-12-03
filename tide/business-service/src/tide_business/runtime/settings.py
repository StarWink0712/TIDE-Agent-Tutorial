"""Non-sensitive startup settings."""

import os
import tomllib
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

from tide_business.runtime.paths import AppPaths


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    port: int = Field(default=8765, ge=1024, le=65535)
    development: bool = False
    agent_python: str | None = None

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def allowed_origins(self) -> set[str]:
        origins = {self.origin, f"http://localhost:{self.port}"}
        if self.development:
            origins.update({"http://127.0.0.1:5173", "http://localhost:5173"})
        return origins


def load_settings(
    data_dir: Path | None = None, port: int | None = None, development: bool = False
) -> tuple[AppPaths, Settings]:
    """Load CLI overrides and the application's TOML configuration."""
    environment_dir = os.environ.get("TIDE_DATA_DIR")
    paths = AppPaths.resolve(
        data_dir or (Path(environment_dir) if environment_dir else None)
    )
    config_file = paths.config / "config.toml"
    values: dict[str, object] = {}
    if config_file.exists():
        with config_file.open("rb") as stream:
            values = tomllib.load(stream)
    if port is not None:
        values["port"] = port
    if development:
        values["development"] = True
    return paths, Settings.model_validate(values)
