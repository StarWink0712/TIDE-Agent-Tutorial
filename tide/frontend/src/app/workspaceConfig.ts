import { isRecord } from "../shared/lib/configValidation";
import { workspaceConfigKey } from "../shared/lib/configStore";
import {
  filterPresetsKey,
  parseFilterPresets,
} from "../features/market/model/filterPresets";
import {
  defaultAlertConfig,
  parseAlertConfig,
  validAlertPrice,
} from "../features/alerts/model/rules";
import type { MarketContract } from "../features/market/api/types";
import { spreadEligibility } from "../features/market/model/futuresResearch";
import {
  defaultMarketConfig,
  parseMarketConfig,
} from "../features/market/model/workspaceConfig";
import {
  defaultChartConfig,
  parseChartConfig,
} from "../features/charts/model/chartConfig";
import {
  defaultDisplayConfig,
  parseDisplayConfig,
} from "../features/settings/model/displayConfig";

export function workspaceDefaults(favorites: string[]) {
  return {
    market: defaultMarketConfig(favorites),
    chart: parseChartConfig(defaultChartConfig),
    display: parseDisplayConfig(defaultDisplayConfig),
    alerts: defaultAlertConfig(),
  };
}
export function parseWorkspaceConfig(value: unknown) {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    !isRecord(value.sections)
  )
    throw new Error("配置文件格式或版本不受支持。");
  return {
    market: parseMarketConfig(value.sections.market),
    chart: parseChartConfig(value.sections.chart),
    display: parseDisplayConfig(value.sections.display),
    alerts:
      value.sections.alerts === undefined
        ? defaultAlertConfig()
        : parseAlertConfig(value.sections.alerts),
  };
}
export type WorkspaceConfig = ReturnType<typeof parseWorkspaceConfig>;

export function readBrowserWorkspace(
  defaults: WorkspaceConfig,
): WorkspaceConfig | null {
  const raw = localStorage.getItem(workspaceConfigKey);
  const value: unknown = raw === null ? null : JSON.parse(raw);
  const sections = raw === null ? defaults : parseWorkspaceConfig(value);
  const hasPresets =
    isRecord(value) &&
    isRecord(value.sections) &&
    isRecord(value.sections.market) &&
    value.sections.market.filterPresets !== undefined;
  if (hasPresets) return sections;
  const legacy = localStorage.getItem(filterPresetsKey);
  if (legacy === null) return raw === null ? null : sections;
  return {
    ...sections,
    market: {
      ...sections.market,
      filterPresets: parseFilterPresets(JSON.parse(legacy)),
    },
  };
}
export function inspectBackup(
  text: string,
  available: string[] | null,
  contracts?: MarketContract[],
) {
  const value: unknown = JSON.parse(text);
  const sections = parseWorkspaceConfig(value);
  for (const spread of sections.market.spreads) {
    const a = contracts?.find((item) => item.id === spread.a);
    const b = contracts?.find((item) => item.id === spread.b);
    const error = a && b ? spreadEligibility(a, b) : "";
    if (error) throw new Error(`观察组合「${spread.name}」：${error}`);
  }
  for (const rule of sections.alerts.rules) {
    const contract = contracts?.find((item) => item.id === rule.symbol);
    if (
      contract &&
      (contract.kind !== "future" || !validAlertPrice(rule.threshold, contract))
    )
      throw new Error(`提醒「${rule.name}」的月份合约或价格精度不正确。`);
  }
  const symbols = [
    ...sections.market.favorites,
    ...sections.market.comparisons.flatMap((item) => item.symbols),
    ...sections.market.spreads.flatMap((item) => [item.a, item.b]),
    ...sections.alerts.rules.map((rule) => rule.symbol),
    ...sections.chart.annotations.map((item) => item.symbol),
    ...sections.chart.layout.panes.map((item) => item.symbol).filter(Boolean),
  ];
  return {
    sections,
    unknownSymbols: [
      ...new Set(
        available ? symbols.filter((id) => !available.includes(id)) : [],
      ),
    ],
  };
}
export function omitUnknownSymbols(
  sections: WorkspaceConfig,
  available: string[],
): WorkspaceConfig {
  const keep = (id: string) => available.includes(id);
  return {
    ...sections,
    chart: {
      ...sections.chart,
      annotations: sections.chart.annotations.filter((item) =>
        keep(item.symbol),
      ),
      layout: {
        ...sections.chart.layout,
        panes: sections.chart.layout.panes.map((pane) => ({
          ...pane,
          symbol: keep(pane.symbol) ? pane.symbol : "",
        })),
      },
    },
    alerts: {
      rules: sections.alerts.rules.filter((rule) => keep(rule.symbol)),
    },
    market: {
      ...sections.market,
      favorites: sections.market.favorites.filter(keep),
      groups: sections.market.groups.map((group) => ({
        ...group,
        symbols: group.symbols.filter(keep),
      })),
      comparisons: sections.market.comparisons
        .map((item) => ({ ...item, symbols: item.symbols.filter(keep) }))
        .filter((item) => item.symbols.length >= 2),
      spreads: sections.market.spreads.filter(
        (item) => keep(item.a) && keep(item.b),
      ),
    },
  };
}
export function exportBackup(sections: unknown) {
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      sections: parseWorkspaceConfig({ schemaVersion: 1, sections }),
    },
    null,
    2,
  );
}
