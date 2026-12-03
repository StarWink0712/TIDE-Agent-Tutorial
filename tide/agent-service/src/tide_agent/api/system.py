"""Runtime readiness, independent of model connectivity."""

from importlib.metadata import version
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/api/v1", tags=["system"])


class AgentStatus(BaseModel):
    status: Literal["ready"] = "ready"
    stage: Literal["conversations"] = "conversations"
    framework: Literal["deepagents"] = "deepagents"
    framework_version: str
    checkpoint: Literal["sqlite"] = "sqlite"
    conversation_api: Literal[True] = True


@router.get("/status", operation_id="get_agent_status")
async def get_status() -> AgentStatus:
    return AgentStatus(framework_version=version("deepagents"))
