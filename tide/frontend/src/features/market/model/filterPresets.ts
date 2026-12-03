import { configName, isRecord } from "../../../shared/lib/configValidation";
import type { MarketFilters } from "./filters";

export const filterPresetsKey = "tide.filter-presets.v1";
export interface FilterPreset {
  id: string;
  name: string;
  filters: MarketFilters;
}

function parseFilters(value: unknown): MarketFilters {
  if (!isRecord(value) || !isRecord(value.smart))
    throw new Error("常用筛选条件格式不正确。");
  const smart = value.smart;
  if (
    typeof value.exchange !== "string" ||
    value.exchange.length > 160 ||
    typeof value.group !== "string" ||
    value.group.length > 160 ||
    typeof value.query !== "string" ||
    value.query.length > 200 ||
    (value.kind !== "main" &&
      value.kind !== "future" &&
      value.kind !== "continuous") ||
    typeof value.onlyFavorites !== "boolean" ||
    (value.sortKey !== "change" &&
      value.sortKey !== "volumeValue" &&
      value.sortKey !== "positionValue") ||
    (value.direction !== "asc" && value.direction !== "desc") ||
    (smart.priceDirection !== "any" &&
      smart.priceDirection !== "up" &&
      smart.priceDirection !== "down") ||
    (smart.positionDirection !== "any" &&
      smart.positionDirection !== "increase" &&
      smart.positionDirection !== "decrease") ||
    (smart.minChange !== null &&
      (typeof smart.minChange !== "number" ||
        !Number.isFinite(smart.minChange))) ||
    (smart.minVolume !== null &&
      (typeof smart.minVolume !== "number" ||
        !Number.isFinite(smart.minVolume) ||
        smart.minVolume < 0))
  )
    throw new Error("常用筛选条件无效。");
  return {
    exchange: value.exchange,
    group: value.group,
    query: value.query,
    kind: value.kind,
    onlyFavorites: value.onlyFavorites,
    sortKey: value.sortKey,
    direction: value.direction,
    smart: {
      priceDirection: smart.priceDirection,
      positionDirection: smart.positionDirection,
      minChange: smart.minChange,
      minVolume: smart.minVolume,
    },
  };
}

export function parseFilterPresets(value: unknown): FilterPreset[] {
  if (!Array.isArray(value) || value.length > 500)
    throw new Error("常用筛选格式不正确或超过 500 条。");
  const presets = value.map((item): FilterPreset => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      item.id.length > 160
    )
      throw new Error("常用筛选标识不正确。");
    return {
      id: item.id,
      name: configName(item.name, "常用筛选名称"),
      filters: parseFilters(item.filters),
    };
  });
  if (
    new Set(presets.map(({ id }) => id)).size !== presets.length ||
    new Set(presets.map(({ name }) => name)).size !== presets.length
  )
    throw new Error("请填写不重复的名称和标识，最多 40 个字。");
  return presets;
}
