import { useState } from "react";
import Icon from "../../shared/ui/Icon.jsx";
import AssistantChatView from "./components/AssistantChatView.jsx";
import CapabilityLibrary from "./components/CapabilityLibrary.jsx";
import ResearchRecords from "./components/ResearchRecords.jsx";
import { useAgentTasks } from "./model/AgentTasksContext";
import {
  activeConversation,
  addConversation,
  createConversation,
  isSelectableSkill,
  updateConversation,
} from "./model/workspace";

export default function AgentPage({
  workspace,
  setWorkspace,
  openSettings,
  openResearch,
  changeScope,
  locateEvidence,
  researchTask,
  openResearchTask,
  researchTools,
  toolConnections,
  view,
  changeView,
  connectionStatus,
  taskLinkMissing,
  contentRenderers,
}) {
  const taskController = useAgentTasks();
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const activeView = researchTask ? "research" : view;
  const conversation = activeConversation(workspace);
  const newConversation = () => {
    const draft = createConversation();
    setWorkspace((current) => addConversation(current, draft));
    changeView("chat");
    setNotice("");
  };
  const selectSkillForConversation = (skill) => {
    if (!isSelectableSkill(skill)) return;
    setWorkspace((current) => {
      const active = current.conversations.find(
        (item) => item.id === current.activeConversationId,
      );
      return active.skillIds.includes(skill.id)
        ? current
        : updateConversation(current, active.id, {
            skillIds: [...active.skillIds, skill.id],
          });
    });
    changeView("chat");
    setNotice(`已选择「${skill.name}」`);
  };

  return (
    <main className={`assistant-page assistant-view-${activeView}`}>
      <h1 className="visually-hidden">Agent 助手</h1>

      <div className="assistant-view-bar">
        <div className="assistant-view-tabs" role="group" aria-label="助手视图">
          <button
            className={activeView === "chat" ? "active" : ""}
            aria-pressed={activeView === "chat"}
            onClick={() => changeView("chat")}
          >
            <Icon name="chat" size={17} />
            对话
          </button>
          <button
            className={activeView === "research" ? "active" : ""}
            aria-pressed={activeView === "research"}
            onClick={() => openResearchTask("digest")}
          >
            <Icon name="chart" size={17} />
            研究工具
          </button>
          <button
            className={activeView === "records" ? "active" : ""}
            aria-pressed={activeView === "records"}
            onClick={() => changeView("records")}
          >
            <Icon name="book" size={17} />
            研究记录 <span>{workspace.records.length}</span>
          </button>
          <button
            className={activeView === "skills" ? "active" : ""}
            aria-pressed={activeView === "skills"}
            onClick={() => changeView("skills")}
          >
            <Icon name="layers" size={17} />
            能力库{" "}
            <span>{workspace.skills.length + workspace.documents.length}</span>
          </button>
        </div>
        <div className="assistant-page-actions">
          {!taskController.available && (
            <span className="assistant-runtime-status">助手未连接</span>
          )}
          <button
            className="icon-button"
            aria-label="模型设置"
            title="模型设置"
            onClick={openSettings}
          >
            <Icon name="settings" size={17} />
          </button>
        </div>
      </div>
      {taskLinkMissing && (
        <p className="assistant-notice" role="alert">
          任务记录已删除或不在本次会话中。
        </p>
      )}
      {notice && (
        <div className="assistant-notice" role="status">
          <Icon name="check" size={15} />
          {notice}
          <button
            className="icon-button"
            aria-label="关闭助手提示"
            onClick={() => setNotice("")}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      {activeView === "research" && researchTools}
      {activeView === "records" && (
        <ResearchRecords
          locateEvidence={locateEvidence}
          openConversation={() => changeView("chat")}
        />
      )}
      {activeView === "chat" && (
        <AssistantChatView
          workspace={workspace}
          setWorkspace={setWorkspace}
          conversation={conversation}
          newConversation={newConversation}
          resourcesOpen={resourcesOpen}
          setResourcesOpen={setResourcesOpen}
          setEditor={setEditor}
          changeView={changeView}
          connectionStatus={connectionStatus}
          changeScope={changeScope}
          locateEvidence={locateEvidence}
          openResearch={openResearch}
          selectSkillForConversation={selectSkillForConversation}
          openResearchTask={openResearchTask}
          toolConnections={toolConnections}
          contentRenderers={contentRenderers}
        />
      )}
      <CapabilityLibrary
        active={activeView === "skills"}
        workspace={workspace}
        setWorkspace={setWorkspace}
        editor={editor}
        setEditor={setEditor}
        setNotice={setNotice}
        changeView={changeView}
        selectSkillForConversation={selectSkillForConversation}
      />
    </main>
  );
}
