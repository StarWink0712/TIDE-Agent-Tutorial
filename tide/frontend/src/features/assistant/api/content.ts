import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import {
  parseContentFile,
  type AssistantContent,
  type ContentBody,
} from "../model/content";

export function parseAgentContent(value: unknown): AssistantContent {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.conversation_id !== "string" ||
    !Array.isArray(value.versions) ||
    !value.versions.length
  )
    throw new Error("内容数据格式无效。");
  return {
    id: value.id,
    conversationId: value.conversation_id,
    versions: value.versions.map((version, index) => {
      if (
        !isRecord(version) ||
        version.revision !== index + 1 ||
        typeof version.updated_at !== "string"
      )
        throw new Error("内容版本无效。");
      return {
        ...parseContentFile({
          schema: "tide.content.v1",
          title: version.title,
          body: version.body,
        }),
        revision: index + 1,
        updatedAt: version.updated_at,
      };
    }),
  };
}
export async function saveAgentContent(
  conversationId: string,
  id: string,
  expectedRevision: number,
  title: string,
  body: ContentBody,
) {
  return parseAgentContent(
    await requestJson(
      `/api/v1/agent/conversations/${encodeURIComponent(conversationId)}/contents/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          expected_revision: expectedRevision,
          title,
          body,
        }),
      },
    ),
  );
}
