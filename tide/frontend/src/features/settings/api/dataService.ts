import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";

export type DataConnectionPhase =
  "disconnected" | "connecting" | "connected" | "disconnecting" | "failed";
export interface DataServiceStatus {
  username: string;
  configured: boolean;
  credentialStorage: "none" | "session" | "keyring";
  phase: DataConnectionPhase;
  errorCode: string | null;
  message: string | null;
  updatedAt: string | null;
  sdkVersion: string | null;
  catalogCount: number;
}
export interface DataCredentials {
  username: string;
  password: string;
  remember: boolean;
}
export interface DataServiceAdapter {
  status(signal: AbortSignal): Promise<DataServiceStatus>;
  save(value: DataCredentials): Promise<DataServiceStatus>;
  connect(): Promise<DataServiceStatus>;
  disconnect(): Promise<DataServiceStatus>;
}

function phase(value: unknown): DataConnectionPhase {
  if (
    value === "disconnected" ||
    value === "connecting" ||
    value === "connected" ||
    value === "disconnecting" ||
    value === "failed"
  )
    return value;
  throw new Error("数据服务返回了未知状态。");
}
function nullableText(value: unknown): string | null {
  if (value === null || typeof value === "string") return value;
  throw new Error("数据服务响应格式无效。");
}
export function parseDataServiceStatus(value: unknown): DataServiceStatus {
  if (
    !isRecord(value) ||
    !isRecord(value.connection) ||
    typeof value.username !== "string" ||
    typeof value.configured !== "boolean" ||
    typeof value.catalog_count !== "number" ||
    !Number.isInteger(value.catalog_count) ||
    value.catalog_count < 0
  )
    throw new Error("数据服务响应格式无效。");
  const storage = value.credential_storage;
  if (storage !== "none" && storage !== "session" && storage !== "keyring")
    throw new Error("凭证状态无效。");
  return {
    username: value.username,
    configured: value.configured,
    credentialStorage: storage,
    phase: phase(value.connection.status),
    errorCode: nullableText(value.connection.error_code),
    message: nullableText(value.connection.message),
    updatedAt: nullableText(value.connection.updated_at),
    sdkVersion: nullableText(value.sdk_version),
    catalogCount: value.catalog_count,
  };
}

export const localDataService: DataServiceAdapter = {
  status: async (signal) =>
    parseDataServiceStatus(
      await requestJson("/api/v1/data/connection", { signal }),
    ),
  save: async (value) =>
    parseDataServiceStatus(
      await requestJson("/api/v1/data/credentials", {
        method: "PUT",
        body: JSON.stringify(value),
      }),
    ),
  connect: async () =>
    parseDataServiceStatus(
      await requestJson("/api/v1/data/connect", { method: "POST" }),
    ),
  disconnect: async () =>
    parseDataServiceStatus(
      await requestJson("/api/v1/data/disconnect", { method: "POST" }),
    ),
};
