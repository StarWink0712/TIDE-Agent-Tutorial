export function calendarPeriodStart(time: number, period: string): number {
  if (!["周K", "月K", "年K"].includes(period)) return time;
  const date = new Date(time + 8 * 3600000);
  if (period === "周K") {
    const daysSinceMonday = (date.getUTCDay() + 6) % 7;
    return (
      Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate() - daysSinceMonday,
      ) -
      8 * 3600000
    );
  }
  const month = period === "年K" ? 0 : date.getUTCMonth();
  return Date.UTC(date.getUTCFullYear(), month, 1) - 8 * 3600000;
}
