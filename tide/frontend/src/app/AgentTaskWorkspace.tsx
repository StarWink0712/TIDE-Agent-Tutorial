// 学习入口：第 02 章。app 层把行情、设置、工具与助手功能装配在一起。
// 助手通过 environment 获得合约和行情加载器，不在每个聊天组件里复制数据接入逻辑。
// 同一任务协议因此能被独立助手页和看盘侧栏共用。
import {
  useContext,
  useEffect,
  useEffectEvent,
  type PropsWithChildren,
} from "react";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import { AgentTasksProvider } from "../features/assistant/model/AgentTasksContext";
import {
  sameTaskTool,
  type TaskAdapter,
  type TaskEvent,
  type TaskTool,
} from "../features/assistant/model/tasks";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import { useConnections } from "../features/settings/model/ConnectionContext";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { providers } from "../features/settings/model/providers";
import {
  redactJson,
  redactText,
  type McpCall,
} from "../features/settings/model/mcpCalls";
import { useMarketData } from "../features/market/api/MarketDataContext";
import { captureResearchContext } from "../features/assistant/model/research";
import { allResearchTasks } from "../features/market/model/researchTasks";
import { CandleLoaderContext } from "../features/charts/model/CandleResource";

export default function AgentTaskWorkspace({
  children,
  adapter,
}: PropsWithChildren<{ adapter?: TaskAdapter }>) {
  const { workspace } = useAgentWorkspace();
  const {
    configs,
    defaultProvider,
    connectionRevisions,
    mcpServices,
    modelsError,
    modelsLoading,
    refreshModels,
  } = usePreferences();
  const { states } = useConnections();
  const mcp = useMcpTools();
  const market = useMarketData();
  const loadCandles = useContext(CandleLoaderContext);
  const secrets = [
    ...Object.values(configs).map((config) => config.apiKey),
    ...mcpServices.map((service) => service.token),
  ];
  const toolsForConversation = (id: string): TaskTool[] => {
    const conversation = workspace.conversations.find((item) => item.id === id);
    if (!conversation) return [];
    return [
      ...(adapter?.builtInTools || []),
      ...mcp.options
        .filter(
          (option) =>
            !option.blocked &&
            (option.policy.scope === "all" ||
              conversation.toolSelections.some((ref) =>
                sameTaskTool(ref, option.ref),
              )),
        )
        .map((option) => ({
          ...option.ref,
          serviceName: option.serviceName,
          name: option.tool.name,
          description: option.tool.description,
          serviceRevision: option.revision,
        })),
    ];
  };
  const sanitizeEvent = (event: TaskEvent): TaskEvent => {
    switch (event.type) {
      case "text":
        return { ...event, text: redactText(event.text, secrets) };
      case "step":
        return {
          ...event,
          step: {
            ...event.step,
            title: redactText(event.step.title, secrets),
            detail: redactText(event.step.detail, secrets),
          },
        };
      case "approval":
        return {
          ...event,
          input: redactJson(event.input, secrets),
          impactDescription: redactText(event.impactDescription, secrets),
        };
      case "call-result":
        return { ...event, output: redactJson(event.output, secrets) };
      case "completed":
        return {
          ...event,
          references: event.references.map((reference) => ({
            ...reference,
            title: redactText(reference.title, secrets),
          })),
          artifacts: event.artifacts.map((artifact) => ({
            ...artifact,
            title: redactText(artifact.title, secrets),
            content: redactText(artifact.content, secrets),
          })),
        };
      default:
        return event;
    }
  };
  const calls: McpCall[] = workspace.tasks.flatMap((task) =>
    task.calls.flatMap((call): McpCall[] => {
      if (
        call.status !== "succeeded" &&
        call.status !== "failed" &&
        call.status !== "denied" &&
        call.status !== "unknown"
      )
        return [];
      return [
        {
          id: `${task.id}:${call.id}`,
          serviceId: call.tool.serviceId,
          serviceName: call.tool.serviceName,
          toolId: call.tool.toolId,
          toolName: call.tool.name,
          version: call.tool.version,
          startedAt: call.requestedAt,
          durationMs: call.durationMs,
          status: call.status,
          input: call.input,
          output: call.output,
          errorCode: call.error,
          task: { id: task.id, title: task.snapshot.question.slice(0, 40) },
          isSample: task.snapshot.source.isSample,
        },
      ];
    }),
  );
  const callIds = calls.map((call) => call.id).join(",");
  const publishCalls = useEffectEvent(() => mcp.recordCalls(calls));
  useEffect(() => {
    publishCalls();
  }, [callIds]);
  return (
    <AgentTasksProvider
      adapter={adapter}
      environment={{
        connected: states.business.status === "connected",
        defaultModelId: defaultProvider,
        modelsError,
        modelsLoading,
        refreshModels,
        models: providers.flatMap((provider) =>
          configs[provider.id]
            ? [
                {
                  providerId: provider.id,
                  providerName: provider.name,
                  modelId: configs[provider.id].modelId,
                  revision: connectionRevisions[`model:${provider.id}`] || 0,
                  available:
                    configs[provider.id].enabled &&
                    (configs[provider.id].hasKey ||
                      states[`model:${provider.id}`]?.status === "connected"),
                },
              ]
            : [],
        ),
        contracts: market.contracts,
        researchCommands: allResearchTasks.map((tool) => ({
          ...tool,
          href:
            tool.id === "watchboard"
              ? "/assistant?create=watchboard"
              : `/assistant?task=${tool.id}`,
        })),
        loadContext: async (symbol, period, signal) => {
          const contract = market.contracts.find((item) => item.id === symbol);
          if (!contract) return null;
          const candles = loadCandles
            ? (await loadCandles(contract, period, signal)).data
            : market.getCandles(contract, period);
          return captureResearchContext(contract, period, candles, 0);
        },
        toolsForConversation,
        toolBlockReason: (task, call) =>
          toolsForConversation(task.conversationId).some(
            (tool) =>
              sameTaskTool(tool, call.tool) &&
              tool.serviceRevision === call.tool.serviceRevision,
          )
            ? ""
            : "工具连接、版本或会话授权已失效",
        sanitizeEvent,
      }}
    >
      {children}
    </AgentTasksProvider>
  );
}
