import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import {
  HistoryRangeFailure,
  validateHistoryRange,
  type HistoryRangeLoader,
} from "../model/HistoryRange";
import { barPeriod, parseBars } from "./bars";

const rangeErrors: Record<string, string> = {
  HISTORY_PERMISSION_REQUIRED: "此历史区间查询需要 TqSdk 专业版权限。",
  HISTORY_BUSY: "已有历史区间查询正在执行，请稍后重试。",
  UPSTREAM_TIMEOUT: "历史区间查询超时，请缩小范围后重试。",
  DATA_NOT_READY: "请先连接行情数据服务。",
  DISCONNECTED: "数据连接已改变，请重新查询。",
  RANGE_TOO_LARGE: "返回数据超出区间上限，请缩小范围。",
  HISTORY_UNAVAILABLE: "历史区间未能取得，请检查账户权限和网络。",
};

export const localHistoryRange: HistoryRangeLoader = async (
  symbol,
  period,
  query,
  signal,
) => {
  validateHistoryRange(period, query);
  try {
    const value = await requestJson("/api/v1/history/range", {
      method: "POST",
      signal,
      body: JSON.stringify({
        symbol,
        period: barPeriod(period),
        start: new Date(query.start).toISOString(),
        end: new Date(query.end).toISOString(),
      }),
    });
    if (
      !isRecord(value) ||
      value.source !== "TqSdk" ||
      typeof value.requested_start !== "string" ||
      Date.parse(value.requested_start) !== query.start ||
      typeof value.requested_end !== "string" ||
      Date.parse(value.requested_end) !== query.end ||
      !Array.isArray(value.items) ||
      value.items.length > 12000 ||
      value.items.some(
        (row) =>
          !isRecord(row) ||
          typeof row.time !== "string" ||
          Date.parse(row.time) < query.start ||
          Date.parse(row.time) >= query.end,
      )
    )
      throw new HistoryRangeFailure("历史区间响应与查询不匹配。");
    const packet = parseBars(value, symbol, period);
    if (!packet || packet.hasMore || packet.historyLimitReached)
      throw new HistoryRangeFailure("历史区间未完整返回，请缩小范围后重试。");
    return { ...query, packet };
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof ApiError)
      throw new HistoryRangeFailure(
        rangeErrors[error.code] || "历史区间查询失败，请检查数据连接后重试。",
      );
    throw error;
  }
};
