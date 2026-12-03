export interface McpService {
  id: string;
  name: string;
  url: string;
  auth: "none" | "bearer";
  token: string;
  enabled: boolean;
}
export type McpDraft = Omit<McpService, "id">;
export const emptyMcpDraft: McpDraft = {
  name: "",
  url: "",
  auth: "none",
  token: "",
  enabled: true,
};

export function validateMcp(
  draft: McpDraft,
  services: McpService[],
  editingId: string | null = null,
) {
  const errors: Partial<Record<keyof McpDraft, string>> = {};
  if (!draft.name.trim() || draft.name.trim().length > 40)
    errors.name = "请输入 1–40 字的服务名称";
  else if (
    services.some(
      (item) => item.id !== editingId && item.name === draft.name.trim(),
    )
  )
    errors.name = "此服务名称已存在";
  try {
    const url = new URL(draft.url.trim());
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.hash
    )
      errors.url = "使用不含账号、密码或片段标识的 HTTP(S) 服务地址";
  } catch {
    errors.url = "请输入有效的 HTTP(S) 服务地址";
  }
  if (draft.auth === "bearer" && !draft.token.trim())
    errors.token = "请输入 Bearer Token";
  return errors;
}
export function saveMcp(
  services: McpService[],
  service: McpService,
): McpService[] {
  const saved = {
    ...service,
    name: service.name.trim(),
    url: service.url.trim(),
    token: service.auth === "bearer" ? service.token.trim() : "",
  };
  return services.some((item) => item.id === saved.id)
    ? services.map((item) => (item.id === saved.id ? saved : item))
    : [...services, saved];
}
