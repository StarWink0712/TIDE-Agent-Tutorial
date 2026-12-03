import { expect, it } from "vitest";
import { availableCapabilities } from "./capabilities";
import type { SkillDefinition } from "./types";

const skill: SkillDefinition = {
  id: "analysis",
  name: "量价分析",
  identifier: "price-volume",
  description: "比较量价",
  instructions: "对齐样本",
  enabled: true,
  revision: 1,
  source: { kind: "created" },
};
const commands = [
  { id: "spread", title: "跨期价差", href: "/assistant?task=spread" },
];

it("derives shortcuts and slash choices from enabled ready Skills and injected research commands", () => {
  const pending: SkillDefinition = {
    ...skill,
    id: "pending",
    source: {
      kind: "repository",
      url: "https://example.com/skills",
      ref: "main",
      path: "",
    },
  };
  expect(
    availableCapabilities(
      [skill, { ...skill, id: "disabled", enabled: false }, pending],
      commands,
    ),
  ).toEqual([
    {
      kind: "skill",
      id: skill.id,
      name: skill.name,
      detail: skill.identifier,
      icon: "layers",
    },
    {
      kind: "research",
      id: "spread",
      name: "跨期价差",
      detail: "/spread",
      icon: "chart",
      href: commands[0].href,
    },
  ]);
});

it("reflects edits, removal and changed tool catalogs without fixed entries", () => {
  expect(
    availableCapabilities([{ ...skill, name: "新版分析" }], [])[0].name,
  ).toBe("新版分析");
  expect(availableCapabilities([], commands)).toHaveLength(1);
  expect(availableCapabilities([], [])).toEqual([]);
});
