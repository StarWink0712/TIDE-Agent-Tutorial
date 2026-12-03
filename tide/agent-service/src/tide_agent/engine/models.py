"""Explicit model clients for the three protocols exposed by TIDE settings."""

# 学习入口：第 01 章。providers.py 管配置与凭证，本文件把配置变成框架模型对象。
# protocol 是接口格式，不是厂商名称：一个厂商兼容 OpenAI 协议时也走 ChatOpenAI。
# endpoint、model_id、api_key 一起决定实际请求去哪，显示名称不参与路由。

from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

import httpx
from langchain_anthropic import ChatAnthropic
from langchain_core.language_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import ChatOpenAI
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, SecretStr, field_validator


class ModelConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)

    protocol: Literal["openai", "anthropic", "gemini"]
    model_id: str = Field(min_length=1, max_length=200)
    endpoint: HttpUrl
    max_input_tokens: int | None = Field(default=None, ge=1024, le=2_000_000)
    max_output_tokens: int = Field(default=4096, ge=1, le=131072)
    timeout_seconds: float = Field(default=60, ge=1, le=600)

    @field_validator("endpoint")
    @classmethod
    def endpoint_without_credentials(cls, value: HttpUrl) -> HttpUrl:
        if value.username or value.password or value.query or value.fragment:
            raise ValueError("模型地址不能包含用户名、密码、查询参数或片段。")
        return value


@dataclass(frozen=True)
class ModelBinding:
    # 把模型和它创建的 HTTP 客户端放在一起，TaskService.run 的 finally 统一关闭。
    # 不把网络资源散落在每个工具或页面中，取消任务时也能沿同一路径清理。
    chat: BaseChatModel
    profile_key: str
    clients: tuple[httpx.Client, httpx.AsyncClient] | None = None

    async def aclose(self) -> None:
        if self.clients:
            self.clients[0].close()
            await self.clients[1].aclose()
        if isinstance(self.chat, ChatGoogleGenerativeAI):
            await self.chat.aclose()


def create_model(config: ModelConfig, api_key: SecretStr) -> ModelBinding:
    """Construct a client without requesting the model or reading a saved key."""
    if not api_key.get_secret_value().strip():
        raise ValueError("请配置模型 API Key。")
    endpoint = str(config.endpoint).rstrip("/")
    chat: BaseChatModel
    clients = None
    if config.protocol != "gemini":
        clients = (httpx.Client(), httpx.AsyncClient())
    if config.protocol == "openai":
        chat = ChatOpenAI(
            model=config.model_id,
            api_key=api_key,
            base_url=endpoint,
            max_completion_tokens=config.max_output_tokens,
            timeout=config.timeout_seconds,
            max_retries=0,
            use_responses_api=False,
            stream_usage=False,
            http_client=clients[0] if clients else None,
            http_async_client=clients[1] if clients else None,
        )
        provider = "openai"
    elif config.protocol == "anthropic":
        chat = ChatAnthropic(
            model_name=config.model_id,
            api_key=api_key,
            base_url=endpoint,
            max_tokens_to_sample=config.max_output_tokens,
            timeout=config.timeout_seconds,
            max_retries=0,
            stop=None,
            http_client=clients[0] if clients else None,
            http_async_client=clients[1] if clients else None,
        )
        provider = "anthropic"
    else:
        url = urlsplit(endpoint)
        root, _, suffix = url.path.rpartition("/")
        api_version = suffix if suffix in {"v1", "v1beta"} else "v1beta"
        if suffix in {"v1", "v1beta"}:
            endpoint = urlunsplit(url._replace(path=root))
        chat = ChatGoogleGenerativeAI(
            model=config.model_id,
            api_key=api_key,
            base_url=endpoint,
            api_version=api_version,
            vertexai=False,
            max_output_tokens=config.max_output_tokens,
            timeout=config.timeout_seconds,
            max_retries=0,
        )
        provider = "google_genai"
    # 框架需要知道上下文容量，才能安排长对话的处理；未知模型要显式配置。
    # 容量、单次输出上限、请求超时各管一件事，都不是累计调用费用预算。
    if config.max_input_tokens is not None:
        chat.profile = {
            **(chat.profile or {}),
            "max_input_tokens": config.max_input_tokens,
        }
    if not chat.profile or not chat.profile.get("max_input_tokens"):
        raise ValueError("该模型未提供上下文容量，请配置 max_input_tokens。")
    return ModelBinding(
        chat=chat, profile_key=f"{provider}:{config.model_id}", clients=clients
    )
