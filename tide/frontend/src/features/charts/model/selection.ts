export interface ChartSelection {
  startTime: number;
  endTime: number;
  count: number;
}

export function selectionFromBrush(
  times: number[],
  range: number[],
): ChartSelection | null {
  if (range.length !== 2 || !range.every(Number.isFinite) || times.length < 2)
    return null;
  const start = Math.max(
    0,
    Math.min(times.length - 1, Math.round(Math.min(...range))),
  );
  const end = Math.max(
    0,
    Math.min(times.length - 1, Math.round(Math.max(...range))),
  );
  if (end <= start) return null;
  return {
    startTime: times[start],
    endTime: times[end],
    count: end - start + 1,
  };
}
