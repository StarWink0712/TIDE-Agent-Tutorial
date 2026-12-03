import {
  configName,
  isRecord,
  stringList,
} from "../../../shared/lib/configValidation";
import { periods } from "../../charts/model/periods.js";
import { parseFilterPresets, type FilterPreset } from "./filterPresets";

export const quoteColumnDefinitions = [
  { key: "price", label: "最新价" },
  { key: "change", label: "涨跌幅" },
  { key: "changeAmount", label: "涨跌" },
  { key: "previousSettlement", label: "昨结" },
  { key: "open", label: "开盘" },
  { key: "high", label: "最高" },
  { key: "low", label: "最低" },
  { key: "volumeValue", label: "成交量" },
  { key: "positionValue", label: "持仓量" },
  { key: "positionChange", label: "日增仓" },
];
export interface WatchlistGroup {
  id: string;
  name: string;
  symbols: string[];
}
export interface ComparisonPreset {
  id: string;
  name: string;
  symbols: string[];
  period: string;
  count: number;
}
export interface QuoteColumn {
  key: string;
  visible: boolean;
}
export interface SpreadPreset {
  id: string;
  name: string;
  a: string;
  b: string;
  period: string;
  count: number;
}
export interface MarketConfig {
  favorites: string[];
  groups: WatchlistGroup[];
  columns: QuoteColumn[];
  comparisons: ComparisonPreset[];
  spreads: SpreadPreset[];
  filterPresets: FilterPreset[];
}
export const defaultColumns = quoteColumnDefinitions.map(({ key }) => ({
  key,
  visible: true,
}));
export function defaultMarketConfig(favorites: string[]): MarketConfig {
  return {
    favorites: [...favorites],
    groups: [],
    columns: defaultColumns.map((column) => ({ ...column })),
    comparisons: [],
    spreads: [],
    filterPresets: [],
  };
}
export function parseMarketConfig(value: unknown): MarketConfig {
  if (
    !isRecord(value) ||
    !Array.isArray(value.groups) ||
    !Array.isArray(value.columns) ||
    !Array.isArray(value.comparisons)
  )
    throw new Error("自选配置格式不正确。");
  const favorites = stringList(value.favorites, "自选合约");
  const groups = value.groups.map((item): WatchlistGroup => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      ["all", "ungrouped"].includes(item.id)
    )
      throw new Error("分组标识不正确。");
    const symbols = stringList(item.symbols, "分组合约");
    if (symbols.some((id) => !favorites.includes(id)))
      throw new Error("分组合约必须包含在自选中。");
    return { id: item.id, name: configName(item.name, "分组名称"), symbols };
  });
  const columns = value.columns.map((item): QuoteColumn => {
    if (
      !isRecord(item) ||
      typeof item.key !== "string" ||
      !quoteColumnDefinitions.some(({ key }) => key === item.key) ||
      typeof item.visible !== "boolean"
    )
      throw new Error("报价列配置不正确。");
    return { key: item.key, visible: item.visible };
  });
  if (
    columns.length !== defaultColumns.length ||
    new Set(columns.map(({ key }) => key)).size !== columns.length ||
    !columns.some(({ visible }) => visible)
  )
    throw new Error("报价列不完整或没有可见数值列。");
  const comparisons = value.comparisons.map((item): ComparisonPreset => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.period !== "string" ||
      !periods.includes(item.period) ||
      typeof item.count !== "number" ||
      ![0, 20, 60].includes(item.count)
    )
      throw new Error("对比组合格式不正确。");
    const symbols = stringList(item.symbols, "对比合约");
    if (symbols.length < 2 || symbols.length > 4)
      throw new Error("对比组合需包含 2–4 个不同合约。");
    return {
      id: item.id,
      name: configName(item.name, "组合名称"),
      symbols,
      period: item.period,
      count: item.count,
    };
  });
  if (value.spreads !== undefined && !Array.isArray(value.spreads))
    throw new Error("价差观察组合格式不正确。");
  const spreads = (value.spreads || []).map((item: unknown): SpreadPreset => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.a !== "string" ||
      !item.a ||
      typeof item.b !== "string" ||
      !item.b ||
      item.a === item.b ||
      typeof item.period !== "string" ||
      !periods.includes(item.period) ||
      typeof item.count !== "number" ||
      ![0, 20, 60].includes(item.count)
    )
      throw new Error("价差观察组合需包含不同的 A/B 腿、有效周期与范围。");
    return {
      id: item.id,
      name: configName(item.name, "观察组合名称"),
      a: item.a,
      b: item.b,
      period: item.period,
      count: item.count,
    };
  });
  for (const [items, label] of [
    [groups, "分组"],
    [comparisons, "组合"],
    [spreads, "价差观察组合"],
  ] as const) {
    if (
      new Set(items.map(({ id }) => id)).size !== items.length ||
      new Set(items.map(({ name }) => name)).size !== items.length
    )
      throw new Error(`${label}名称或标识重复。`);
  }
  if (groups.some(({ name }) => ["全部自选", "未分组"].includes(name)))
    throw new Error("请使用其他分组名称。");
  return {
    favorites,
    groups,
    columns,
    comparisons,
    spreads,
    filterPresets: parseFilterPresets(
      value.filterPresets === undefined ? [] : value.filterPresets,
    ),
  };
}
export function groupSymbols(config: MarketConfig, groupId: string): string[] {
  if (groupId === "ungrouped")
    return config.favorites.filter(
      (id) => !config.groups.some((group) => group.symbols.includes(id)),
    );
  return (
    config.groups.find(({ id }) => id === groupId)?.symbols ?? config.favorites
  );
}
