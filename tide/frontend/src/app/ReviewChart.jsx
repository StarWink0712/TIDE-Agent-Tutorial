import MarketChart from "../features/charts/components/MarketChart.jsx";
import { buildChartModel } from "../features/charts/model/chartModel";
import { defaultChartSettings } from "../features/charts/model/indicators";
import { markBarIndex } from "../features/charts/model/accountMarks";
import { useTheme } from "../shared/ui/ThemeContext";
import { chartPalettes } from "../features/charts/model/chartPalette";

export default function ReviewChart({ trade, candles }) {
  const palette = chartPalettes[useTheme()];
  if (!candles.length) return null;
  const mark = {
    id: trade.id,
    kind: "trade",
    price: trade.price,
    direction: trade.direction,
    label: `成交 ${trade.price} · ${trade.volume} 手`,
    time: Date.parse(trade.time),
    tradingDay: trade.tradingDay,
  };
  const index = markBarIndex(
    mark,
    candles.map((item) => item.time),
    "5分钟",
  );
  if (index < 0)
    return <div className="trading-empty">历史行情未覆盖该成交时间。</div>;
  const model = buildChartModel(
    candles,
    trade.contract,
    "5分钟",
    {
      ...defaultChartSettings,
      enabled: {
        ...defaultChartSettings.enabled,
        ma: false,
        boll: false,
        volume: true,
        openInterest: false,
        macd: false,
        rsi: false,
      },
    },
    {
      id: trade.id,
      title: "成交定位",
      startTime: candles[index].time,
      endTime: candles[index].time,
    },
    palette,
  );
  model.option.series[0].markLine = undefined;
  return (
    <MarketChart
      model={model}
      contract={trade.contract}
      period="5分钟"
      accountMarks={[mark]}
    />
  );
}
