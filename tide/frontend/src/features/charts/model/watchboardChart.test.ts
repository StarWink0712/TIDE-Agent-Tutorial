import { expect, it } from "vitest";
import { buildWatchboardChart, watchboardColors } from "./watchboardChart";
import type { Candle } from "../../market/api/types";
import { chartPalettes } from "./chartPalette";

it("uses the dark chart palette for the tooltip, grid and price series", () => {
  const palette = chartPalettes.dark;
  const chart = buildWatchboardChart([], "日K", 1, "candles", palette);
  expect(chart.tooltip).toMatchObject({
    backgroundColor: palette.surface,
    textStyle: { color: palette.text },
  });
  expect(chart.series).toMatchObject([
    { itemStyle: { color: palette.rise, color0: palette.fall } },
    {},
  ]);
});

it("maps OHLC to candles and uses red rises, green falls and an unmarked price line", () => {
  const candles: Candle[] = [
    {
      time: Date.UTC(2026, 10, 1),
      label: "",
      open: 100,
      close: 104,
      low: 98,
      high: 107,
      volume: 80,
      openInterest: 20,
    },
    {
      time: Date.UTC(2026, 10, 2),
      label: "",
      open: 104,
      close: 101,
      low: 99,
      high: 105,
      volume: 60,
      openInterest: 20,
    },
  ];
  const option = buildWatchboardChart(candles, "日K", 1, "candles");
  expect(option.series).toMatchObject([
    {
      type: "candlestick",
      data: [
        [100, 104, 98, 107],
        [104, 101, 99, 105],
      ],
      itemStyle: {
        color: watchboardColors.rise,
        color0: watchboardColors.fall,
      },
    },
    {
      type: "bar",
      data: [
        { value: 80, itemStyle: { color: watchboardColors.rise } },
        { value: 60, itemStyle: { color: watchboardColors.fall } },
      ],
    },
  ]);
  expect(option.xAxis).toMatchObject([
    { data: ["2026/11/01 08:00", "2026/11/02 08:00"] },
    {},
  ]);
  expect(
    buildWatchboardChart(candles, "1分钟", 1, "line").series,
  ).toMatchObject([
    {
      type: "line",
      showSymbol: false,
      data: [104, 101],
      lineStyle: { color: watchboardColors.line },
    },
    {},
  ]);
});
