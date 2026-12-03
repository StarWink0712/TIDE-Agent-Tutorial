export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringList(value: unknown, label: string): string[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (item): item is string => typeof item === "string" && item.length > 0,
    ) ||
    new Set(value).size !== value.length
  )
    throw new Error(`${label}格式不正确。`);
  return [...value];
}

export function configName(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 40)
    throw new Error(`${label}需为 1–40 个字。`);
  return value.trim();
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
