import type {
  AgentWorkspace,
  ConversationDraft,
  SkillDefinition,
  SkillDraft,
} from "./types";
import { skillCanEnable } from "./skillDetails";
import { taskActive } from "./tasks";
export function createConversation(
  id: string = crypto.randomUUID(),
  now = new Date().toISOString(),
): ConversationDraft {
  return {
    id,
    title: "",
    createdAt: now,
    updatedAt: now,
    archived: false,
    draft: "",
    skillIds: [],
    documentIds: [],
    toolSelections: [],
  };
}
export function createAgentWorkspace(): AgentWorkspace {
  const conversation = createConversation("conversation-1");
  return {
    contents: [],
    skills: [],
    documents: [],
    tasks: [],
    conversations: [conversation],
    activeConversationId: conversation.id,
    records: [],
  };
}
export const initialAgentWorkspace = createAgentWorkspace();
export function activeConversation(workspace: AgentWorkspace) {
  const active = workspace.conversations.find(
    (item) => item.id === workspace.activeConversationId,
  );
  if (!active) throw new Error("未找到当前对话。");
  return active;
}
export function addConversation(
  workspace: AgentWorkspace,
  conversation: ConversationDraft,
): AgentWorkspace {
  return {
    ...workspace,
    conversations: [conversation, ...workspace.conversations],
    activeConversationId: conversation.id,
  };
}
export function selectConversation(
  workspace: AgentWorkspace,
  id: string,
): AgentWorkspace {
  if (!workspace.conversations.some((item) => item.id === id))
    throw new Error("来源对话已删除。");
  return { ...workspace, activeConversationId: id };
}
export function deleteConversation(
  workspace: AgentWorkspace,
  id: string,
): AgentWorkspace {
  if (
    workspace.tasks.some(
      (task) => task.conversationId === id && taskActive(task),
    )
  )
    throw new Error("请先停止当前对话的任务。");
  const conversations = workspace.conversations.filter(
    (item) => item.id !== id,
  );
  if (!conversations.length) conversations.push(createConversation());
  const next =
    conversations.find((item) => item.id === workspace.activeConversationId) ||
    conversations.find((item) => !item.archived) ||
    conversations[0];
  return {
    ...workspace,
    conversations,
    activeConversationId: next.id,
    tasks: workspace.tasks.filter((task) => task.conversationId !== id),
    contents: workspace.contents.filter((item) => item.conversationId !== id),
  };
}
export function filterConversations(
  conversations: ConversationDraft[],
  query: string,
  archived: boolean,
) {
  const keyword = query.trim().toLowerCase();
  return conversations
    .filter(
      (item) =>
        item.archived === archived &&
        [
          conversationTitle(item),
          item.draft,
          ...(item.research?.followUps.map((reply) => reply.question) || []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function conversationTitle(
  conversation: Pick<ConversationDraft, "draft" | "research"> &
    Partial<Pick<ConversationDraft, "title" | "taskTitle">>,
) {
  if (conversation.title) return conversation.title;
  if (conversation.research) {
    const { contract, period } = conversation.research.context;
    return `${contract.name} ${contract.code} · ${period}`;
  }
  return (
    conversation.taskTitle ||
    conversation.draft.trim().split("\n")[0].slice(0, 24) ||
    "新对话"
  );
}

export function validateSkillMetadata(
  draft: Pick<SkillDraft, "name" | "identifier">,
  skills: SkillDefinition[],
  editingId: string | null = null,
) {
  const errors: Partial<Record<keyof SkillDraft, string>> = {};
  if (!draft.name.trim() || draft.name.trim().length > 40) {
    errors.name = "请输入 1–40 字的 Skill 名称";
  }
  if (
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(draft.identifier.trim()) ||
    draft.identifier.trim().length > 64
  ) {
    errors.identifier = "使用小写字母、数字和短横线，以字母开头，最多 64 字符";
  } else if (
    skills.some(
      (skill) =>
        skill.id !== editingId && skill.identifier === draft.identifier.trim(),
    )
  ) {
    errors.identifier = "此标识已被其他 Skill 使用";
  }
  return errors;
}

export function validateSkill(
  draft: SkillDraft,
  skills: SkillDefinition[],
  editingId: string | null = null,
) {
  const errors = validateSkillMetadata(draft, skills, editingId);
  if (!draft.description.trim() || draft.description.trim().length > 160) {
    errors.description = "请输入 1–160 字的用途说明";
  }
  if (!draft.instructions.trim() || draft.instructions.trim().length > 12000) {
    errors.instructions = "请输入 Skill 指令，最多 12,000 字";
  }
  return errors;
}

export function saveSkill(
  workspace: AgentWorkspace,
  skill: Omit<SkillDefinition, "revision"> & { revision?: number },
): AgentWorkspace {
  const saved = {
    ...skill,
    name: skill.name.trim(),
    identifier: skill.identifier.trim(),
    description: skill.description.trim(),
    instructions: skill.instructions.trim(),
    revision:
      (workspace.skills.find((item) => item.id === skill.id)?.revision || 0) +
      1,
  };
  return applySkill(workspace, saved);
}

export function applySkill(
  workspace: AgentWorkspace,
  saved: SkillDefinition,
): AgentWorkspace {
  const exists = workspace.skills.some((item) => item.id === saved.id);
  return {
    ...workspace,
    skills: exists
      ? workspace.skills.map((item) => (item.id === saved.id ? saved : item))
      : [...workspace.skills, saved],
    conversations: isSelectableSkill(saved)
      ? workspace.conversations
      : workspace.conversations.map((item) => ({
          ...item,
          skillIds: item.skillIds.filter((id) => id !== saved.id),
        })),
  };
}

export function updateConversation(
  workspace: AgentWorkspace,
  conversationId: string,
  changes: Partial<
    Pick<
      ConversationDraft,
      | "draft"
      | "skillIds"
      | "documentIds"
      | "research"
      | "title"
      | "archived"
      | "toolSelections"
      | "activeTaskId"
      | "taskContext"
      | "taskModelId"
      | "taskTitle"
      | "contentView"
      | "linkedContent"
      | "persisted"
    >
  >,
): AgentWorkspace {
  return {
    ...workspace,
    conversations: workspace.conversations.map((conversation) =>
      conversation.id === conversationId
        ? { ...conversation, ...changes, updatedAt: new Date().toISOString() }
        : conversation,
    ),
  };
}

export function toggleConversationSkill(
  workspace: AgentWorkspace,
  conversationId: string,
  skillId: string,
): AgentWorkspace {
  const conversation = workspace.conversations.find(
    (item) => item.id === conversationId,
  );
  if (!conversation) throw new Error(`Unknown conversation: ${conversationId}`);
  const skill = workspace.skills.find((item) => item.id === skillId);
  if (!skill || !isSelectableSkill(skill)) return workspace;
  return updateConversation(workspace, conversationId, {
    skillIds: conversation.skillIds.includes(skillId)
      ? conversation.skillIds.filter((id) => id !== skillId)
      : [...conversation.skillIds, skillId],
  });
}

export function isSelectableSkill(skill: SkillDefinition) {
  return skill.enabled && skillCanEnable(skill);
}

export function removeSkill(
  workspace: AgentWorkspace,
  id: string,
): AgentWorkspace {
  return {
    ...workspace,
    skills: workspace.skills.filter((item) => item.id !== id),
    conversations: workspace.conversations.map((item) => ({
      ...item,
      skillIds: item.skillIds.filter((skillId) => skillId !== id),
    })),
  };
}
export function setSkillEnabled(
  workspace: AgentWorkspace,
  id: string,
  enabled: boolean,
): AgentWorkspace {
  return {
    ...workspace,
    skills: workspace.skills.map((item) =>
      item.id === id && (!enabled || skillCanEnable(item))
        ? { ...item, enabled }
        : item,
    ),
    conversations: enabled
      ? workspace.conversations
      : workspace.conversations.map((item) => ({
          ...item,
          skillIds: item.skillIds.filter((skillId) => skillId !== id),
        })),
  };
}
