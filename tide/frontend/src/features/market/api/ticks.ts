import { isRecord } from "../../../shared/lib/configValidation";
import type { DataPacket } from "../../../shared/lib/readResource";
import type { Tick } from "./types";

const clock = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
});
function value(number: unknown): number {
  if (number === null) return Number.NaN;
  if (typeof number !== "number" || !Number.isFinite(number))
    throw new Error("Tick 数值无效。");
  return number;
}
export function parseTicks(
  message: unknown,
  symbol: string,
): DataPacket<Tick[]> | null {
  if (
    !isRecord(message) ||
    message.symbol !== symbol ||
    !Array.isArray(message.items) ||
    message.items.length > 200 ||
    (message.status !== "ready" && message.status !== "waiting") ||
    typeof message.partial !== "boolean"
  )
    throw new Error("Tick 响应无效。");
  if (message.status === "waiting") return null;
  if (
    message.source_time !== null &&
    (typeof message.source_time !== "string" ||
      !Number.isFinite(Date.parse(message.source_time)))
  )
    throw new Error("Tick 来源时间无效。");
  let previousId = -1n;
  let previousTime = 0n;
  const ticks = message.items.map((row): Tick => {
    if (
      !isRecord(row) ||
      typeof row.id !== "string" ||
      !/^\d+$/.test(row.id) ||
      typeof row.time_ns !== "string" ||
      !/^\d+$/.test(row.time_ns) ||
      typeof row.time !== "string" ||
      !Number.isFinite(Date.parse(row.time))
    )
      throw new Error("Tick 编号或时间无效。");
    const id = BigInt(row.id),
      time = BigInt(row.time_ns);
    if (id <= previousId || time < previousTime)
      throw new Error("Tick 顺序无效。");
    previousId = id;
    previousTime = time;
    const volume = value(row.cumulative_volume),
      position = value(row.open_interest),
      delta = value(row.volume_delta);
    if (volume < 0 || position < 0 || delta < 0)
      throw new Error("Tick 累计量或差分无效。");
    return {
      id: row.id,
      sourceTime: row.time,
      time: clock.format(new Date(row.time)),
      price: value(row.price),
      cumulativeVolume: volume,
      position,
      volumeDelta: delta,
      positionChange: value(row.position_change),
    };
  });
  return {
    data: ticks.reverse(),
    updatedAt: message.source_time,
    partial: message.partial,
    freshness: "fresh",
  };
}
