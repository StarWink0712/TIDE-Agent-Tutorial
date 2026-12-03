import type { SkillDefinition } from "./types";
import { validateSkillMetadata } from "./workspace";
import { safeSkillPath } from "./skillDetails";

export interface SkillImportDraft {
  name: string;
  identifier: string;
  method: "local" | "repository";
  files: File[];
  url: string;
  ref: string;
  path: string;
}
export function validateSkillImport(
  draft: SkillImportDraft,
  skills: SkillDefinition[],
  editingId: string | null = null,
) {
  const metadata = validateSkillMetadata(draft, skills, editingId);
  if (metadata.name) return metadata.name;
  if (metadata.identifier) return metadata.identifier;
  if (draft.method === "local") {
    if (!draft.files.length) return "请选择 Skill 文件或文件夹。";
    if (
      draft.files.some(
        (file) => !safeSkillPath(file.webkitRelativePath || file.name),
      )
    )
      return "文件路径不能包含绝对路径或上级目录。";
    if (!draft.files.some((file) => /(?:\.md|\.zip)$/i.test(file.name)))
      return "请选择包含 Markdown 或 ZIP 的 Skill 文件。";
  } else {
    try {
      const url = new URL(draft.url.trim());
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        return "请填写不含认证信息的 HTTPS 仓库地址。";
    } catch {
      return "请填写有效的 HTTPS 仓库地址。";
    }
    if (draft.path && !safeSkillPath(draft.path.trim()))
      return "子目录不能使用绝对路径或上级目录。";
  }
  return "";
}
export function createImportedSkill(
  draft: SkillImportDraft,
  id: string,
): SkillDefinition {
  return {
    id,
    name: draft.name.trim(),
    identifier: draft.identifier.trim(),
    description: "等待导入内容校验",
    instructions: "",
    enabled: false,
    revision: 1,
    source:
      draft.method === "local"
        ? { kind: "local", files: [...draft.files] }
        : {
            kind: "repository",
            url: draft.url.trim(),
            ref: draft.ref.trim(),
            path: draft.path.trim(),
          },
  };
}
