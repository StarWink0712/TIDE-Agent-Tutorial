import type { EChartsOption } from "echarts";
import type { Candle } from "../../market/api/types";
import { marketTime } from "../../../shared/lib/formatTime";
import { chartPalettes, type ChartPalette } from "./chartPalette";

export const watchboardColors = {
  rise: chartPalettes.light.rise,
  fall: chartPalettes.light.fall,
  line: chartPalettes.light.line,
};

export function buildWatchboardChart(
  candles: Candle[],
  period: string,
  decimals: number,
  mode: "candles" | "line",
  palette: ChartPalette = chartPalettes.light,
): EChartsOption {
  const labels = candles.map((candle) => marketTime(candle.time));
  const price = (value: number) =>
    Number.isFinite(value) ? value.toFixed(decimals) : "—";
  const color = (candle: Candle) =>
    candle.close >= candle.open ? palette.rise : palette.fall;
  return {
    animation: false,
    grid: [
      { left: 12, right: 66, top: 14, height: "65%" },
      { left: 12, right: 66, top: "77%", height: "12%" },
    ],
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    tooltip: {
      trigger: "axis",
      renderMode: "richText",
      confine: true,
      backgroundColor: palette.surface,
      borderColor: palette.border,
      textStyle: { color: palette.text, fontSize: 12 },
      axisPointer: {
        type: "cross",
        label: { backgroundColor: palette.pointer },
      },
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const candle = candles[first.dataIndex];
        return `${labels[first.dataIndex]}\n开 ${price(candle.open)}   高 ${price(candle.high)}\n收 ${price(candle.close)}   低 ${price(candle.low)}\n成交量 ${Number.isFinite(candle.volume) ? candle.volume.toLocaleString("zh-CN") : "—"}`;
      },
    },
    xAxis: [0, 1].map((index) => ({
      type: "category",
      data: labels,
      gridIndex: index,
      boundaryGap: true,
      axisLine: { lineStyle: { color: palette.border } },
      axisTick: { show: false },
      axisLabel: {
        show: index === 1,
        color: palette.muted,
        fontSize: 11,
        hideOverlap: true,
        formatter: (label: string) =>
          period === "日K" ? label.slice(5, 10) : label.slice(-5),
      },
    })),
    yAxis: [
      {
        type: "value",
        scale: true,
        position: "right",
        splitNumber: 4,
        axisLabel: { color: palette.muted, fontSize: 11, formatter: price },
        splitLine: { lineStyle: { color: palette.grid, type: "dashed" } },
        axisPointer: { label: { precision: decimals } },
      },
      {
        type: "value",
        gridIndex: 1,
        position: "right",
        splitNumber: 1,
        axisLabel: {
          color: palette.muted,
          fontSize: 10,
          formatter: (value: number) =>
            value >= 10000 ? `${(value / 10000).toFixed(1)}万` : String(value),
        },
        splitLine: { show: false },
      },
    ],
    dataZoom: [
      {
        type: "inside",
        xAxisIndex: [0, 1],
        start: Math.max(0, (1 - 80 / candles.length) * 100),
        end: 100,
        zoomOnMouseWheel: "ctrl",
        moveOnMouseWheel: false,
      },
    ],
    series: [
      mode === "candles"
        ? {
            name: "价格",
            type: "candlestick",
            barMaxWidth: 9,
            data: candles.map((candle) => [
              candle.open,
              candle.close,
              candle.low,
              candle.high,
            ]),
            itemStyle: {
              color: palette.rise,
              color0: palette.fall,
              borderColor: palette.rise,
              borderColor0: palette.fall,
            },
          }
        : {
            name: "收盘价",
            type: "line",
            showSymbol: false,
            data: candles.map((candle) =>
              Number.isFinite(candle.close) ? candle.close : null,
            ),
            lineStyle: { color: palette.line, width: 1.8 },
            itemStyle: { color: palette.line },
            areaStyle: { color: palette.selection },
          },
      {
        name: "成交量",
        type: "bar",
        xAxisIndex: 1,
        yAxisIndex: 1,
        barMaxWidth: 9,
        data: candles.map((candle) => ({
          value: Number.isFinite(candle.volume) ? candle.volume : null,
          itemStyle: { color: color(candle), opacity: 0.4 },
        })),
      },
    ],
  };
}
