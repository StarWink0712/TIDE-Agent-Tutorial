import { useRef, useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import { periods } from "../../charts/model/periods.js";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { researchQuestions, researchTime } from "../model/research";
import TaskComposer from "./TaskComposer.jsx";
import TaskConversation from "./TaskConversation.jsx";
import ResearchReportView from "./ResearchReportView.jsx";
import RecordExportDialog from "./RecordExportDialog.jsx";
import { useAssistantContent } from "../model/useAssistantContent";

export default function ResearchConversation({
  conversation,
  changeScope,
  locateEvidence,
  restart,
  openContent = false,
}) {
  const contents = useAssistantContent(conversation.id);
  const { analyzeResearch, askResearch, workspace, saveResearchRecord } =
    useAgentWorkspace();
  const savedRecord = workspace.records.find(
    (item) => item.reportId === conversation.research.reportId,
  );
  const [exporting, setExporting] = useState(false);
  const { context, report, followUps } = conversation.research;
  const { contract, period, candles, sampleCount } = context;
  const [error, setError] = useState("");
  const [composing, setComposing] = useState(
    Boolean(conversation.draft || followUps.length),
  );
  const input = useRef(null);
  const first = candles[0];
  const last = candles.at(-1);
  const generate = () => {
    setError("");
    try {
      analyzeResearch(conversation.id);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "无法生成统计分析。",
      );
    }
  };
  const localContent = (
    <div className="research-conversation">
      {report && (
        <div className="assistant-user-message">
          分析 {contract.name} {contract.code} 的{period}行情
        </div>
      )}
      <div className="research-context" aria-label="本次分析范围">
        <div className="research-context-heading">
          <Icon name="chart" size={17} />
          <strong>{contract.name}</strong>
          <span>{contract.code}</span>
          <span>{period}</span>
          <span>{candles.length} 根样本</span>
          {context.selection && <span>选定区间</span>}
        </div>
        <p>
          {first && last
            ? `${researchTime(first.time)} 至 ${researchTime(last.time)}`
            : "当前没有行情样本"}
        </p>
      </div>
      {!report ? (
        <section className="research-setup" aria-label="确认分析范围">
          <h3>先确认这次看哪一段</h3>
          {context.selection ? (
            <div className="research-selection-note">
              <strong>已固定选定的时间区间</strong>
            </div>
          ) : (
            <div className="research-scope-fields">
              <label>
                图表周期
                <select
                  aria-label="分析周期"
                  value={period}
                  onChange={(event) =>
                    changeScope(
                      conversation.id,
                      context,
                      event.target.value,
                      sampleCount,
                    )
                  }
                >
                  {periods.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label>
                样本范围
                <select
                  aria-label="分析样本范围"
                  value={sampleCount}
                  onChange={(event) =>
                    changeScope(
                      conversation.id,
                      context,
                      period,
                      Number(event.target.value),
                    )
                  }
                >
                  <option value={20}>最近 20 根</option>
                  <option value={60}>最近 60 根</option>
                  <option value={0}>全部样本</option>
                </select>
              </label>
            </div>
          )}
          {conversation.research.loading && <p role="status">读取行情样本中</p>}
          {conversation.research.loadError && (
            <p role="alert">{conversation.research.loadError}</p>
          )}
          {!conversation.research.loading &&
            !conversation.research.loadError &&
            candles.length < 2 && (
              <p role="alert">样本不足，至少需要 2 根行情数据。</p>
            )}
          {error && <p role="alert">{error}</p>}
          <button
            className="button primary research-run"
            disabled={
              candles.length < 2 ||
              conversation.research.loading ||
              !!conversation.research.loadError
            }
            onClick={generate}
          >
            <Icon name="agent" size={17} />
            生成统计分析
            <Icon name="arrow" size={15} />
          </button>
        </section>
      ) : (
        <>
          <div className="assistant-message-author">
            <span className="research-emblem">T</span>
            <strong>TIDE</strong>
            <span>量价统计</span>
          </div>
          <ResearchReportView
            selectedSkills={conversation.research.selectedSkills}
            context={context}
            report={report}
            locateEvidence={locateEvidence}
          />
          <div className="research-result-actions">
            {openContent && (
              <button
                className="button secondary"
                onClick={() =>
                  contents
                    .publish(
                      `${contract.name} ${period}研究`,
                      {
                        kind: "document",
                        format: "markdown",
                        text: `# ${contract.name} ${contract.code} · ${period}\n\n${researchTime(first.time)} 至 ${researchTime(last.time)}\n\n## 区间表现\n\n${report.metrics.map((metric) => `- ${metric.label}：${metric.value}`).join("\n")}\n\n${report.summary}\n\n${report.evidence.map((evidence) => `## ${evidence.title}\n\n${evidence.detail}`).join("\n\n")}\n\n## 数据范围\n\n${report.missing}`,
                      },
                      `report-${conversation.research.reportId}`,
                    )
                    .catch((failure) => setError(failure.message))
                }
              >
                <Icon name="panel" size={14} />
                在内容区打开
              </button>
            )}
            <button
              className="button secondary"
              disabled={!!savedRecord}
              onClick={() => saveResearchRecord(conversation.id)}
            >
              <Icon name="star" size={15} />
              {savedRecord ? "已收藏研究" : "收藏研究"}
            </button>
            <button className="text-button" onClick={() => setExporting(true)}>
              导出对话
            </button>
            <button
              className="button secondary"
              onClick={() => {
                setComposing(true);
                requestAnimationFrame(() => input.current?.focus());
              }}
            >
              <Icon name="chat" size={15} />
              继续追问
            </button>
            <button
              className="text-button"
              onClick={() => restart(contract, period, sampleCount)}
            >
              调整范围，另开分析
            </button>
          </div>
          {followUps.length > 0 && (
            <div className="research-followups" aria-label="研究追问记录">
              {followUps.map((reply) => (
                <article key={reply.id}>
                  <div className="assistant-user-message">{reply.question}</div>
                  <div className="assistant-message-author">
                    <span className="research-emblem">T</span>
                    <strong>TIDE</strong>
                    <span>指标说明</span>
                  </div>
                  <p>{reply.answer}</p>
                </article>
              ))}
            </div>
          )}
          {composing && (
            <div className="research-composer">
              <small>指标说明</small>
              <div className="research-question-list">
                {researchQuestions.map((question) => (
                  <button
                    key={question.id}
                    onClick={() => askResearch(conversation.id, question.id)}
                  >
                    {question.label}
                    <Icon name="chevron" size={12} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {exporting && (
        <RecordExportDialog
          target={{ kind: "conversations", conversations: [conversation] }}
          close={() => setExporting(false)}
        />
      )}
    </div>
  );
  const hasTasks = workspace.tasks.some(
    (task) => task.conversationId === conversation.id,
  );
  return (
    <>
      {hasTasks ? (
        <TaskConversation
          conversation={conversation}
          locateEvidence={locateEvidence}
          openContent={openContent}
          footer={
            <details className="agent-task-local-research">
              <summary>量价统计与原始样本</summary>
              {localContent}
            </details>
          }
        />
      ) : (
        <div
          className="assistant-message-scroll"
          role="region"
          aria-label="对话消息"
        >
          {localContent}
        </div>
      )}
      <TaskComposer
        key={conversation.id}
        conversation={conversation}
        inputRef={input}
      />
    </>
  );
}
