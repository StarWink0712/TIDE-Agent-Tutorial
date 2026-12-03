import { isRecord } from "../../../shared/lib/configValidation";
import type { Theme } from "../../../shared/ui/ThemeContext";
import {
  defaultWorkspaceLayout,
  parseWorkspaceLayout,
  type WorkspaceLayout,
} from "../../../shared/ui/workspaceLayout";

type DisplayConfig = {
  showAgent: boolean;
  compact: boolean;
  theme: Theme;
  layout: WorkspaceLayout;
};

export const defaultDisplayConfig: DisplayConfig = {
  showAgent: true,
  compact: false,
  theme: "light",
  layout: defaultWorkspaceLayout,
};
export function parseDisplayConfig(value: unknown): DisplayConfig {
  if (
    !isRecord(value) ||
    typeof value.showAgent !== "boolean" ||
    typeof value.compact !== "boolean" ||
    (value.theme !== undefined &&
      value.theme !== "light" &&
      value.theme !== "dark")
  )
    throw new Error("显示偏好格式不正确。");
  return {
    showAgent: value.showAgent,
    compact: value.compact,
    theme: value.theme ?? "light",
    layout: parseWorkspaceLayout(value.layout),
  };
}
