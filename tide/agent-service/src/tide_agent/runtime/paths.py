"""Agent-owned files in the shared application's data directory."""

from dataclasses import dataclass
from pathlib import Path

from platformdirs import PlatformDirs


@dataclass(frozen=True)
class AgentPaths:
    data: Path

    @classmethod
    def resolve(cls, data_dir: Path | None = None) -> "AgentPaths":
        root = data_dir or Path(PlatformDirs("TIDE", appauthor=False).user_data_dir)
        return cls(root.expanduser().resolve())

    @property
    def database(self) -> Path:
        return self.data / "agent.db"

    @property
    def memories(self) -> Path:
        return self.data / "agent-memories"

    @property
    def control_file(self) -> Path:
        return self.data / "agent-runtime.json"

    @property
    def lock_file(self) -> Path:
        return self.data / "agent.lock"

    def ensure(self) -> None:
        self.data.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.memories.mkdir(parents=True, exist_ok=True, mode=0o700)
