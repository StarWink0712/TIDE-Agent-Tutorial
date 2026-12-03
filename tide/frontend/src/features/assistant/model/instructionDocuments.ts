import type { AgentWorkspace, InstructionDocument } from "./types";

export function validateDocument(
  document: Pick<InstructionDocument, "id" | "name" | "content">,
  documents: InstructionDocument[],
) {
  const name = document.name.trim();
  if (
    !/^[^/\\]+\.md$/i.test(name) ||
    [...name].some((character) => character.charCodeAt(0) < 32) ||
    name.length > 80
  )
    return "请输入不超过 80 字的 Markdown 文件名，例如 AGENTS.md。";
  if (
    documents.some(
      (item) =>
        item.id !== document.id &&
        item.name.toLowerCase() === name.toLowerCase(),
    )
  )
    return "同名文档已存在。";
  if (!document.content.trim() || document.content.length > 24000)
    return "文档内容须为 1–24,000 字。";
  return "";
}

export function saveDocument(
  workspace: AgentWorkspace,
  document: InstructionDocument,
): AgentWorkspace {
  const error = validateDocument(document, workspace.documents);
  if (error) throw new Error(error);
  const existing = workspace.documents.find((item) => item.id === document.id);
  const saved = {
    ...document,
    name: document.name.trim(),
    revision: (existing?.revision || 0) + 1,
  };
  return {
    ...workspace,
    documents: existing
      ? workspace.documents.map((item) => (item.id === saved.id ? saved : item))
      : [...workspace.documents, saved],
    conversations: saved.enabled
      ? workspace.conversations
      : workspace.conversations.map((item) => ({
          ...item,
          documentIds: item.documentIds.filter((id) => id !== saved.id),
        })),
  };
}

export function removeDocument(
  workspace: AgentWorkspace,
  id: string,
): AgentWorkspace {
  return {
    ...workspace,
    documents: workspace.documents.filter((item) => item.id !== id),
    conversations: workspace.conversations.map((item) => ({
      ...item,
      documentIds: item.documentIds.filter((documentId) => documentId !== id),
    })),
  };
}
