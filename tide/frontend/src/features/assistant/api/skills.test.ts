import { expect, it } from "vitest";
import { parseInstalledSkill } from "./skills";

it("restores imported Skill metadata without losing relative references", () => {
  const value = {
    id: "skill-1",
    name: "sample",
    identifier: "sample",
    description: "sample skill",
    instructions: "读取 references/data.md",
    enabled: false,
    revision: 1,
    version: "2026-12-02",
    source: "official",
    source_url: "https://example.com/skill.zip",
    files: [
      { path: "SKILL.md", bytes: 10 },
      { path: "references/data.md", bytes: 20 },
    ],
  };
  const skill = parseInstalledSkill(value);
  expect(skill.persisted).toBe(true);
  expect(skill.package?.files[1].path).toBe("references/data.md");
  expect(skill.enabled).toBe(false);
  expect(() =>
    parseInstalledSkill({
      ...value,
      files: [{ path: "../private", bytes: 0 }],
    }),
  ).toThrow();
});
