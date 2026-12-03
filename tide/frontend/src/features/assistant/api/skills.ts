import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { parseSkillPackage } from "../model/skillDetails";
import type { SkillDefinition } from "../model/types";

export function parseInstalledSkill(value: unknown): SkillDefinition {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.identifier !== "string" ||
    typeof value.description !== "string" ||
    typeof value.instructions !== "string" ||
    typeof value.enabled !== "boolean" ||
    typeof value.revision !== "number" ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    typeof value.source_url !== "string" ||
    !["created", "package", "official"].includes(String(value.source))
  )
    throw new Error("Skill 数据无效。");
  return {
    persisted: true,
    id: value.id,
    name: value.name,
    identifier: value.identifier,
    description: value.description,
    instructions: value.instructions,
    enabled: value.enabled,
    revision: value.revision,
    source:
      value.source === "created"
        ? { kind: "created" }
        : { kind: "package", url: value.source_url },
    package: parseSkillPackage({
      version: value.version,
      commit: "",
      description: value.description,
      instructions: value.instructions,
      files: value.files,
      dependencies: [],
      runtimeReady: true,
      isSample: false,
    }),
  };
}
export async function loadSkills(signal: AbortSignal) {
  const value = await requestJson("/api/v1/agent/skills", { signal });
  if (!Array.isArray(value)) throw new Error("Skill 列表无效。");
  return value.map(parseInstalledSkill);
}
export async function saveLibrarySkill(
  skill: Omit<SkillDefinition, "revision"> & { revision?: number },
) {
  return parseInstalledSkill(
    await requestJson(`/api/v1/agent/skills/${encodeURIComponent(skill.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        name: skill.name,
        identifier: skill.identifier,
        description: skill.description,
        instructions: skill.instructions,
        enabled: skill.enabled,
        expected_revision: skill.revision || 0,
      }),
    }),
  );
}
export async function installOfficialSkill() {
  return parseInstalledSkill(
    await requestJson("/api/v1/agent/skills/official", { method: "POST" }),
  );
}
export async function importSkillArchive(file: File) {
  if (file.size > 2_000_000)
    throw new Error("请选择不超过 2 MB 的 ZIP 技能包。");
  return parseInstalledSkill(
    await requestJson("/api/v1/agent/skills/import", {
      method: "POST",
      body: file,
    }),
  );
}
