import { useEffect, useEffectEvent } from "react";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import { toolKey } from "../features/settings/model/mcpTools";

export default function AssistantToolSelection() {
  const { setWorkspace } = useAgentWorkspace();
  const { options } = useMcpTools();
  const allowed = JSON.stringify(
    options
      .filter((option) => !option.blocked)
      .map((option) => toolKey(option.ref))
      .sort(),
  );
  const prune = useEffectEvent(() => {
    const keys = new Set(
      options
        .filter((option) => !option.blocked)
        .map((option) => toolKey(option.ref)),
    );
    setWorkspace((current) => {
      if (
        current.conversations.every((item) =>
          item.toolSelections.every((ref) => keys.has(toolKey(ref))),
        )
      )
        return current;
      return {
        ...current,
        conversations: current.conversations.map((item) => ({
          ...item,
          toolSelections: item.toolSelections.filter((ref) =>
            keys.has(toolKey(ref)),
          ),
        })),
      };
    });
  });
  useEffect(() => {
    prune();
  }, [allowed]);
  return null;
}
