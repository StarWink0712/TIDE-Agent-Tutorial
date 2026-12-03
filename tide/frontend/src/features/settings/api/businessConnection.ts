import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { ReadFailure } from "../../../shared/lib/readResource";
import type { ConnectionProbe } from "../model/ConnectionContext";
import { parseDataServiceStatus } from "./dataService";

export const businessConnectionProbe: ConnectionProbe = async (
  service,
  signal,
) => {
  if (
    service.kind !== "business" &&
    service.kind !== "market" &&
    service.kind !== "model"
  )
    throw new ReadFailure("UNAVAILABLE");
  try {
    if (service.kind === "model") {
      await requestJson(
        `/api/v1/agent/models/${encodeURIComponent(service.id.replace(/^model:/, ""))}/check`,
        { method: "POST", signal },
      );
      return;
    }
    if (service.kind === "market") {
      const value = parseDataServiceStatus(
        await requestJson("/api/v1/data/connection", { signal }),
      );
      if (value.phase === "connected") return;
      if (value.errorCode === "UPSTREAM_AUTH_REQUIRED")
        throw new ReadFailure("AUTH_REQUIRED");
      throw new ReadFailure("DISCONNECTED");
    }
    const status = await requestJson("/api/v1/system/status", { signal });
    if (
      !isRecord(status) ||
      status.status !== "ready" ||
      status.storage !== "ready"
    )
      throw new ReadFailure("UNAVAILABLE");
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) throw new ReadFailure("AUTH_REQUIRED");
      if (error.code === "DISCONNECTED") throw new ReadFailure("DISCONNECTED");
    }
    throw error;
  }
};
