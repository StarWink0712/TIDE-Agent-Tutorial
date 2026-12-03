import { test } from "vitest";
import assert from "node:assert/strict";
import { contracts, generateCandles } from "../../../mocks/market.js";
import { periods } from "./periods.js";
import { marketContracts } from "../../../mocks/marketCatalog.js";
import { buildChartModel } from "./chartModel.js";
import { defaultChartSettings } from "./indicators.js";
import { marketTime } from "../../../shared/lib/formatTime";
import { chartPalettes } from "./chartPalette";

test("theme changes colors without changing samples, zoom or annotation geometry", () => {
  const candles = generateCandles(contracts[0], "日K");
  const make = (palette) =>
    buildChartModel(
      candles,
      contracts[0],
      "日K",
      defaultChartSettings,
      null,
      palette,
    );
  const light = make(chartPalettes.light);
  const dark = make(chartPalettes.dark);
  assert.deepEqual(light.times, dark.times);
  assert.deepEqual(light.option.grid, dark.option.grid);
  assert.deepEqual(light.option.series[0].data, dark.option.series[0].data);
  assert.equal(dark.option.series[0].itemStyle.color, chartPalettes.dark.rise);
  assert.equal(dark.option.series[0].itemStyle.color0, chartPalettes.dark.fall);
  assert.equal(dark.option.tooltip.backgroundColor, chartPalettes.dark.surface);
  assert.equal(dark.option.tooltip.textStyle.color, chartPalettes.dark.text);
  assert.deepEqual(light.option.dataZoom[0], dark.option.dataZoom[0]);
});

test("uses unique timestamps and preserves date labels after zooming across repeated intraday labels", () => {
  const candles = generateCandles(contracts[0], "日K").map((candle) => ({
    ...candle,
    label: "14:55",
  }));
  const { option } = buildChartModel(
    candles,
    contracts[0],
    "日K",
    defaultChartSettings,
  );
  const axis = option.xAxis[0];
  assert.equal(new Set(axis.data).size, candles.length);
  assert.equal(axis.axisLabel.formatter(axis.data.at(-1), 0), "11/30");
  assert.equal(
    axis.axisPointer.label.formatter({ value: axis.data.at(-1) }),
    marketTime(candles.at(-1).time),
  );
});

test("open interest fixtures are positive, repeatable and end at the quote position", () => {
  for (const contract of marketContracts) {
    for (const period of periods) {
      const candles = generateCandles(contract, period);
      assert.equal(candles.at(-1).openInterest, contract.positionValue);
      assert.ok(
        candles.every(
          (candle) =>
            Number.isInteger(candle.openInterest) && candle.openInterest > 0,
        ),
      );
      assert.deepEqual(candles, generateCandles(contract, period));
    }
  }
});

test("calendar chart axes show year/month and year with finite candle series", () => {
  for (const [period, label] of [
    ["月K", "2026/11"],
    ["年K", "2026"],
  ]) {
    const candles = generateCandles(contracts[0], period);
    const { option } = buildChartModel(
      candles,
      contracts[0],
      period,
      defaultChartSettings,
    );
    const axis = option.xAxis.at(-1);
    assert.equal(axis.axisLabel.formatter(axis.data.at(-1)), label);
    assert.equal(option.series[0].type, "candlestick");
    for (const series of option.series) {
      assert.equal(series.data.length, candles.length);
      assert.ok(
        series.data
          .flat()
          .every((value) => value === null || Number.isFinite(value)),
      );
    }
  }
});

test("every indicator combination has aligned grids, series and zoom axes", () => {
  const keys = Object.keys(defaultChartSettings.enabled);
  for (let mask = 0; mask < 64; mask++) {
    const enabled = Object.fromEntries(
      keys.map((key, index) => [key, Boolean(mask & (1 << index))]),
    );
    for (const period of ["日K", "分时"]) {
      const data = generateCandles(contracts[0], period);
      const model = buildChartModel(data, contracts[0], period, {
        ...defaultChartSettings,
        enabled,
      });
      const { grid, xAxis, yAxis, dataZoom, series } = model.option;
      assert.equal(grid.length, 1 + model.panels.length);
      assert.equal(xAxis.length, grid.length);
      assert.equal(yAxis.length, grid.length);
      assert.equal(xAxis.filter((axis) => axis.axisLabel.show).length, 1);
      dataZoom.forEach((zoom) =>
        assert.deepEqual(
          zoom.xAxisIndex,
          grid.map((_, index) => index),
        ),
      );
      series.forEach((item) => {
        assert.equal(item.data.length, data.length);
        assert.ok((item.xAxisIndex ?? 0) < grid.length);
        assert.equal(item.xAxisIndex, item.yAxisIndex);
        assert.ok(
          item.data
            .flat()
            .every((value) => value === null || Number.isFinite(value)),
        );
      });
      assert.ok(grid.at(-1).top + grid.at(-1).height < model.height - 40);
      if (period === "分时") assert.equal(model.overlays.length, 0);
      const rsiIndex = model.panels.findIndex((panel) => panel.key === "rsi");
      if (rsiIndex >= 0) {
        assert.equal(yAxis[rsiIndex + 1].min, 0);
        assert.equal(yAxis[rsiIndex + 1].max, 100);
      }
    }
  }
});

test("adapts main and indicator grids to available height with room for axes and the slider", () => {
  const candles = generateCandles(contracts[0], "日K");
  for (const availableHeight of [300, 480, 700]) {
    for (const count of [0, 2, 4]) {
      const enabled = { ...defaultChartSettings.enabled };
      ["volume", "openInterest", "macd", "rsi"].forEach((key, index) => {
        enabled[key] = index < count;
      });
      const model = buildChartModel(
        candles,
        contracts[0],
        "日K",
        { ...defaultChartSettings, enabled },
        null,
        chartPalettes.light,
        availableHeight,
      );
      const grids = model.option.grid;
      assert.equal(grids.length, count + 1);
      assert.equal(model.mainGrid, grids[0]);
      assert.ok(model.mainGrid.height >= 154);
      assert.ok(grids.at(-1).top + grids.at(-1).height <= model.height - 50);
      grids.slice(1).forEach((grid, index) => {
        assert.ok(grid.top >= grids[index].top + grids[index].height);
        assert.ok(grid.height >= 48);
      });
    }
  }
});

test("parameter changes update plotted values and legend labels without changing prices", () => {
  const data = generateCandles(contracts[0]);
  const initial = buildChartModel(
    data,
    contracts[0],
    "日K",
    defaultChartSettings,
  );
  const updated = buildChartModel(data, contracts[0], "日K", {
    ...defaultChartSettings,
    params: { ...defaultChartSettings.params, maFast: 8, macdFast: 6 },
  });
  assert.equal(updated.overlays[0].name, "MA8");
  assert.notEqual(initial.overlays[0].value, updated.overlays[0].value);
  assert.notDeepEqual(initial.panels[1].values, updated.panels[1].values);
  assert.deepEqual(
    initial.option.series[0].data,
    updated.option.series[0].data,
  );
  assert.match(
    updated.option.tooltip.formatter([{ dataIndex: 0 }]),
    /样本不足/,
  );
  assert.match(updated.option.tooltip.formatter([{ dataIndex: 89 }]), /持仓量/);
});

test("research evidence highlights timestamp-aligned samples and zooms all panels", () => {
  const candles = generateCandles(contracts[0]);
  const evidence = {
    id: "evidence-1",
    startTime: candles[70].time,
    endTime: candles[89].time,
  };
  const model = buildChartModel(
    candles,
    contracts[0],
    "日K",
    defaultChartSettings,
    evidence,
  );
  assert.equal(model.evidenceCount, 20);
  assert.equal(model.focusKey, "evidence-1");
  assert.deepEqual(model.option.series[0].markArea.data, [
    [{ xAxis: 70 }, { xAxis: 89 }],
  ]);
  assert.ok(
    model.option.dataZoom.every((zoom) => zoom.start > 70 && zoom.end === 100),
  );
  const missing = buildChartModel(
    candles,
    contracts[0],
    "日K",
    defaultChartSettings,
    { ...evidence, startTime: 0 },
  );
  assert.equal(missing.evidenceCount, 0);
  assert.equal(missing.option.series[0].markArea, undefined);
});
