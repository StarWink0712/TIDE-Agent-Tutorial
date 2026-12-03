import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import {
  ConfigConflict,
  ConfigRejected,
  type ConfigAdapter,
  type RemoteConfigSnapshot,
} from "../../../shared/lib/configStore";

function parseSnapshot(value: unknown): RemoteConfigSnapshot {
  if (
    !isRecord(value) ||
    typeof value.revision !== "number" ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    (value.document !== null && !isRecord(value.document))
  )
    throw new Error("工作区响应格式无效。");
  return { revision: value.revision, document: value.document };
}
export const localWorkspace: ConfigAdapter = {
  async load(signal) {
    return parseSnapshot(
      await requestJson("/api/v1/preferences/workspace", { signal }),
    );
  },
  async save(value, revision, migrationSource) {
    try {
      return parseSnapshot(
        await requestJson("/api/v1/preferences/workspace", {
          method: "PUT",
          body: JSON.stringify({
            expected_revision: revision,
            document: { schemaVersion: 1, sections: value },
            migration_source: migrationSource || null,
          }),
        }),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409)
        throw new ConfigConflict(error.message);
      if (error instanceof ApiError && [413, 422].includes(error.status))
        throw new ConfigRejected(error.message);
      throw error;
    }
  },
};
