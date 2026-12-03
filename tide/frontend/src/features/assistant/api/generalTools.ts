import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type {
  GeneralToolServices,
  ToolSettings,
  WorkspaceFile,
} from "../model/generalTools";

const root = "/api/v1/agent";
function record(value: unknown) {
  if (!isRecord(value)) throw new Error("工具服务数据无效。");
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("工具服务字段无效。");
  return value;
}
function integer(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("工具服务数值无效。");
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("工具服务状态无效。");
  return value;
}
function choice<const T extends readonly string[]>(
  value: unknown,
  options: T,
): T[number] {
  const selected = options.find((item) => item === value);
  if (selected === undefined) throw new Error("工具服务选项无效。");
  return selected;
}
export function parseToolSettings(value: unknown): ToolSettings {
  const body = record(value);
  const p = record(body.preferences);
  if (!Array.isArray(body.groups)) throw new Error("工具目录无效。");
  return {
    preferences: {
      revision: integer(p.revision),
      web_enabled: boolean(p.web_enabled),
      web_provider_id:
        p.web_provider_id === null ? null : text(p.web_provider_id),
      search_engine: choice(p.search_engine, [
        "search_std",
        "search_pro",
        "search_pro_sogou",
        "search_pro_quark",
      ]),
      files_enabled: boolean(p.files_enabled),
      documents_enabled: boolean(p.documents_enabled),
      calculation_enabled: boolean(p.calculation_enabled),
      python_enabled: boolean(p.python_enabled),
    },
    groups: body.groups.map((value) => {
      const item = record(value);
      if (!Array.isArray(item.tools)) throw new Error("工具列表无效。");
      return {
        id: choice(item.id, [
          "web",
          "files",
          "documents",
          "calculation",
          "python",
        ]),
        title: text(item.title),
        description: text(item.description),
        tools: item.tools.map(text),
        enabled: boolean(item.enabled),
        status: choice(item.status, [
          "ready",
          "disabled",
          "unavailable",
          "unconfigured",
        ]),
        detail: text(item.detail),
      };
    }),
  };
}
function parseFile(value: unknown): WorkspaceFile {
  const item = record(value);
  return {
    name: text(item.name),
    size: integer(item.size),
    updated_at: text(item.updated_at),
  };
}
const filesPath = (id: string) =>
  `${root}/conversations/${encodeURIComponent(id)}/files`;
export const generalToolServices: GeneralToolServices = {
  async readSettings(signal) {
    return parseToolSettings(await requestJson(`${root}/tools`, { signal }));
  },
  async saveSettings(preferences) {
    return parseToolSettings(
      await requestJson(`${root}/tools`, {
        method: "PUT",
        body: JSON.stringify(preferences),
      }),
    );
  },
  async listFiles(id, signal) {
    const value = await requestJson(filesPath(id), { signal });
    if (!Array.isArray(value)) throw new Error("文件列表无效。");
    return value.map(parseFile);
  },
  async uploadFile(id, file) {
    if (file.size > 5_000_000) throw new Error("单个文件不能超过 5 MB。");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return parseFile(
      await requestJson(filesPath(id), {
        method: "POST",
        body: JSON.stringify({ name: file.name, data: btoa(binary) }),
      }),
    );
  },
  async downloadFile(id, name) {
    const body = record(
      await requestJson(
        `${filesPath(id)}/content?name=${encodeURIComponent(name)}`,
      ),
    );
    const bytes = Uint8Array.from(atob(text(body.data)), (character) =>
      character.charCodeAt(0),
    );
    const url = URL.createObjectURL(
      new Blob([bytes], { type: "application/octet-stream" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = text(body.name).split("/").at(-1) || name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  },
};
