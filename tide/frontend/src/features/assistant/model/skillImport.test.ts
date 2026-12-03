import { expect, test } from "vitest";
import {
  createImportedSkill,
  validateSkillImport,
  type SkillImportDraft,
} from "./skillImport";

const draft: SkillImportDraft = {
  name: "External Skill",
  identifier: "external-skill",
  method: "repository",
  files: [],
  url: "https://example.com/skills",
  ref: "main",
  path: "research",
};

test("import validates metadata, identifiers and HTTPS repository sources", () => {
  expect(validateSkillImport(draft, [])).toBe("");
  for (const url of [
    "bad-url",
    "http://example.com/skills",
    "https://user:password@example.com/skills",
    "file:///skills",
  ]) {
    expect(validateSkillImport({ ...draft, url }, [])).not.toBe("");
  }
  expect(validateSkillImport({ ...draft, name: " " }, [])).not.toBe("");
  expect(validateSkillImport({ ...draft, identifier: "Bad ID" }, [])).not.toBe(
    "",
  );
  const saved = createImportedSkill(draft, "one");
  expect(validateSkillImport(draft, [saved])).not.toBe("");
  expect(validateSkillImport(draft, [saved], "one")).toBe("");
});

test("local imports retain files without reading or executing their content", () => {
  const file = new File(
    ["---\nname: external\n---\n# instructions"],
    "SKILL.md",
  );
  const local: SkillImportDraft = { ...draft, method: "local", files: [file] };
  expect(validateSkillImport(local, [])).toBe("");
  expect(validateSkillImport({ ...local, files: [] }, [])).not.toBe("");
  expect(
    validateSkillImport(
      { ...local, files: [new File(["script"], "run.sh")] },
      [],
    ),
  ).not.toBe("");
  expect(
    validateSkillImport(
      { ...local, files: [new File(["archive"], "skill.zip")] },
      [],
    ),
  ).toBe("");
  const imported = createImportedSkill(local, "local");
  expect(imported.enabled).toBe(false);
  expect(imported.instructions).toBe("");
  expect(imported.source).toEqual({ kind: "local", files: [file] });
});

test("repository source registration trims fields and leaves the Skill pending", () => {
  const imported = createImportedSkill(
    {
      ...draft,
      name: " External ",
      url: ` ${draft.url} `,
      ref: " main ",
      path: " research ",
    },
    "repo",
  );
  expect(imported.name).toBe("External");
  expect(imported.source).toEqual({
    kind: "repository",
    url: draft.url,
    ref: "main",
    path: "research",
  });
  expect(imported.enabled).toBe(false);
  expect(imported.instructions).toBe("");
});
