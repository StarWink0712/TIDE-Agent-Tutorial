import { useState } from "react";
import type { ChartLayout, ViewportRequest } from "./chartTools";

export function usePaneViewports(layout: ChartLayout) {
  const [viewports, setViewports] = useState<Record<string, ViewportRequest>>(
    {},
  );
  const changeViewport = (id: string, range: ViewportRequest) =>
    setViewports((current) => ({
      ...current,
      ...Object.fromEntries(
        layout.panes
          .filter((pane) => layout.linkTime || pane.id === id)
          .map((pane) => [pane.id, range]),
      ),
    }));
  return { viewports, changeViewport };
}
