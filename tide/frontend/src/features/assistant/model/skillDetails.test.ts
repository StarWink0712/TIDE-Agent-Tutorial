import { expect, it } from "vitest";
import { sampleSkillPackage } from "../../../mocks/skillMcp";
import {
  parseSkillPackage,
  safeSkillPath,
  skillCanEnable,
  skillSnapshot,
  exportSkill,
} from "./skillDetails";
import { createImportedSkill } from "./skillImport";
import {
  createAgentWorkspace,
  saveSkill,
  toggleConversationSkill,
} from "./workspace";

const skill = createImportedSkill(
  {
    name: "资料分析",
    identifier: "research",
    method: "repository",
    url: "https://example.com/repo",
    ref: "main",
    path: "",
    files: [],
  },
  "skill-1",
);
it("validates external file paths and rejects malformed manifests", () => {
  expect(parseSkillPackage(sampleSkillPackage)).toEqual(sampleSkillPackage);
  for (const path of [
    "/tmp/skill",
    "../SKILL.md",
    "folder/../../secret",
    "C:\\secret",
    "folder\u0000file",
    "\\server\\file",
  ])
    expect(safeSkillPath(path)).toBe(false);
  for (const value of [
    null,
    {},
    { ...sampleSkillPackage, files: [] },
    { ...sampleSkillPackage, files: [{ path: "../x", bytes: 1 }] },
    {
      ...sampleSkillPackage,
      files: [sampleSkillPackage.files[0], sampleSkillPackage.files[0]],
    },
    { ...sampleSkillPackage, instructions: "" },
  ])
    expect(() => parseSkillPackage(value)).toThrow();
});
it("requires parsed contents, ready dependencies and a ready runtime before enabling imports", () => {
  expect(skillCanEnable(skill)).toBe(false);
  expect(skillCanEnable({ ...skill, package: sampleSkillPackage })).toBe(true);
  expect(
    skillCanEnable({
      ...skill,
      package: { ...sampleSkillPackage, runtimeReady: false },
    }),
  ).toBe(false);
  expect(
    skillCanEnable({
      ...skill,
      package: {
        ...sampleSkillPackage,
        dependencies: [
          { id: "missing", name: "依赖", status: "missing", detail: "" },
        ],
      },
    }),
  ).toBe(false);
});
it("replacements revise the stable identity, clear unavailable selections and leave prior snapshots intact", () => {
  let workspace = saveSkill(createAgentWorkspace(), {
    ...skill,
    package: sampleSkillPackage,
    enabled: true,
  });
  workspace = toggleConversationSkill(
    workspace,
    workspace.activeConversationId,
    skill.id,
  );
  const snapshot = skillSnapshot(workspace.skills[0]);
  workspace = saveSkill(workspace, { ...skill, name: "新来源" });
  expect(workspace.skills).toHaveLength(1);
  expect(workspace.skills[0].revision).toBe(2);
  expect(workspace.conversations[0].skillIds).toEqual([]);
  expect(snapshot).toMatchObject({
    id: "skill-1",
    name: "资料分析",
    version: "1.2.0",
    revision: 1,
  });
});
it("exports only chosen Skill body and non-sensitive metadata", () => {
  const imported = {
    ...skill,
    package: sampleSkillPackage,
    instructions: "private-body",
  };
  Object.assign(imported, { apiKey: "hidden-token" });
  expect(exportSkill(imported, false)).not.toMatch(
    /private-body|hidden-token|example.com|references/,
  );
  expect(exportSkill(imported, true)).toContain("private-body");
});
