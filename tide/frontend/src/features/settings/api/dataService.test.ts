import { describe, expect, it } from "vitest";
import { parseDataServiceStatus } from "./dataService";

const snapshot = {
  username: "account",
  configured: true,
  credential_storage: "session",
  sdk_version: "3.10.6",
  catalog_count: 0,
  connection: {
    status: "disconnected",
    error_code: null,
    message: null,
    updated_at: null,
  },
};
describe("data connection contract", () => {
  it("does not turn a saved profile into a connected session", () => {
    expect(parseDataServiceStatus(snapshot)).toMatchObject({
      configured: true,
      phase: "disconnected",
    });
  });
  it("rejects malformed connection data", () => {
    expect(() =>
      parseDataServiceStatus({ ...snapshot, catalog_count: -1 }),
    ).toThrow();
    expect(() =>
      parseDataServiceStatus({
        ...snapshot,
        connection: { ...snapshot.connection, status: "unknown" },
      }),
    ).toThrow();
  });
});
