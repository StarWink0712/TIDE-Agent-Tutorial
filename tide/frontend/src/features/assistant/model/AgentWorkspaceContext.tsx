import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  activeConversation,
  addConversation,
  createAgentWorkspace,
  createConversation,
  updateConversation,
} from "./workspace";
import { captureResearchRecord } from "./records";
import { skillSnapshot, type SkillImportAdapter } from "./skillDetails";
import { useSkillImports } from "./useSkillImports";
import {
  captureResearchContext,
  researchQuestions,
  type ResearchContext,
  type ResearchQuestion,
  type ResearchSource,
} from "./research";
import type { CandleLoader } from "../../charts/model/CandleResource";
function useAgentController(
  source: ResearchSource,
  skillImportAdapter?: SkillImportAdapter,
  candleLoader?: CandleLoader,
) {
  const [workspace, setWorkspace] = useState(createAgentWorkspace);
  const reads = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const active = reads.current;
    return () => {
      active.forEach((controller) => controller.abort());
    };
  }, []);
  const skillImports = useSkillImports(
    workspace,
    setWorkspace,
    skillImportAdapter,
  );
  const loadContext = async (id: string, context: ResearchContext) => {
    if (!candleLoader) return;
    reads.current.get(id)?.abort();
    const controller = new AbortController();
    reads.current.set(id, controller);
    const update = (values: {
      context?: ResearchContext;
      loading: boolean;
      loadError: string;
    }) => {
      setWorkspace((current) => {
        const conversation = current.conversations.find(
          (item) => item.id === id,
        );
        if (!conversation?.research || conversation.research.report)
          return current;
        return updateConversation(current, id, {
          research: { ...conversation.research, ...values },
        });
      });
    };
    update({ loading: true, loadError: "" });
    try {
      const packet = await candleLoader(
        context.contract,
        context.period,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const selection = context.selection;
      const candles = selection
        ? packet.data.filter(
            (item) =>
              item.time >= selection.startTime &&
              item.time <= selection.endTime,
          )
        : packet.data;
      update({
        context: {
          ...captureResearchContext(
            context.contract,
            context.period,
            candles,
            context.sampleCount,
          ),
          selection,
        },
        loading: false,
        loadError: "",
      });
    } catch (error) {
      if (!controller.signal.aborted)
        update({
          loading: false,
          loadError:
            error instanceof Error ? error.message : "无法读取分析样本。",
        });
    } finally {
      if (reads.current.get(id) === controller) reads.current.delete(id);
    }
  };
  const prepareResearch = (
    context: ResearchContext,
    draft = "",
    load = false,
  ) => {
    const conversation = createConversation();
    setWorkspace((current) =>
      addConversation(current, {
        ...conversation,
        draft,
        research: {
          context,
          report: null,
          reportId: null,
          generatedAt: null,
          source: { ...source.info },
          followUps: [],
        },
      }),
    );
    if (load) void loadContext(conversation.id, context);
  };
  const changeResearchScope = (
    id: string,
    context: ResearchContext,
    load = false,
  ) => {
    reads.current.get(id)?.abort();
    setWorkspace((current) => {
      const conversation = current.conversations.find((item) => item.id === id);
      if (!conversation?.research || conversation.research.report)
        return current;
      return updateConversation(current, id, {
        research: {
          ...conversation.research,
          context,
          loading: false,
          loadError: "",
        },
      });
    });
    if (load) void loadContext(id, context);
  };
  const analyzeResearch = (id: string) => {
    const conversation = workspace.conversations.find((item) => item.id === id);
    if (!conversation?.research) throw new Error("未找到研究会话。");
    if (conversation.research.loading || conversation.research.loadError)
      throw new Error("请先取得分析样本。");
    const research = {
      ...conversation.research,
      report: source.analyze(conversation.research.context),
      reportId: crypto.randomUUID(),
      generatedAt: new Date().toISOString(),
      selectedSkills: workspace.skills
        .filter((skill) => conversation.skillIds.includes(skill.id))
        .map(skillSnapshot),
    };
    setWorkspace((current) => updateConversation(current, id, { research }));
  };
  const saveResearchRecord = (conversationId: string) => {
    const conversation = workspace.conversations.find(
      (item) => item.id === conversationId,
    );
    if (!conversation) throw new Error("来源对话已删除。");
    const record = captureResearchRecord(conversation);
    setWorkspace((current) =>
      current.records.some((item) => item.reportId === record.reportId)
        ? current
        : { ...current, records: [record, ...current.records] },
    );
  };
  const askResearch = (id: string, question: ResearchQuestion) => {
    const conversation = workspace.conversations.find((item) => item.id === id);
    if (!conversation?.research?.report) throw new Error("请先生成研究结果。");
    const option = researchQuestions.find((item) => item.id === question);
    if (!option) throw new Error("未知的示例问题。");
    const reply = {
      id: crypto.randomUUID(),
      question: option.label,
      answer: source.followUp(conversation.research.context, question),
    };
    setWorkspace((current) => {
      const active = current.conversations.find((item) => item.id === id);
      if (!active?.research) throw new Error("未找到研究会话。");
      return updateConversation(current, id, {
        research: {
          ...active.research,
          followUps: [...active.research.followUps, reply],
        },
      });
    });
  };
  return {
    workspace,
    conversation: activeConversation(workspace),
    setWorkspace,
    prepareResearch,
    changeResearchScope,
    analyzeResearch,
    askResearch,
    saveResearchRecord,
    skillImports,
  };
}
const AgentWorkspaceContext = createContext<ReturnType<
  typeof useAgentController
> | null>(null);
export function AgentWorkspaceProvider({
  children,
  source,
  skillImportAdapter,
  candleLoader,
}: PropsWithChildren<{
  source: ResearchSource;
  skillImportAdapter?: SkillImportAdapter;
  candleLoader?: CandleLoader;
}>) {
  const value = useAgentController(source, skillImportAdapter, candleLoader);
  return (
    <AgentWorkspaceContext value={value}>{children}</AgentWorkspaceContext>
  );
}
export function useAgentWorkspace() {
  const value = useContext(AgentWorkspaceContext);
  if (!value) throw new Error("AgentWorkspaceProvider is required");
  return value;
}
