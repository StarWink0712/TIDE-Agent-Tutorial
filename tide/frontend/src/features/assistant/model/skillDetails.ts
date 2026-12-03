import { isRecord } from "../../../shared/lib/configValidation";
import type { SkillDefinition } from "./types";
import { ReadFailure } from "../../../shared/lib/readResource";

export interface SkillDependency {
  id: string;
  name: string;
  status: "ready" | "missing" | "unknown";
  detail: string;
}
export interface SkillPackage {
  version: string;
  commit: string;
  description: string;
  instructions: string;
  files: { path: string; bytes: number }[];
  dependencies: SkillDependency[];
  runtimeReady: boolean;
  isSample: boolean;
}
export type SkillImportAdapter = (
  skill: SkillDefinition,
  signal: AbortSignal,
) => Promise<unknown>;
export interface SkillSnapshot {
  id: string;
  name: string;
  identifier: string;
  revision: number;
  version: string;
  commit: string;
}
export function safeSkillPath(path: string) {
  return (
    !!path &&
    !path.startsWith("/") &&
    !path.startsWith("\\") &&
    !/^[A-Za-z]:/.test(path) &&
    ![...path].some((char) => char.charCodeAt(0) < 32) &&
    !path.split(/[/\\]/).includes("..")
  );
}
export function parseSkillPackage(value: unknown): SkillPackage {
  if (
    !isRecord(value) ||
    typeof value.version !== "string" ||
    !value.version.trim() ||
    typeof value.commit !== "string" ||
    typeof value.description !== "string" ||
    typeof value.instructions !== "string" ||
    !value.instructions.trim() ||
    value.instructions.length > 12000 ||
    !Array.isArray(value.files) ||
    !Array.isArray(value.dependencies) ||
    typeof value.runtimeReady !== "boolean" ||
    typeof value.isSample !== "boolean"
  )
    throw new ReadFailure("UNAVAILABLE");
  const files = value.files.map((file) => {
    if (
      !isRecord(file) ||
      typeof file.path !== "string" ||
      !safeSkillPath(file.path) ||
      typeof file.bytes !== "number" ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 0
    )
      throw new ReadFailure("UNAVAILABLE");
    return { path: file.path, bytes: file.bytes };
  });
  if (
    !files.length ||
    new Set(files.map((file) => file.path)).size !== files.length
  )
    throw new ReadFailure("UNAVAILABLE");
  const dependencies = value.dependencies.map((item): SkillDependency => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.name !== "string" ||
      typeof item.detail !== "string" ||
      (item.status !== "ready" &&
        item.status !== "missing" &&
        item.status !== "unknown")
    )
      throw new ReadFailure("UNAVAILABLE");
    return {
      id: item.id,
      name: item.name,
      status: item.status,
      detail: item.detail,
    };
  });
  return {
    version: value.version,
    commit: value.commit,
    description: value.description,
    instructions: value.instructions,
    files,
    dependencies,
    runtimeReady: value.runtimeReady,
    isSample: value.isSample,
  };
}
export function skillCanEnable(skill: SkillDefinition) {
  return (
    skill.source.kind === "created" ||
    !!(
      skill.package?.runtimeReady &&
      skill.package.dependencies.every((item) => item.status === "ready")
    )
  );
}
export function skillAvailability(skill: SkillDefinition) {
  if (skill.source.kind === "created")
    return skill.enabled ? "已启用" : "已停用";
  if (!skill.package) return "待导入";
  if (skill.package.dependencies.some((item) => item.status !== "ready"))
    return "依赖未就绪";
  if (!skill.package.runtimeReady) return "运行时未就绪";
  return skill.enabled ? "已启用" : "已停用";
}
export function skillSnapshot(skill: SkillDefinition): SkillSnapshot {
  return {
    id: skill.id,
    name: skill.name,
    identifier: skill.identifier,
    revision: skill.revision,
    version: skill.package?.version || `修订 ${skill.revision}`,
    commit: skill.package?.commit || "",
  };
}
export function exportSkill(
  skill: SkillDefinition,
  includeInstructions: boolean,
) {
  return JSON.stringify(
    {
      name: skill.name,
      identifier: skill.identifier,
      description: skill.description,
      revision: skill.revision,
      version: skill.package?.version || null,
      commit: skill.package?.commit || null,
      sourceKind: skill.source.kind,
      ...(includeInstructions ? { instructions: skill.instructions } : {}),
    },
    null,
    2,
  );
}
