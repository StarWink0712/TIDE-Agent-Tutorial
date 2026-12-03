"""Version-one workspace document, compatible with existing browser exports."""

from typing import Annotated, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic.alias_generators import to_camel

Identifier = Annotated[str, StringConstraints(min_length=1, max_length=160)]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)
]
Period = Literal["分时", "5分钟", "15分钟", "1小时", "日K", "周K", "月K", "年K"]
Count = Literal[0, 20, 60]
PaneId = Literal["pane-1", "pane-2", "pane-3", "pane-4"]
QuoteKey = Literal[
    "price",
    "change",
    "changeAmount",
    "previousSettlement",
    "open",
    "high",
    "low",
    "volumeValue",
    "positionValue",
    "positionChange",
]
Window = Annotated[int, Field(ge=2, le=60)]


def unique(values: list[str], label: str) -> None:
    if len(set(values)) != len(values):
        raise ValueError(f"{label}不能重复。")


class DocumentModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        allow_inf_nan=False,
        alias_generator=to_camel,
        populate_by_name=True,
    )


class WatchlistGroup(DocumentModel):
    id: Identifier
    name: Name
    symbols: list[Identifier] = Field(max_length=5000)

    @model_validator(mode="after")
    def valid_group(self) -> Self:
        unique(self.symbols, "分组合约")
        if self.id in {"all", "ungrouped"} or self.name in {"全部自选", "未分组"}:
            raise ValueError("分组标识或名称已保留。")
        return self


class QuoteColumn(DocumentModel):
    key: QuoteKey
    visible: bool


class Comparison(DocumentModel):
    id: Identifier
    name: Name
    symbols: list[Identifier] = Field(min_length=2, max_length=4)
    period: Period
    count: Count

    @model_validator(mode="after")
    def valid_symbols(self) -> Self:
        unique(self.symbols, "对比合约")
        return self


class Spread(DocumentModel):
    id: Identifier
    name: Name
    a: Identifier
    b: Identifier
    period: Period
    count: Count

    @model_validator(mode="after")
    def different_legs(self) -> Self:
        if self.a == self.b:
            raise ValueError("价差两腿必须是不同合约。")
        return self


class SmartConditions(DocumentModel):
    price_direction: Literal["any", "up", "down"]
    position_direction: Literal["any", "increase", "decrease"]
    min_change: float | None
    min_volume: float | None = Field(ge=0)


class MarketFilters(DocumentModel):
    exchange: str = Field(max_length=160)
    group: str = Field(max_length=160)
    kind: Literal["main", "future", "continuous"]
    query: str = Field(max_length=200)
    only_favorites: bool
    sort_key: Literal["change", "volumeValue", "positionValue"]
    direction: Literal["asc", "desc"]
    smart: SmartConditions


class FilterPreset(DocumentModel):
    id: Identifier
    name: Name
    filters: MarketFilters


class MarketConfig(DocumentModel):
    favorites: list[Identifier] = Field(max_length=5000)
    groups: list[WatchlistGroup] = Field(max_length=100)
    columns: list[QuoteColumn] = Field(min_length=10, max_length=10)
    comparisons: list[Comparison] = Field(max_length=500)
    spreads: list[Spread] = Field(default_factory=list, max_length=500)
    filter_presets: list[FilterPreset] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def valid_market(self) -> Self:
        unique(self.favorites, "自选合约")
        unique([column.key for column in self.columns], "报价列")
        if not any(column.visible for column in self.columns):
            raise ValueError("至少保留一个报价列。")
        favorites = set(self.favorites)
        for group in self.groups:
            if not set(group.symbols) <= favorites:
                raise ValueError("分组合约必须包含在自选中。")
        for items in (self.groups, self.comparisons, self.spreads, self.filter_presets):
            unique([item.id for item in items], "标识")
            unique([item.name for item in items], "名称")
        return self


class IndicatorEnabled(DocumentModel):
    ma: bool
    boll: bool
    volume: bool
    open_interest: bool
    macd: bool
    rsi: bool


class IndicatorParams(DocumentModel):
    ma_fast: Window
    ma_medium: Window
    ma_slow: Window
    boll_period: Window
    boll_multiplier: float = Field(ge=0.5, le=5, multiple_of=0.5)
    macd_fast: Window
    macd_slow: Window
    macd_signal: Window
    rsi_period: Window

    @model_validator(mode="after")
    def ordered_macd(self) -> Self:
        if self.macd_fast >= self.macd_slow:
            raise ValueError("MACD 快线必须小于慢线。")
        return self


class IndicatorSettings(DocumentModel):
    enabled: IndicatorEnabled
    params: IndicatorParams


class Anchor(DocumentModel):
    time: float = Field(ge=-8.64e15, le=8.64e15)
    price: float


class Annotation(DocumentModel):
    id: Identifier
    symbol: Identifier
    period: Period
    type: Literal["horizontal", "trend", "text"]
    anchors: list[Anchor] = Field(min_length=1, max_length=2)
    text: str = Field(max_length=120)

    @model_validator(mode="after")
    def valid_annotation(self) -> Self:
        if len(self.anchors) != (2 if self.type == "trend" else 1):
            raise ValueError("标注锚点数量不正确。")
        if self.type == "text" and not self.text.strip():
            raise ValueError("文字标注不能为空。")
        return self


class Pane(DocumentModel):
    id: PaneId
    symbol: str = Field(max_length=160)
    period: Period


class ChartLayout(DocumentModel):
    count: Literal[1, 2, 4]
    panes: list[Pane] = Field(max_length=4)
    active_id: PaneId
    link_symbol: bool
    link_time: bool

    @model_validator(mode="after")
    def valid_layout(self) -> Self:
        if len(self.panes) not in {0, 4} or any(
            pane.id != f"pane-{index + 1}" for index, pane in enumerate(self.panes)
        ):
            raise ValueError("图格顺序或数量不正确。")
        if self.count == 1:
            if self.active_id != "pane-1":
                raise ValueError("单图必须激活第一个图格。")
        elif self.active_id not in {pane.id for pane in self.panes[: self.count]}:
            raise ValueError("激活图格不在布局内。")
        return self


class ChartConfig(DocumentModel):
    period: Period
    settings: IndicatorSettings
    annotations: list[Annotation] = Field(default_factory=list, max_length=10000)
    layout: ChartLayout

    @model_validator(mode="after")
    def distinct_annotations(self) -> Self:
        unique([annotation.id for annotation in self.annotations], "标注标识")
        return self


class WorkspaceLayout(DocumentModel):
    watchlist_width: float = Field(default=206, ge=160, le=320)
    research_width: float = Field(default=306, ge=240, le=480)
    conversation_width: float = Field(default=236, ge=200, le=360)
    content_width: float = Field(default=56, ge=40, le=65)
    watchlist_open: bool = True
    order_book_open: bool = True
    conversation_open: bool = True
    rankings_open: bool = False


class DisplayConfig(DocumentModel):
    show_agent: bool
    compact: bool
    theme: Literal["light", "dark"] = "light"
    layout: WorkspaceLayout = Field(default_factory=WorkspaceLayout)


class AlertRule(DocumentModel):
    id: Identifier
    activation_id: Identifier
    name: Name
    symbol: Identifier
    operator: Literal["gte", "lte"]
    threshold: float
    expires_at: AwareDatetime = Field(strict=False)
    enabled: bool


class AlertConfig(DocumentModel):
    rules: list[AlertRule] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def distinct_rules(self) -> Self:
        unique([rule.id for rule in self.rules], "提醒标识")
        return self


class Sections(DocumentModel):
    market: MarketConfig
    chart: ChartConfig
    display: DisplayConfig
    alerts: AlertConfig = Field(default_factory=AlertConfig)


class WorkspaceDocument(DocumentModel):
    schema_version: Literal[1]
    sections: Sections


class WorkspaceSnapshot(BaseModel):
    revision: int
    document: WorkspaceDocument | None
    updated_at: AwareDatetime | None
    migration_source: Literal["browser_v1"] | None


class WorkspaceWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_revision: int = Field(ge=0)
    document: WorkspaceDocument
    migration_source: Literal["browser_v1"] | None = None
