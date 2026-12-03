import { formatPrice } from "../../../shared/lib/format.js";
import { movingAverage } from "./math.js";
import { bollingerBands, macd, rsi } from "./indicators.js";
import { marketTime } from "../../../shared/lib/formatTime";
import { chartPalettes } from "./chartPalette";

const line = (name, data, color) => ({
  name,
  type: "line",
  data,
  showSymbol: false,
  connectNulls: false,
  lineStyle: { width: 1.5, color },
  itemStyle: { color },
});

export function buildChartModel(
  candles,
  contract,
  period,
  settings,
  evidence = null,
  palette = chartPalettes.light,
  availableHeight = null,
) {
  const { rise, fall, gold, blue, green } = palette;
  const { enabled, params } = settings;
  const number = (value) => formatPrice(value, contract.decimals);
  const indicatorNumber = (value) =>
    value === null
      ? "样本不足"
      : formatPrice(value, Math.max(2, contract.decimals));
  const quantity = (value) => formatPrice(value);
  const compactQuantity = (value) =>
    Math.abs(value) >= 10000
      ? `${(value / 10000).toFixed(1)}万`
      : formatPrice(value);
  const labels = candles.map((candle) => String(candle.time));
  const evidenceStart = evidence
    ? candles.findIndex((candle) => candle.time === evidence.startTime)
    : -1;
  const evidenceEnd = evidence
    ? candles.findIndex((candle) => candle.time === evidence.endTime)
    : -1;
  const hasEvidence = evidenceStart >= 0 && evidenceEnd >= evidenceStart;
  const zoomStart = hasEvidence
    ? (Math.max(0, evidenceStart - 3) / (candles.length - 1)) * 100
    : 0;
  const zoomEnd = hasEvidence
    ? (Math.min(candles.length - 1, evidenceEnd + 3) / (candles.length - 1)) *
      100
    : 100;
  const overlays = [];
  const panels = [];
  const series = [
    {
      name: contract.name,
      type: period === "分时" ? "line" : "candlestick",
      data: candles.map((candle) =>
        period === "分时"
          ? candle.close
          : [candle.open, candle.close, candle.low, candle.high],
      ),
      itemStyle: {
        color: rise,
        color0: fall,
        borderColor: rise,
        borderColor0: fall,
      },
      lineStyle: { color: palette.line, width: 2 },
      areaStyle: period === "分时" ? { color: palette.selection } : undefined,
      showSymbol: false,
      barMaxWidth: 9,
      markArea: hasEvidence
        ? {
            silent: true,
            itemStyle: {
              color: palette.evidence,
              borderColor: palette.gold,
              borderWidth: 1,
            },
            label: { show: false },
            data: [[{ xAxis: evidenceStart }, { xAxis: evidenceEnd }]],
          }
        : undefined,
      markLine: {
        silent: true,
        symbol: "none",
        lineStyle: {
          color: contract.change >= 0 ? rise : fall,
          type: "dashed",
          width: 1,
          opacity: 0.65,
        },
        label: {
          show: true,
          position: "end",
          formatter: number(contract.price),
          fontSize: 12,
        },
        data: Number.isFinite(contract.price)
          ? [{ yAxis: contract.price }]
          : [],
      },
    },
  ];

  if (enabled.ma && period !== "分时") {
    [params.maFast, params.maMedium, params.maSlow].forEach((window, index) => {
      overlays.push(
        line(
          `MA${window}`,
          movingAverage(candles, window),
          [gold, blue, green][index],
        ),
      );
    });
  }
  if (enabled.boll && period !== "分时") {
    const bands = bollingerBands(
      candles,
      params.bollPeriod,
      params.bollMultiplier,
    );
    overlays.push(
      line("BOLL 中轨", bands.middle, gold),
      line("BOLL 上轨", bands.upper, blue),
      line("BOLL 下轨", bands.lower, green),
    );
  }
  series.push(...overlays);

  if (enabled.volume)
    panels.push({
      key: "volume",
      title: "成交量",
      detail: "手",
      format: quantity,
      lines: [
        {
          name: "VOL",
          type: "bar",
          barMaxWidth: 9,
          data: candles.map((candle) =>
            Number.isFinite(candle.volume) ? candle.volume : null,
          ),
          itemStyle: {
            opacity: 0.5,
            color: ({ dataIndex }) =>
              candles[dataIndex].close >= candles[dataIndex].open
                ? palette.rise
                : palette.fall,
          },
        },
      ],
    });
  if (enabled.openInterest)
    panels.push({
      key: "openInterest",
      title: "持仓量",
      detail: "手",
      format: quantity,
      lines: [
        line(
          "OI",
          candles.map((candle) =>
            Number.isFinite(candle.openInterest) ? candle.openInterest : null,
          ),
          blue,
        ),
      ],
    });
  if (enabled.macd) {
    const values = macd(
      candles,
      params.macdFast,
      params.macdSlow,
      params.macdSignal,
    );
    panels.push({
      key: "macd",
      title: "MACD",
      detail: `${params.macdFast}, ${params.macdSlow}, ${params.macdSignal}`,
      format: indicatorNumber,
      lines: [
        line("DIF", values.dif, gold),
        line("DEA", values.dea, blue),
        {
          name: "柱值",
          type: "bar",
          barMaxWidth: 7,
          data: values.histogram,
          itemStyle: { color: ({ value }) => (value >= 0 ? rise : fall) },
          markLine: {
            silent: true,
            symbol: "none",
            label: { show: false },
            lineStyle: { color: palette.crosshair, width: 1 },
            data: [{ yAxis: 0 }],
          },
        },
      ],
    });
  }
  if (enabled.rsi)
    panels.push({
      key: "rsi",
      title: "RSI",
      detail: `${params.rsiPeriod} · 参考 30 / 70`,
      format: indicatorNumber,
      lines: [
        {
          ...line("RSI", rsi(candles, params.rsiPeriod), green),
          markLine: {
            silent: true,
            symbol: "none",
            label: { show: false },
            lineStyle: { color: palette.crosshair, type: "dashed", width: 1 },
            data: [{ yAxis: 30 }, { yAxis: 70 }],
          },
        },
      ],
    });

  const adaptive = availableHeight !== null;
  const height = adaptive
    ? Math.max(240 + panels.length * 72, availableHeight)
    : panels.length
      ? 340 + panels.length * 132
      : 330;
  const panelHeight = adaptive
    ? Math.max(
        48,
        Math.min(84, (height - 240) / Math.max(1, panels.length) - 24),
      )
    : 84;
  const panelStep = adaptive ? panelHeight + 24 : 132;
  const mainHeight = adaptive
    ? height - (panels.length ? 86 : 70) - panels.length * panelStep
    : 250;
  const grid = [{ left: 18, right: 86, top: 20, height: mainHeight }];
  panels.forEach((panel, index) => {
    panel.top = (adaptive ? mainHeight + 32 : 290) + index * panelStep;
    grid.push({
      left: 18,
      right: 86,
      top: panel.top + (adaptive ? 24 : 38),
      height: panelHeight,
    });
    series.push(
      ...panel.lines.map((item) => ({
        ...item,
        xAxisIndex: index + 1,
        yAxisIndex: index + 1,
      })),
    );
  });
  const axisIndexes = grid.map((_, index) => index);
  const legendItems = (items, format) =>
    items.map((item) => ({
      name: item.name,
      color: item.lineStyle?.color,
      value: format(item.data.at(-1)),
    }));

  return {
    times: candles.map((candle) => candle.time),
    focusKey: hasEvidence ? evidence.id : null,
    evidenceCount: hasEvidence ? evidenceEnd - evidenceStart + 1 : 0,
    height,
    mainGrid: grid[0],
    overlays: legendItems(overlays, indicatorNumber),
    panels: panels.map((panel) => ({
      key: panel.key,
      title: panel.title,
      detail: panel.detail,
      top: panel.top,
      values: legendItems(panel.lines, panel.format),
    })),
    option: {
      animation: false,
      textStyle: { fontFamily: '"Avenir Next", "PingFang SC", sans-serif' },
      grid,
      axisPointer: {
        link: [{ xAxisIndex: "all" }],
        label: {
          backgroundColor: palette.pointer,
          color: palette.pointerText,
          fontSize: 12,
        },
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        enterable: true,
        axisPointer: {
          type: "cross",
          lineStyle: { color: palette.crosshair, type: "dashed" },
        },
        backgroundColor: palette.surface,
        borderColor: palette.border,
        padding: [10, 14],
        textStyle: { color: palette.text, fontSize: 14 },
        extraCssText: "max-width: 440px; white-space: normal;",
        formatter: (items) => {
          const index = items[0].dataIndex;
          const candle = candles[index];
          const overlayText = overlays
            .map(
              (item) =>
                `<span style="display:inline-block;margin-right:12px">${item.name} ${indicatorNumber(item.data[index])}</span>`,
            )
            .join("");
          const panelText = panels
            .map(
              (panel) =>
                `${panel.title} · ${panel.lines.map((item) => `${item.name} ${panel.format(item.data[index])}`).join("　")}`,
            )
            .join("<br/>");
          return `<b>${contract.name} · ${marketTime(candle.time)}</b><br/>开 ${number(candle.open)}\u3000高 ${number(candle.high)}<br/>收 ${number(candle.close)}\u3000低 ${number(candle.low)}<br/>成交量 ${quantity(candle.volume)} 手\u3000持仓量 ${quantity(candle.openInterest)} 手${overlayText ? `<br/>${overlayText}` : ""}${panelText ? `<br/>${panelText}` : ""}<br/><span style="color:${palette.muted}">指标按当前周期计算</span>`;
        },
      },
      xAxis: grid.map((_, index) => ({
        type: "category",
        data: labels,
        gridIndex: index,
        boundaryGap: true,
        axisLine: { lineStyle: { color: palette.border } },
        axisTick: { show: false },
        axisPointer: {
          label: { formatter: ({ value }) => marketTime(Number(value)) },
        },
        axisLabel: {
          show: index === grid.length - 1,
          color: palette.muted,
          fontSize: 12,
          formatter: (value) => {
            const label = marketTime(Number(value));
            if (period === "月K") return label.slice(0, 7);
            if (period === "年K") return label.slice(0, 4);
            return period === "日K" || period === "周K"
              ? label.slice(5, 10)
              : label.slice(-5);
          },
          hideOverlap: true,
        },
        splitLine: {
          show: index === 0,
          interval: 14,
          lineStyle: { color: palette.grid, type: "dashed" },
        },
      })),
      yAxis: grid.map((_, index) => {
        const key = index === 0 ? "price" : panels[index - 1].key;
        const isQuantity = key === "volume" || key === "openInterest";
        let formatter = (value) => formatPrice(value, key === "rsi" ? 0 : 2);
        if (key === "price") formatter = number;
        if (isQuantity) formatter = compactQuantity;
        return {
          type: "value",
          gridIndex: index,
          scale: key === "price" || key === "openInterest",
          position: "right",
          min: key === "rsi" || key === "volume" ? 0 : undefined,
          max: key === "rsi" ? 100 : undefined,
          splitNumber: index === 0 ? 5 : 2,
          axisLabel: {
            color: palette.muted,
            fontSize: 12,
            margin: 12,
            formatter,
          },
          splitLine: { lineStyle: { color: palette.grid, type: "dashed" } },
          axisPointer: {
            label: {
              precision: isQuantity ? 0 : Math.max(2, contract.decimals),
            },
          },
        };
      }),
      dataZoom: [
        {
          type: "inside",
          xAxisIndex: axisIndexes,
          start: zoomStart,
          end: zoomEnd,
          minValueSpan: 0,
          zoomOnMouseWheel: "ctrl",
          moveOnMouseWheel: false,
          preventDefaultMouseMove: false,
          filterMode: "none",
        },
        {
          type: "slider",
          xAxisIndex: axisIndexes,
          bottom: 8,
          height: 20,
          left: 18,
          right: 86,
          start: zoomStart,
          end: zoomEnd,
          minValueSpan: 0,
          filterMode: "none",
          showDetail: false,
          showDataShadow: false,
          borderColor: palette.border,
          fillerColor: palette.selection,
          backgroundColor: palette.recessed,
          brushSelect: false,
        },
      ],
      series,
    },
  };
}
