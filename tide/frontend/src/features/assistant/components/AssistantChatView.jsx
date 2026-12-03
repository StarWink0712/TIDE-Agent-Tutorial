import Icon from "../../../shared/ui/Icon.jsx";
import ConversationList from "./ConversationList.jsx";
import ConversationSettings from "./ConversationSettings.jsx";
import ResearchConversation from "./ResearchConversation.jsx";
import TaskConversation from "./TaskConversation.jsx";
import TaskComposer from "./TaskComposer.jsx";
import ContentWorkspace from "./ContentWorkspace";
import { useAssistantContent } from "../model/useAssistantContent";
import { useAgentTasks } from "../model/AgentTasksContext";
import { availableCapabilities } from "../model/capabilities";
import {
  conversationTitle,
  toggleConversationSkill,
  updateConversation,
} from "../model/workspace";

export default function AssistantChatView({
  workspace,
  setWorkspace,
  conversation,
  newConversation,
  resourcesOpen,
  setResourcesOpen,
  setEditor,
  changeView,
  connectionStatus,
  changeScope,
  locateEvidence,
  openResearch,
  selectSkillForConversation,
  openResearchTask,
  toolConnections,
  contentRenderers,
}) {
  const taskController = useAgentTasks();
  const content = useAssistantContent(conversation.id);
  const capabilities = availableCapabilities(
    workspace.skills,
    taskController.environment.researchCommands,
  );
  const hasTasks = workspace.tasks.some(
    (task) => task.conversationId === conversation.id,
  );
  const toggleSkill = (skillId) =>
    setWorkspace((current) =>
      toggleConversationSkill(current, current.activeConversationId, skillId),
    );
  return (
    <ContentWorkspace
      key={conversation.id}
      conversationId={conversation.id}
      rail={<ConversationList newConversation={newConversation} />}
      {...contentRenderers}
    >
      {(railToggle) => (
        <>
          <section className="assistant-chat panel" aria-label="对话内容">
            <header className="assistant-chat-header">
              <div className="assistant-chat-title">
                {railToggle}
                <h2>{conversationTitle(conversation)}</h2>
              </div>
              <div className="assistant-chat-actions">
                {conversation.archived && (
                  <span className="assistant-draft-badge">已归档</span>
                )}
                <button
                  className="text-button"
                  onClick={() => setResourcesOpen(true)}
                >
                  <Icon name="sliders" size={15} />
                  对话配置
                </button>
                <details className="assistant-connection-menu">
                  <summary>连接状态</summary>
                  {connectionStatus}
                </details>
              </div>
              {conversation.archived && (
                <button
                  className="text-button"
                  onClick={() =>
                    setWorkspace((current) =>
                      updateConversation(current, conversation.id, {
                        archived: false,
                      }),
                    )
                  }
                >
                  恢复当前对话
                </button>
              )}
            </header>
            {conversation.research ? (
              <div className="assistant-research-body">
                <ResearchConversation
                  key={conversation.id}
                  conversation={conversation}
                  changeScope={changeScope}
                  locateEvidence={locateEvidence}
                  restart={openResearch}
                  openContent
                />
              </div>
            ) : (
              <>
                {hasTasks ? (
                  <TaskConversation
                    key={`tasks-${conversation.id}`}
                    conversation={conversation}
                    locateEvidence={locateEvidence}
                    openContent
                  />
                ) : (
                  <div className="assistant-chat-empty">
                    <div className="assistant-orbit" aria-hidden="true">
                      <span />
                      <span />
                      <div>
                        <Icon name="agent" size={36} />
                      </div>
                    </div>
                    <h2>从一个问题开始。</h2>
                    <p>选择研究任务，或写下你关注的问题。</p>
                    <div
                      className="assistant-task-shortcuts"
                      role="group"
                      aria-label="快捷能力"
                    >
                      {capabilities.slice(0, 6).map((capability) => (
                        <button
                          key={`${capability.kind}:${capability.id}`}
                          title={capability.detail}
                          aria-pressed={
                            capability.kind === "skill"
                              ? conversation.skillIds.includes(capability.id)
                              : undefined
                          }
                          onClick={() =>
                            capability.kind === "skill"
                              ? selectSkillForConversation(
                                  workspace.skills.find(
                                    (skill) => skill.id === capability.id,
                                  ),
                                )
                              : openResearchTask(capability.id)
                          }
                        >
                          <Icon name={capability.icon} size={16} />
                          {capability.name}
                        </button>
                      ))}
                      {capabilities.length > 6 && (
                        <button onClick={() => openResearchTask("digest")}>
                          更多研究工具 <Icon name="chevron" size={14} />
                        </button>
                      )}
                    </div>
                    <button
                      className="text-button"
                      onClick={() => changeView("skills")}
                    >
                      <Icon name="layers" size={16} />
                      浏览能力库
                      <Icon name="chevron" size={13} />
                    </button>
                  </div>
                )}
                <TaskComposer
                  key={conversation.id}
                  conversation={conversation}
                />
              </>
            )}
          </section>

          {resourcesOpen && (
            <ConversationSettings
              skills={workspace.skills}
              conversation={conversation}
              toggleSkill={toggleSkill}
              toolConnections={toolConnections}
              close={() => setResourcesOpen(false)}
              manage={() => {
                setResourcesOpen(false);
                changeView("skills");
              }}
              create={() => {
                setResourcesOpen(false);
                changeView("skills");
                setEditor({ skill: null });
              }}
              contents={content.items}
              openContent={(id) => {
                content.open(id);
                setResourcesOpen(false);
              }}
            />
          )}
        </>
      )}
    </ContentWorkspace>
  );
}
