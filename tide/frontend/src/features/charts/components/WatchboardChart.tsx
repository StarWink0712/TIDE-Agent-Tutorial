import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { CandlestickChart, BarChart, LineChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  AxisPointerComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { Candle } from "../../market/api/types";
import { buildWatchboardChart } from "../model/watchboardChart";
import { useTheme } from "../../../shared/ui/ThemeContext";
import { chartPalettes } from "../model/chartPalette";

echarts.use([
  CandlestickChart,
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  AxisPointerComponent,
  CanvasRenderer,
]);

export default function WatchboardChart({
  candles,
  period,
  decimals,
  mode,
  name,
}: {
  candles: Candle[];
  period: string;
  decimals: number;
  mode: "candles" | "line";
  name: string;
}) {
  const palette = chartPalettes[useTheme()];
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.EChartsType | null>(null);
  const initialized = useRef(false);
  useEffect(() => {
    if (!container.current) return;
    const instance = echarts.init(container.current);
    chart.current = instance;
    initialized.current = false;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    // Merge updates so incoming bars do not reset the user's zoom window.
    const option = buildWatchboardChart(
      candles,
      period,
      decimals,
      mode,
      palette,
    );
    if (initialized.current) delete option.dataZoom;
    chart.current?.setOption(option, { replaceMerge: ["series"] });
    initialized.current = true;
  }, [candles, period, decimals, mode, palette]);
  return (
    <div
      ref={container}
      className="market-watchboard-plot"
      role="img"
      aria-label={`${name} ${period}${mode === "candles" ? "K线" : "收盘价走势"}与成交量`}
    />
  );
}
