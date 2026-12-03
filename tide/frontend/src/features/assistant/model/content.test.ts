import { describe, expect, it } from "vitest";
import {
  closeContent,
  emptyContentView,
  latestContent,
  linkedContentSnapshot,
  openContent,
  parseContentFile,
  reviseContent,
  type AssistantContent,
} from "./content";
import { createAgentWorkspace, deleteConversation } from "./workspace";

const content: AssistantContent = {
  id: "board-1",
  conversationId: "conversation-1",
  versions: [
    {
      revision: 1,
      title: "黑色系",
      updatedAt: "2026-12-02T00:00:00Z",
      body: {
        kind: "watchboard",
        symbols: ["KQ.m@SHFE.rb"],
        columns: ["last", "bid", "ask"],
        period: "1分钟",
      },
    },
  ],
};
describe("assistant content contract", () => {
  it("reopens existing tabs without duplication and selects an adjacent tab on close", () => {
    const view = openContent(openContent(emptyContentView, "a"), "b");
    expect(openContent(view, "a").openIds).toEqual(["a", "b"]);
    expect(closeContent(view, "b")).toEqual({
      openIds: ["a"],
      activeId: "a",
      mode: "split",
    });
    expect(closeContent(closeContent(view, "b"), "a")).toEqual(
      emptyContentView,
    );
  });
  it("keeps immutable revisions and rejects conflicting edits", () => {
    const next = reviseContent(content, 1, "新标题", {
      kind: "document",
      text: "正文",
      format: "markdown",
    });
    expect(latestContent(next).revision).toBe(2);
    expect(latestContent(content).title).toBe("黑色系");
    expect(() =>
      reviseContent(next, 1, "过期修改", latestContent(content).body),
    ).toThrow("已更新");
    const restored = reviseContent(
      next,
      2,
      latestContent(content).title,
      latestContent(content).body,
    );
    expect(latestContent(restored).revision).toBe(3);
    expect(latestContent(restored).body).toEqual(latestContent(content).body);
  });
  it("pins the selected version and prevents cross-conversation references", () => {
    const next = reviseContent(
      content,
      1,
      "新标题",
      latestContent(content).body,
    );
    const snapshot = linkedContentSnapshot([next], "conversation-1", {
      id: content.id,
      revision: 1,
    });
    expect(snapshot?.title).toBe("黑色系");
    expect(
      linkedContentSnapshot([next], "other", { id: content.id, revision: 1 }),
    ).toBeNull();
    expect(
      linkedContentSnapshot([next], "conversation-1", {
        id: content.id,
        revision: 99,
      }),
    ).toBeNull();
  });
  it("removes content with its source conversation", () => {
    const workspace = { ...createAgentWorkspace(), contents: [content] };
    expect(deleteConversation(workspace, "conversation-1").contents).toEqual(
      [],
    );
  });
  it("imports only supported content fields and keeps unknown symbols for display", () => {
    const version = latestContent(content);
    expect(
      parseContentFile({
        schema: "tide.content.v1",
        ...version,
        secret: "not-imported",
      }),
    ).toEqual({ title: version.title, body: version.body });
    expect(
      parseContentFile({
        schema: "tide.content.v1",
        title: "代码",
        body: { kind: "code", language: "python", text: "print(1)" },
      }).body.kind,
    ).toBe("code");
  });
  it("rejects executable views, oversized payloads and invalid board schemas", () => {
    for (const body of [
      { kind: "html", text: "<script>run()</script>" },
      { kind: "document", format: "markdown", text: "x".repeat(200001) },
      { kind: "watchboard", symbols: [], columns: ["last"], period: "1分钟" },
      {
        kind: "watchboard",
        symbols: ["A"],
        columns: ["__proto__"],
        period: "1分钟",
      },
      {
        kind: "watchboard",
        symbols: ["A", "A"],
        columns: ["last"],
        period: "1分钟",
      },
    ])
      expect(() =>
        parseContentFile({ schema: "tide.content.v1", title: "内容", body }),
      ).toThrow();
  });
});
