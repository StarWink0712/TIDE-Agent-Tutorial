import { expect, it } from "vitest";
import { createAgentWorkspace, updateConversation } from "./workspace";
import {
  removeDocument,
  saveDocument,
  validateDocument,
} from "./instructionDocuments";
import { referenceQuery } from "./composerReferences";

const document = {
  id: "guide",
  name: "AGENTS.md",
  content: "# 研究规则\n保留来源。",
  enabled: true,
  revision: 0,
};

it("validates Markdown names, duplicate names and content limits", () => {
  expect(validateDocument(document, [])).toBe("");
  for (const name of [
    "../AGENTS.md",
    "guide.txt",
    "a\nb.md",
    "a\\b.md",
    "x".repeat(81) + ".md",
  ])
    expect(validateDocument({ ...document, name }, [])).not.toBe("");
  expect(
    validateDocument({ ...document, id: "other", name: "agents.md" }, [
      document,
    ]),
  ).toContain("同名");
  expect(validateDocument({ ...document, content: " " }, [])).toContain("内容");
  expect(
    validateDocument({ ...document, content: "x".repeat(24001) }, []),
  ).toContain("内容");
});

it("revisions document edits and removes disabled or deleted selections without changing snapshots", () => {
  let workspace = saveDocument(createAgentWorkspace(), document);
  workspace = updateConversation(workspace, workspace.activeConversationId, {
    documentIds: [document.id],
  });
  const original = workspace.documents[0];
  workspace = saveDocument(workspace, { ...original, content: "新规则" });
  expect(workspace.documents[0].revision).toBe(2);
  expect(workspace.conversations[0].documentIds).toEqual([document.id]);
  expect(original.content).toBe(document.content);
  workspace = saveDocument(workspace, {
    ...workspace.documents[0],
    enabled: false,
  });
  expect(workspace.conversations[0].documentIds).toEqual([]);
  workspace = removeDocument(workspace, document.id);
  expect(workspace.documents).toEqual([]);
});

it("matches reference tokens at the caret but not email addresses or URL paths", () => {
  expect(referenceQuery("参照 @agents", 10)).toMatchObject({
    trigger: "@",
    query: "agents",
    start: 3,
    end: 10,
  });
  expect(referenceQuery("/spread 后续内容", 7)).toMatchObject({
    trigger: "/",
    query: "spread",
    start: 0,
    end: 7,
  });
  expect(referenceQuery("me@example.com", 14)).toBeNull();
  expect(referenceQuery("https://example.com/a", 21)).toBeNull();
});
