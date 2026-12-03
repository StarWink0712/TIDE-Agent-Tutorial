"""Persisted tool preferences and public management contracts."""

from typing import Literal

from pydantic import Field

from tide_agent.schemas import Contract, Identifier


class ToolPreferences(Contract):
    revision: int = Field(default=0, ge=0)
    web_enabled: bool = False
    web_provider_id: Identifier | None = None
    search_engine: Literal[
        "search_std", "search_pro", "search_pro_sogou", "search_pro_quark"
    ] = "search_std"
    files_enabled: bool = True
    documents_enabled: bool = True
    calculation_enabled: bool = True
    python_enabled: bool = False


class ToolGroup(Contract):
    id: str
    title: str
    description: str
    tools: list[str]
    enabled: bool
    status: Literal["ready", "disabled", "unavailable", "unconfigured"]
    detail: str = ""


class ToolSettings(Contract):
    preferences: ToolPreferences
    groups: list[ToolGroup]


class WorkspaceFile(Contract):
    name: str
    size: int
    updated_at: str


class FileUpload(Contract):
    name: str = Field(min_length=1, max_length=160)
    data: str = Field(max_length=6_700_000)
