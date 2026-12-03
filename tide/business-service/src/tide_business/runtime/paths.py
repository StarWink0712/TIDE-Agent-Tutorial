"""Resolve application data independently of the installation directory."""

from dataclasses import dataclass
from pathlib import Path

from platformdirs import PlatformDirs


@dataclass(frozen=True)
class AppPaths:
    data: Path
    config: Path
    logs: Path
    cache: Path

    @classmethod
    def resolve(cls, data_dir: Path | None = None) -> "AppPaths":
        if data_dir is not None:
            root = data_dir.expanduser().resolve()
            return cls(root, root / "config", root / "logs", root / "cache")
        dirs = PlatformDirs("TIDE", appauthor=False)
        return cls(
            Path(dirs.user_data_dir),
            Path(dirs.user_config_dir),
            Path(dirs.user_log_dir),
            Path(dirs.user_cache_dir),
        )

    def ensure(self) -> None:
        for directory in (self.data, self.config, self.logs, self.cache):
            directory.mkdir(parents=True, exist_ok=True, mode=0o700)

    @property
    def database(self) -> Path:
        return self.data / "business.db"

    @property
    def control_file(self) -> Path:
        return self.data / "runtime.json"
