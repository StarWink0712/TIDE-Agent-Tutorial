import { createContext, useContext } from "react";
import type { WorkspaceLayout } from "./workspaceLayout";

export const WorkspaceLayoutContext = createContext<{
  layout: WorkspaceLayout;
  change: (patch: Partial<WorkspaceLayout>) => Promise<boolean>;
  disabled: boolean;
} | null>(null);

export function useWorkspaceLayout() {
  const context = useContext(WorkspaceLayoutContext);
  if (!context) throw new Error("WorkspaceLayoutContext is required");
  return context;
}
