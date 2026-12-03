"""Versioned, non-executable content shared with the assistant workspace."""

# 学习入口：第 07 章。kind 是内容类型开关，决定允许哪些字段以及前端用哪个渲染器。
# 看板保存“看哪些合约、显示哪些列”，不保存随时变化的报价；代码正文只是展示内容。
# 工具传入 ContentInput，存储层追加 ContentVersion，前端得到带历史的 ContentItem。

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from tide_agent.schemas import Contract, Identifier


class Watchboard(Contract):
    kind: Literal["watchboard"]
    symbols: list[Annotated[str, Field(min_length=1, max_length=128)]] = Field(
        min_length=1, max_length=16
    )
    columns: list[Literal["last", "bid", "ask", "change", "position"]] = Field(
        min_length=1, max_length=5
    )
    period: Literal["1分钟", "日K"]

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len(set(self.symbols)) != len(self.symbols) or len(set(self.columns)) != len(
            self.columns
        ):
            raise ValueError("合约与报价列不能重复。")
        return self


class Document(Contract):
    kind: Literal["document"]
    text: str = Field(max_length=200_000)
    format: Literal["markdown", "text"]


class Code(Contract):
    kind: Literal["code"]
    text: str = Field(max_length=200_000)
    language: Literal["python", "json", "text"]


ContentBody = Annotated[Watchboard | Document | Code, Field(discriminator="kind")]


class ContentInput(Contract):
    title: str = Field(min_length=1, max_length=80)
    body: ContentBody
    expected_revision: int = Field(ge=0)


class ContentVersion(Contract):
    revision: int = Field(ge=1)
    title: str
    body: ContentBody
    updated_at: str


class ContentItem(Contract):
    id: Identifier
    conversation_id: Identifier
    versions: list[ContentVersion]
