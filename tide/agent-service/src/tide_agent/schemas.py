"""Product contracts, separate from framework checkpoint state."""

# 学习入口：第 02、04、06 章。先区分几个经常混淆的编号：
# conversation_id = 左侧的一条对话；StartTask.id = 一次发送；thread_id = 框架历史；
# checkpoint_id = 历史中的恢复位置；Event.sequence = 某次任务内部的事件顺序。
# 这些产品契约经 API 与前端交换，LangGraph 的内部消息结构不直接成为前端协议。

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, JsonValue, SecretStr

from tide_agent.engine.models import ModelConfig

Identifier = Annotated[str, Field(min_length=1, max_length=100, pattern=r"^[\w.-]+$")]
Status = Literal[
    "queued", "running", "awaiting_approval", "completed", "failed", "stopped"
]
TERMINAL = {"completed", "failed", "stopped"}


def now() -> str:
    return datetime.now(UTC).isoformat()


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProviderInput(Contract):
    name: str = Field(min_length=1, max_length=80)
    config: ModelConfig
    enabled: bool = True
    expected_revision: int = Field(ge=0)
    api_key: SecretStr | None = None
    remember_key: bool = True


class Provider(Contract):
    # 可持久化、可返回页面的配置中没有 API Key 正文；credential_id 只是钥匙串索引。
    id: Identifier
    name: str
    config: ModelConfig
    enabled: bool
    revision: int
    credential_storage: Literal["session", "keyring", "none"]
    has_key: bool = False
    credential_id: str = Field(default_factory=lambda: str(uuid4()))


class ProviderSettings(Contract):
    providers: list[Provider]
    default_provider: str | None


class ContentReference(Contract):
    id: Identifier
    revision: int = Field(ge=1)


class SkillSelection(Contract):
    id: Identifier
    revision: int = Field(ge=1)


class SkillSnapshot(SkillSelection):
    name: str
    identifier: str
    version: str
    commit: str = ""


class StartTask(Contract):
    # 浏览器只提交用户输入和配置版本引用，运行状态、框架历史位置由服务端决定。
    id: Identifier
    conversation_id: Identifier
    question: str = Field(min_length=1, max_length=6000)
    provider_id: Identifier
    model_revision: int = Field(ge=1)
    context_text: str = Field(default="", max_length=32000)
    content: ContentReference | None = None
    skills: list[SkillSelection] = Field(default_factory=list, max_length=16)


class Event(Contract):
    task_id: str
    event_id: str
    sequence: int
    at: str
    type: str
    data: dict[str, JsonValue] = Field(default_factory=dict)


class PendingCall(Contract):
    id: str
    name: str
    arguments: dict[str, JsonValue]
    decision: Literal["approve", "deny"] | None = None


class TaskRecord(Contract):
    # 服务端把请求与当时的模型、Skill、历史起点打包，形成可追踪的一轮执行记录。
    request: StartTask
    provider: Provider
    thread_id: str
    base_checkpoint: str | None = None
    status: Status = "queued"
    created_at: str = Field(default_factory=now)
    ended_at: str | None = None
    pending: list[PendingCall] = Field(default_factory=list)
    events: list[Event] = Field(default_factory=list)
    skills: list[SkillSnapshot] = Field(default_factory=list)


class Conversation(Contract):
    # 一个对话串起多轮任务；queue 存尚未派发的请求，checkpoint 指向已完成的历史。
    id: str
    title: str
    created_at: str
    updated_at: str
    archived: bool = False
    thread_id: str
    checkpoint_id: str | None = None
    queue: list[TaskRecord] = Field(default_factory=list)
    queue_revision: int = 0
    queue_paused: bool = False
    queue_reason: str = ""
    interrupt_task_id: str | None = None
    queue_after_task_id: str | None = None


class EnqueueTask(Contract):
    request: StartTask
    interrupt: bool = False


class QueueControl(Contract):
    expected_revision: int = Field(ge=0)
    action: Literal["pause", "resume", "remove", "up", "down"]
    item_id: Identifier | None = None


class ConversationPatch(Contract):
    title: str = Field(max_length=200)
    archived: bool


class Decision(Contract):
    call_id: str
    decision: Literal["approve", "deny"]
