import { expect, it } from "vitest";
import { defaultChartConfig, parseChartConfig } from "./chartConfig";
import {
  defaultLayout,
  nearestSample,
  parseAnnotations,
  parseLayout,
  resolveLayout,
  shiftedAnchors,
  windowIndices,
} from "./chartTools";
import {
  exportBackup,
  inspectBackup,
  omitUnknownSymbols,
  workspaceDefaults,
} from "../../../app/workspaceConfig";

it("locates actual samples and aligns different periods by time, not indices", () => {
  expect(nearestSample([100, 200, 400], 310)).toBe(2);
  expect(nearestSample([100, 200, 400], 401)).toBeNull();
  expect(nearestSample([], 100)).toBeNull();
  expect(
    windowIndices([50, 200, 250, 450], { startTime: 100, endTime: 400 }),
  ).toEqual({ start: 1, end: 2 });
  expect(windowIndices([50, 450], { startTime: 100, endTime: 400 })).toBeNull();
});

it("moves annotations on sample timestamps and rounds prices to tick size", () => {
  const anchors = [
    { time: 200, price: 10.2 },
    { time: 400, price: 12.4 },
  ];
  expect(
    shiftedAnchors(
      anchors,
      { time: 200, price: 10 },
      { time: 400, price: 10.3 },
      [100, 200, 400, 800],
      0.2,
      1,
    ),
  ).toEqual([
    { time: 400, price: 10.6 },
    { time: 800, price: 12.8 },
  ]);
  expect(
    shiftedAnchors(
      anchors,
      { time: 100, price: 10 },
      { time: 800, price: 10 },
      [100, 200, 400, 800],
      0.2,
      1,
    ),
  ).toEqual(anchors);
});

it("accepts old chart backups and rejects invalid coordinates, IDs and layouts", () => {
  const { period, settings } = defaultChartConfig;
  expect(parseChartConfig({ period, settings })).toEqual(defaultChartConfig);
  const annotation = {
    id: "a",
    symbol: "CU",
    period: "日K",
    type: "horizontal",
    anchors: [{ time: 100, price: 10 }],
    text: "",
  };
  expect(parseAnnotations([annotation])).toEqual([annotation]);
  expect(() => parseAnnotations([annotation, annotation])).toThrow("重复");
  expect(() =>
    parseAnnotations([
      { ...annotation, anchors: [{ time: 100, price: Infinity }] },
    ]),
  ).toThrow("坐标");
  expect(() => parseAnnotations([{ ...annotation, type: "text" }])).toThrow(
    "不能为空",
  );
  expect(() =>
    parseLayout({ ...defaultLayout(), activeId: "missing" }),
  ).toThrow();
  expect(() => parseLayout({ ...defaultLayout(), count: 4 })).toThrow();
});

it("resolves URL changes into the active pane, linking only symbols when requested", () => {
  const original = resolveLayout(defaultLayout(), "CU", "日K");
  const selected = resolveLayout(
    { ...original, count: 2, activeId: "pane-2" },
    "AU",
    "15分钟",
  );
  expect(selected.panes[0]).toEqual(original.panes[0]);
  expect(selected.panes[1]).toMatchObject({ symbol: "AU", period: "15分钟" });
  const linked = resolveLayout(
    { ...selected, linkSymbol: true },
    "CU",
    "15分钟",
  );
  expect(linked.panes.every((pane) => pane.symbol === "CU")).toBe(true);
  expect(linked.panes[0].period).toBe("日K");
});

it("backs up annotations and panes and removes only unavailable symbol references", () => {
  const config = workspaceDefaults(["CU"]);
  config.chart.layout = {
    ...resolveLayout(defaultLayout(), "CU", "日K"),
    count: 2,
  };
  config.chart.layout.panes[1].symbol = "OLD";
  config.chart.annotations = [
    {
      id: "a",
      symbol: "OLD",
      period: "日K",
      type: "text",
      anchors: [{ time: 100, price: 10 }],
      text: "水平观察",
    },
  ];
  const preview = inspectBackup(exportBackup(config), ["CU"]);
  expect(preview.unknownSymbols).toEqual(["OLD"]);
  const cleaned = omitUnknownSymbols(preview.sections, ["CU"]);
  expect(cleaned.chart.annotations).toEqual([]);
  expect(cleaned.chart.layout.panes[1].symbol).toBe("");
  expect(cleaned.chart.layout.panes[0].symbol).toBe("CU");
  expect(parseChartConfig(cleaned.chart)).toEqual(cleaned.chart);
});
