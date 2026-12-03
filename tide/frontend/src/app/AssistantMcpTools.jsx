import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import { updateConversation } from "../features/assistant/model/workspace";
import { toolKey } from "../features/settings/model/mcpTools";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import McpConnectionSummary from "../features/settings/components/McpConnectionSummary.jsx";

export default function AssistantMcpTools({ manage }) {
  const { conversation, setWorkspace } = useAgentWorkspace();
  const { options } = useMcpTools();
  const toggle = (ref) => {
    const key = toolKey(ref);
    const option = options.find((item) => toolKey(item.ref) === key);
    if (!option || option.blocked || option.policy.scope === "all") return;
    setWorkspace((current) => {
      const active = current.conversations.find(
        (item) => item.id === conversation.id,
      );
      if (!active) return current;
      return updateConversation(current, active.id, {
        toolSelections: active.toolSelections.some(
          (item) => toolKey(item) === key,
        )
          ? active.toolSelections.filter((item) => toolKey(item) !== key)
          : [...active.toolSelections, ref],
      });
    });
  };
  return (
    <McpConnectionSummary
      manage={manage}
      selected={conversation.toolSelections}
      toggle={toggle}
    />
  );
}
