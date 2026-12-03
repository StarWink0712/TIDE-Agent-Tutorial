import { useEffect, useEffectEvent, useRef, useState } from "react";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useConnections } from "../features/settings/model/ConnectionContext";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import { toolKey } from "../features/settings/model/mcpTools";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import {
  saveSkill,
  updateConversation,
} from "../features/assistant/model/workspace";
import type { createTaskPreview, TaskScenario } from "../mocks/agentTasks";

export default function TaskPreviewSetup({
  preview,
}: {
  preview: ReturnType<typeof createTaskPreview>;
}) {
  const preferences = usePreferences();
  const connections = useConnections();
  const mcp = useMcpTools();
  const agent = useAgentWorkspace();
  const stage = useRef(0);
  const [scenario, setScenario] = useState<TaskScenario>("complete");
  const seed = useEffectEvent(() => {
    preferences.saveConfig("custom", preview.config);
    preferences.setDefaultProvider("custom");
    preferences.saveMcpService(preview.service);
    agent.setWorkspace((current) =>
      updateConversation(
        saveSkill(current, preview.skill),
        current.activeConversationId,
        {
          skillIds: [preview.skill.id],
          taskContext: preview.context,
          draft: "总结这个区间的量价变化和缺失信息",
        },
      ),
    );
  });
  useEffect(() => {
    if (stage.current === 0) {
      stage.current = 1;
      seed();
    }
  }, []);
  const connect = useEffectEvent(() => {
    const ids = ["business", "model:custom", `mcp:${preview.service.id}`];
    if (
      stage.current === 1 &&
      preferences.configs.custom &&
      preferences.mcpServices.some(
        (service) => service.id === preview.service.id,
      )
    ) {
      stage.current = 2;
      for (const id of ids) void connections.check(id);
    }
    if (
      stage.current === 2 &&
      ids.every((id) => connections.states[id]?.status === "connected")
    ) {
      stage.current = 3;
      void mcp.load(preview.service.id);
    }
    if (
      stage.current === 3 &&
      mcp.states[preview.service.id]?.status === "ready"
    ) {
      stage.current = 4;
      const option = mcp.options.find((option) => option.tool.id === "search");
      if (option) mcp.setToolPolicy(toolKey(option.ref), { scope: "all" });
    }
  });
  useEffect(() => {
    connect();
  }, [
    preferences.configs,
    preferences.mcpServices,
    connections.states,
    mcp.states,
  ]);
  return (
    <div className="agent-task-preview-bar" aria-label="任务开发预览">
      <strong>开发预览 · 任务样例</strong>
      <label>
        下一次任务{" "}
        <select
          aria-label="任务预览场景"
          value={scenario}
          onChange={(event) => {
            const next = event.target.value;
            if (
              next === "complete" ||
              next === "approval" ||
              next === "failure" ||
              next === "running"
            ) {
              setScenario(next);
              preview.setScenario(next);
            }
          }}
        >
          <option value="complete">正常完成</option>
          <option value="approval">工具授权</option>
          <option value="failure">只读失败与重试</option>
          <option value="running">持续执行与停止</option>
        </select>
      </label>
      <span>场景切换仅影响新任务</span>
    </div>
  );
}
