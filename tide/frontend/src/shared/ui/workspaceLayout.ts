import { isRecord } from "../lib/configValidation";

export const defaultWorkspaceLayout = {
  watchlistWidth: 206,
  researchWidth: 306,
  conversationWidth: 236,
  contentWidth: 56,
  watchlistOpen: true,
  orderBookOpen: true,
  conversationOpen: true,
  rankingsOpen: false,
};
export type WorkspaceLayout = typeof defaultWorkspaceLayout;

export const panelLimits = {
  watchlistWidth: [160, 320],
  researchWidth: [240, 480],
  conversationWidth: [200, 360],
  contentWidth: [40, 65],
} as const;

export function parseWorkspaceLayout(value: unknown): WorkspaceLayout {
  if (value === undefined) return { ...defaultWorkspaceLayout };
  if (!isRecord(value)) throw new Error("布局偏好格式不正确。");
  const result = { ...defaultWorkspaceLayout };
  for (const key of Object.keys(panelLimits) as (keyof typeof panelLimits)[]) {
    const width = value[key] === undefined ? result[key] : value[key];
    const [min, max] = panelLimits[key];
    if (
      typeof width !== "number" ||
      !Number.isFinite(width) ||
      width < min ||
      width > max
    )
      throw new Error("侧栏宽度超出范围。");
    result[key] = width;
  }
  for (const key of [
    "watchlistOpen",
    "orderBookOpen",
    "conversationOpen",
    "rankingsOpen",
  ] as const) {
    const open = value[key] === undefined ? result[key] : value[key];
    if (typeof open !== "boolean") throw new Error("面板显示偏好格式不正确。");
    result[key] = open;
  }
  return result;
}
