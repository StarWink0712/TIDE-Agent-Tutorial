import type { SkillDefinition } from "./types";
import { isSelectableSkill } from "./workspace";

interface CapabilityInfo {
  id: string;
  name: string;
  detail: string;
  icon: string;
}
export type AssistantCapability = CapabilityInfo &
  ({ kind: "skill" } | { kind: "research"; href: string });

export function availableCapabilities(
  skills: SkillDefinition[],
  researchCommands: { id: string; title: string; href: string }[],
): AssistantCapability[] {
  return [
    ...skills.filter(isSelectableSkill).map((skill): AssistantCapability => ({
      kind: "skill",
      id: skill.id,
      name: skill.name,
      detail: skill.identifier,
      icon: "layers",
    })),
    ...researchCommands.map((tool): AssistantCapability => ({
      kind: "research",
      id: tool.id,
      name: tool.title,
      detail: `/${tool.id}`,
      icon: "chart",
      href: tool.href,
    })),
  ];
}
