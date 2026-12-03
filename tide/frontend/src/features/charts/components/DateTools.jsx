import { useState } from "react";
import { marketTime } from "../../../shared/lib/formatTime";
import { failureMessages } from "../../../shared/lib/readResource";
import { focusWindow, nearestSample } from "../model/chartTools";
import { calendarPeriodStart } from "../model/calendarPeriods";
import HistoryRangeTools from "./HistoryRangeTools.jsx";

export default function DateTools({
  times,
  period,
  history,
  range,
  onRangeLoaded,
  onReturnLatest,
  requestViewport,
}) {
  const [date, setDate] = useState("");
  const [notice, setNotice] = useState("");
  const locate = (event) => {
    event.preventDefault();
    const time = Date.parse(`${date}:00+08:00`);
    if (!Number.isFinite(time)) {
      setNotice("请选择有效的日期和时间。");
      return;
    }
    const index = nearestSample(times, calendarPeriodStart(time, period));
    if (index === null) {
      setNotice("目标时间超出当前可用范围，请先加载历史数据或调整日期。");
      return;
    }
    requestViewport({
      ...focusWindow(times, index),
      focusTime: times[index],
      id: crypto.randomUUID(),
    });
    setNotice(
      `${time === times[index] ? "已定位" : "最近有效样本"}：${marketTime(times[index])}`,
    );
  };
  return (
    <section className="chart-date-tools" aria-label="日期与历史">
      <form onSubmit={locate}>
        <label>
          北京时间
          <input
            type="datetime-local"
            aria-label="定位日期时间"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <button className="button primary" disabled={!times.length}>
          定位
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={!times.length && !range?.result}
          onClick={() => {
            if (range?.result) {
              onReturnLatest();
              setNotice("");
              return;
            }
            const end = times.length - 1;
            requestViewport({
              id: crypto.randomUUID(),
              startTime: times[Math.max(0, end - 59)],
              endTime: times[end],
              focusTime: times[end],
            });
            setNotice(`已回到最新：${marketTime(times[end])}`);
          }}
        >
          回到最新
        </button>
      </form>
      <div className="chart-history-row">
        <span>
          {times.length
            ? `可用范围 ${marketTime(times[0])} 至 ${marketTime(times.at(-1))}`
            : "尚无图表数据"}
        </span>
        <button
          className="text-button"
          disabled={
            !!range?.result ||
            !times.length ||
            history.pending ||
            !history.available ||
            !history.hasMore
          }
          onClick={history.loadEarlier}
        >
          {range?.result
            ? "指定区间"
            : history.pending
              ? "历史加载中…"
              : !history.available
                ? "历史服务未连接"
                : !history.hasMore
                  ? history.historyLimitReached
                    ? "已到当前数据窗口起点"
                    : "无更早数据"
                  : history.error
                    ? "重试加载历史"
                    : "加载更早数据"}
        </button>
      </div>
      {range && (
        <HistoryRangeTools
          range={range}
          period={period}
          onLoaded={onRangeLoaded}
        />
      )}
      {history.error && !range?.result && (
        <p className="chart-tool-error" role="alert">
          历史加载失败 · {failureMessages[history.error]} 现有图表保留。
        </p>
      )}
      {notice && (
        <p className="chart-tool-notice" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
