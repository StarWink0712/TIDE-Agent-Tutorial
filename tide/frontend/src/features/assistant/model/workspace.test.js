import { test } from "vitest";
import assert from "node:assert/strict";
import {
  conversationTitle,
  initialAgentWorkspace,
  removeSkill,
  saveSkill,
  setSkillEnabled,
  toggleConversationSkill,
  updateConversation,
  validateSkill,
} from "./workspace.ts";

const skill = {
  id: "skill-1",
  name: "测试能力",
  identifier: "test-skill",
  description: "界面测试用途",
  instructions: "# 步骤\n保留用户输入。",
  enabled: true,
  source: { kind: "created" },
};

test("skill validation requires usable metadata and instructions", () => {
  assert.deepEqual(validateSkill(skill, []), {});
  assert.deepEqual(
    Object.keys(
      validateSkill(
        { name: " ", identifier: "", description: "", instructions: " " },
        [],
      ),
    ).sort(),
    ["name", "identifier", "description", "instructions"].sort(),
  );
  for (const identifier of [
    "Test",
    "中文",
    "1-start",
    "my skill",
    "my/skill",
    "my--skill",
    "my-",
    "x".repeat(65),
  ]) {
    assert.ok(validateSkill({ ...skill, identifier }, []).identifier);
  }
  const errors = validateSkill(
    {
      ...skill,
      name: "x".repeat(41),
      description: "x".repeat(161),
      instructions: "x".repeat(12001),
    },
    [],
  );
  assert.deepEqual(
    Object.keys(errors).sort(),
    ["name", "description", "instructions"].sort(),
  );
});

test("skill identifiers are unique while editing keeps the same identity", () => {
  assert.ok(
    validateSkill({ ...skill, identifier: " test-skill " }, [skill]).identifier,
  );
  assert.deepEqual(validateSkill(skill, [skill], skill.id), {});
});

test("skills can be created and edited without mutating existing workspace data", () => {
  const workspace = saveSkill(initialAgentWorkspace, {
    ...skill,
    name: " 测试能力 ",
    instructions: " # 步骤\n保留用户输入。 ",
  });
  assert.equal(initialAgentWorkspace.skills.length, 0);
  assert.equal(workspace.skills[0].name, "测试能力");
  assert.equal(workspace.skills[0].instructions, "# 步骤\n保留用户输入。");
  const selected = toggleConversationSkill(
    workspace,
    "conversation-1",
    skill.id,
  );
  const edited = saveSkill(selected, {
    ...skill,
    name: "已修改能力",
    identifier: "renamed-skill",
  });
  assert.equal(edited.skills.length, 1);
  assert.equal(edited.skills[0].name, "已修改能力");
  assert.deepEqual(edited.conversations[0].skillIds, [skill.id]);
  assert.equal(workspace.skills[0].name, "测试能力");
});

test("each conversation keeps an independent draft and reusable skill references", () => {
  const workspace = {
    ...saveSkill(initialAgentWorkspace, skill),
    conversations: [
      ...initialAgentWorkspace.conversations,
      { id: "conversation-2", draft: "第二个问题", skillIds: [] },
    ],
  };
  const withDraft = updateConversation(workspace, "conversation-1", {
    draft: "第一个问题",
  });
  const first = toggleConversationSkill(withDraft, "conversation-1", skill.id);
  const both = toggleConversationSkill(first, "conversation-2", skill.id);
  assert.deepEqual(
    both.conversations.map((item) => item.skillIds),
    [[skill.id], [skill.id]],
  );
  const removed = toggleConversationSkill(both, "conversation-1", skill.id);
  assert.deepEqual(
    removed.conversations.map((item) => item.skillIds),
    [[], [skill.id]],
  );
  assert.deepEqual(
    removed.conversations.map((item) => item.draft),
    ["第一个问题", "第二个问题"],
  );
  assert.equal(workspace.conversations[0].draft, "");
});

test("conversation titles use the first draft line and stay compact", () => {
  assert.equal(conversationTitle({ draft: "  " }), "新对话");
  assert.equal(conversationTitle({ draft: " 第一行\n第二行 " }), "第一行");
  assert.equal(conversationTitle({ draft: "x".repeat(50) }).length, 24);
});

test("disabled or pending skills cannot be selected or enabled as imported content", () => {
  for (const unavailable of [
    { ...skill, enabled: false },
    {
      ...skill,
      enabled: false,
      source: {
        kind: "repository",
        url: "https://example.com/skills",
        ref: "",
        path: "",
      },
    },
  ]) {
    const workspace = saveSkill(initialAgentWorkspace, unavailable);
    assert.equal(
      toggleConversationSkill(workspace, "conversation-1", skill.id),
      workspace,
    );
  }
  const imported = saveSkill(initialAgentWorkspace, {
    ...skill,
    enabled: false,
    source: { kind: "local", files: [] },
  });
  assert.equal(
    setSkillEnabled(imported, skill.id, true).skills[0].enabled,
    false,
  );
});

test("disabling or deleting a skill clears every conversation reference and keeps drafts", () => {
  const workspace = {
    ...saveSkill(initialAgentWorkspace, skill),
    conversations: [
      { id: "one", draft: "first", skillIds: [skill.id] },
      { id: "two", draft: "second", skillIds: [skill.id] },
    ],
  };
  for (const updated of [
    setSkillEnabled(workspace, skill.id, false),
    removeSkill(workspace, skill.id),
  ]) {
    assert.deepEqual(
      updated.conversations.map((item) => item.skillIds),
      [[], []],
    );
    assert.deepEqual(
      updated.conversations.map((item) => item.draft),
      ["first", "second"],
    );
  }
  assert.equal(removeSkill(workspace, skill.id).skills.length, 0);
  const enabled = setSkillEnabled(
    setSkillEnabled(workspace, skill.id, false),
    skill.id,
    true,
  );
  assert.equal(enabled.skills[0].enabled, true);
  assert.deepEqual(enabled.conversations[0].skillIds, []);
  assert.deepEqual(workspace.conversations[0].skillIds, [skill.id]);
});
