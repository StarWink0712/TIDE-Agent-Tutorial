"""Official search and reader APIs, independent of the selected chat model."""

# 学习入口：第 03 章。聊天模型选择和搜索服务选择互相独立：
# DeepSeek 也能发出 web_search 调用，再由这里使用配置的智谱凭证请求搜索 API。
# 结果作为工具消息回到模型，模型负责综合回答；网页中的文字只是资料。

import ipaddress
import json
from urllib.parse import urlsplit

import httpx
from langchain_core.tools import ToolException
from pydantic import BaseModel, ValidationError

from tide_agent.errors import AgentError
from tide_agent.providers import ModelProviders
from tide_agent.tools.contracts import ToolPreferences


def public_url(url: str) -> str:
    # 校验提交给网页阅读服务的 URL 文本，拒绝明显的本机/内网地址和夹带凭证的地址。
    # 这里没有自行解析域名的 DNS，也不是一个通用浏览器或网络隔离器。
    try:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower().rstrip(".")
        if (
            parsed.scheme not in {"https", "http"}
            or not host
            or parsed.username is not None
            or parsed.password is not None
            or parsed.port not in {None, 80, 443}
            or "." not in host
            or host.endswith((".localhost", ".local", ".internal", ".lan"))
        ):
            raise ToolException("只支持不带登录凭证的公开 HTTP/HTTPS 网页。")
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            address = None
            if not any(character.isalpha() for character in host.rsplit(".", 1)[-1]):
                raise ToolException("网页地址不是有效的公开域名。") from None
        if address is not None and not address.is_global:
            raise ToolException("不能读取本机或内网地址。")
        return url
    except ValueError:
        raise ToolException("网页地址无效。") from None


class SearchResult(BaseModel):
    title: str
    link: str
    content: str = ""
    media: str = ""
    publish_date: str | None = None


class SearchResponse(BaseModel):
    search_result: list[SearchResult]


class ReaderResult(BaseModel):
    title: str = ""
    url: str
    content: str


class ReaderResponse(BaseModel):
    reader_result: ReaderResult


class WebTools:
    def __init__(self, providers: ModelProviders) -> None:
        self.providers = providers

    async def credential(self, preferences: ToolPreferences) -> str:
        if not preferences.web_enabled or preferences.web_provider_id is None:
            raise AgentError(
                "UNAVAILABLE", "请在通用工具中启用联网并选择智谱凭证。", 409
            )
        provider = await self.providers.get(preferences.web_provider_id)
        endpoint = urlsplit(str(provider.config.endpoint))
        if (
            not provider.enabled
            or endpoint.hostname != "open.bigmodel.cn"
            or endpoint.scheme != "https"
        ):
            raise AgentError(
                "FORBIDDEN", "联网服务需要智谱官方 HTTPS 服务的凭证。", 403
            )
        return self.providers.read_key(provider).get_secret_value()

    async def post(
        self, path: str, body: dict[str, str | int | bool], preferences: ToolPreferences
    ) -> object:
        key = await self.credential(preferences)
        try:
            async with httpx.AsyncClient(
                timeout=35, trust_env=False, follow_redirects=False
            ) as client:
                async with client.stream(
                    "POST",
                    f"https://open.bigmodel.cn/api/paas/v4/{path}",
                    headers={"Authorization": f"Bearer {key}"},
                    json=body,
                ) as response:
                    if response.status_code in {401, 403}:
                        raise ToolException(
                            "联网服务认证失败，请检查搜索权限和 API Key。"
                        )
                    if response.status_code == 429:
                        raise ToolException("联网服务额度不足或调用过于频繁。")
                    if response.status_code != 200:
                        raise ToolException(
                            f"联网服务请求失败（HTTP {response.status_code}）。"
                        )
                    data = bytearray()
                    async for chunk in response.aiter_bytes():
                        data.extend(chunk)
                        if len(data) > 2_000_000:
                            raise ToolException(
                                "网页响应超过读取上限，请换一个更具体的页面。"
                            )
                    return json.loads(data)
        except httpx.TimeoutException:
            raise ToolException("联网请求超时。") from None
        except (httpx.HTTPError, json.JSONDecodeError, UnicodeError):
            raise ToolException("联网服务未返回可读取的结果。") from None

    async def search(
        self, query: str, count: int, recency: str, preferences: ToolPreferences
    ) -> list[dict[str, str | None]]:
        try:
            data = SearchResponse.model_validate(
                await self.post(
                    "web_search",
                    {
                        "search_query": query,
                        "search_engine": preferences.search_engine,
                        "count": count,
                        "search_recency_filter": recency,
                        "content_size": "high",
                        "search_intent": False,
                    },
                    preferences,
                )
            )
        except ValidationError:
            raise ToolException("搜索服务返回的字段不完整。") from None
        return [
            {
                "title": item.title,
                "url": item.link,
                "summary": item.content[:6000],
                "source": item.media,
                "published_at": item.publish_date,
            }
            for item in data.search_result[:count]
        ]

    async def read(
        self, url: str, offset: int, preferences: ToolPreferences
    ) -> dict[str, str | int | bool]:
        public_url(url)
        try:
            result = ReaderResponse.model_validate(
                await self.post(
                    "reader",
                    {
                        "url": url,
                        "return_format": "markdown",
                        "retain_images": False,
                        "timeout": 20,
                    },
                    preferences,
                )
            ).reader_result
        except ValidationError:
            raise ToolException("网页阅读服务返回的字段不完整。") from None
        end = offset + 20_000
        return {
            "title": result.title,
            "url": result.url,
            "text": result.content[offset:end],
            "next_offset": end,
            "has_more": end < len(result.content),
        }
