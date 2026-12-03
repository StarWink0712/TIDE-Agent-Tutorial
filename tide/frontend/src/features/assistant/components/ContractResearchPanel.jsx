import Icon from "../../../shared/ui/Icon.jsx";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import ResearchConversation from "./ResearchConversation.jsx";
import TaskConversation from "./TaskConversation.jsx";
import TaskComposer from "./TaskComposer.jsx";
import { taskActive } from "../model/tasks";

export default function ContractResearchPanel({
  close,
  contract,
  period,
  openResearch,
  changeScope,
  locateEvidence,
  expand,
  connectionStatus,
}) {
  const { conversation, workspace } = useAgentWorkspace();
  const tasks = workspace.tasks.filter(
    (task) => task.conversationId === conversation.id,
  );
  const hasTasks = tasks.length > 0;
  const task =
    tasks.find(taskActive) ||
    tasks.find((task) => task.id === conversation.activeTaskId) ||
    tasks.at(-1);
  const context = task ? task.snapshot.context : conversation.research?.context;
  const different =
    context &&
    (context.contract.id !== contract.id || context.period !== period);
  return (
    <section className="research-panel panel" aria-label="合约研究助手">
      <header className="research-panel-header">
        <div>
          <span className="research-emblem">AI</span>
          <h2>研究助手</h2>
        </div>
        <div>
          <button
            className="icon-button"
            aria-label="展开研究"
            title="在助手页展开研究"
            onClick={expand}
          >
            <Icon name="expand" size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="收起研究助手"
            onClick={close}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </header>
      <div
        className={`research-panel-body ${hasTasks || context ? "has-conversation" : ""}`}
      >
        {connectionStatus}
        {different && (
          <div className="research-context-notice" role="status">
            <p>
              保留的是 {context.contract.name} {context.contract.code} ·{" "}
              {context.period} 的研究。当前图表为 {contract.name}{" "}
              {contract.code} · {period}。
            </p>
            <button
              className="text-button"
              onClick={() => openResearch(contract)}
            >
              分析当前合约与周期
              <Icon name="arrow" size={12} />
            </button>
          </div>
        )}
        {hasTasks ? (
          <>
            <div className="assistant-message-scroll">
              <TaskConversation
                conversation={conversation}
                locateEvidence={locateEvidence}
                compact
              />
            </div>
            <TaskComposer key={conversation.id} conversation={conversation} />
          </>
        ) : context ? (
          <ResearchConversation
            key={conversation.id}
            conversation={conversation}
            changeScope={changeScope}
            locateEvidence={locateEvidence}
            restart={openResearch}
          />
        ) : (
          <div className="research-welcome">
            <h3>
              带着行情，
              <br />
              开始一个问题。
            </h3>
            <p>把当前合约和时间范围带入研究，不必从空白聊天框开始。</p>
            <div className="research-welcome-contract">
              <Icon name="chart" size={16} />
              {contract.name} {contract.code}
              <span>{period}</span>
            </div>
            <button
              className="button primary research-run"
              onClick={() => openResearch(contract)}
            >
              <Icon name="agent" size={16} />
              AI 分析
              <Icon name="arrow" size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
