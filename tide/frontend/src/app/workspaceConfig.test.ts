import { describe, expect, it } from "vitest";
import {
  exportBackup,
  inspectBackup,
  omitUnknownSymbols,
  parseWorkspaceConfig,
  workspaceDefaults,
} from "./workspaceConfig";
import { groupSymbols } from "../features/market/model/workspaceConfig";

const symbols = ["SHFE.cu2701", "DCE.m2701"];
describe("workspace configuration boundary", () => {
  it("creates independent default configuration values", () => {
    const first = workspaceDefaults(symbols);
    first.display.compact = true;
    first.chart.settings.params.maFast = 15;
    first.market.columns[0].visible = false;
    const second = workspaceDefaults(symbols);
    expect(second.display.compact).toBe(false);
    expect(second.chart.settings.params.maFast).toBe(5);
    expect(second.market.columns[0].visible).toBe(true);
  });
  it("round trips only allowed fields", () => {
    const defaults = workspaceDefaults(symbols);
    const source = {
      ...defaults,
      credentials: { apiKey: "secret" },
      market: { ...defaults.market, password: "secret" },
      chart: {
        ...defaults.chart,
        settings: {
          ...defaults.chart.settings,
          params: { ...defaults.chart.settings.params, secret: 123 },
        },
      },
    };
    const text = exportBackup(source);
    expect(text).not.toMatch(/secret|credentials|password|apiKey/);
    expect(inspectBackup(text, symbols).sections).toEqual(defaults);
  });
  it("identifies unknown symbols and requires explicit sanitization", () => {
    const defaults = workspaceDefaults([...symbols, "MISSING"]);
    defaults.market.groups = [
      { id: "metals", name: "金属", symbols: [symbols[0], "MISSING"] },
    ];
    defaults.market.comparisons = [
      {
        id: "pair",
        name: "观察",
        symbols: [symbols[0], "MISSING"],
        period: "日K",
        count: 20,
      },
    ];
    const preview = inspectBackup(exportBackup(defaults), symbols);
    expect(preview.unknownSymbols).toEqual(["MISSING"]);
    expect(preview.sections.market.favorites).toContain("MISSING");
    const clean = omitUnknownSymbols(preview.sections, symbols);
    expect(clean.market.groups[0].symbols).toEqual([symbols[0]]);
    expect(clean.market.comparisons).toEqual([]);
    expect(preview.sections.market.comparisons).toHaveLength(1);
  });
  it("rejects wrong versions, duplicates, missing columns and invalid parameters", () => {
    const defaults = workspaceDefaults(symbols);
    expect(() =>
      parseWorkspaceConfig({ schemaVersion: 2, sections: defaults }),
    ).toThrow(/版本/);
    const parse = (market = defaults.market, chart = defaults.chart) =>
      parseWorkspaceConfig({
        schemaVersion: 1,
        sections: { ...defaults, market, chart },
      });
    expect(() =>
      parse({ ...defaults.market, favorites: [symbols[0], symbols[0]] }),
    ).toThrow();
    expect(() => parse({ ...defaults.market, columns: [] })).toThrow(/报价列/);
    expect(() =>
      parse({
        ...defaults.market,
        columns: defaults.market.columns.map((column) => ({
          ...column,
          visible: false,
        })),
      }),
    ).toThrow();
    expect(() =>
      parse({
        ...defaults.market,
        groups: [
          { id: "one", name: "金属", symbols: [] },
          { id: "two", name: "金属", symbols: [] },
        ],
      }),
    ).toThrow(/重复/);
    expect(() =>
      parse({
        ...defaults.market,
        groups: [{ id: "one", name: "金属", symbols: ["outside"] }],
      }),
    ).toThrow(/必须包含/);
    expect(() =>
      parse(defaults.market, {
        ...defaults.chart,
        settings: {
          ...defaults.chart.settings,
          params: { ...defaults.chart.settings.params, macdFast: 50 },
        },
      }),
    ).toThrow(/指标/);
    expect(() =>
      parse({
        ...defaults.market,
        comparisons: [
          { id: "pair", name: "观察", symbols, period: "wrong", count: 20 },
        ],
      }),
    ).toThrow();
  });
  it("keeps group order separate from all favorites and derives ungrouped", () => {
    const config = workspaceDefaults(symbols).market;
    config.groups = [
      { id: "pair", name: "组合", symbols: [symbols[1], symbols[0]] },
    ];
    expect(groupSymbols(config, "all")).toEqual(symbols);
    expect(groupSymbols(config, "pair")).toEqual([...symbols].reverse());
    expect(groupSymbols(config, "ungrouped")).toEqual([]);
    expect(groupSymbols({ ...config, groups: [] }, "ungrouped")).toEqual(
      symbols,
    );
  });
});
