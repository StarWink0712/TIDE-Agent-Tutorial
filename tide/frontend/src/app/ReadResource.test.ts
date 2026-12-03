import { expect, it, vi } from "vitest";
import {
  createReadResource,
  ReadFailure,
  type DataPacket,
} from "../shared/lib/readResource";
import { deferred, readSequence } from "../mocks/connectionScenarios";

const initial = { data: [1], updatedAt: "2026-11-30T14:55:00+08:00" };
it("retains data on interruption and replaces it on recovery", async () => {
  const recovered = {
    ...initial,
    data: [2],
    updatedAt: "2026-12-01T09:01:00+08:00",
  };
  const resource = createReadResource(
    initial,
    readSequence("DISCONNECTED", recovered),
  );
  await resource.retry();
  expect(resource.getSnapshot()).toMatchObject({
    packet: initial,
    error: "DISCONNECTED",
    pending: false,
  });
  await resource.retry();
  expect(resource.getSnapshot()).toEqual({
    packet: recovered,
    error: null,
    failedAt: null,
    pending: false,
  });
});
it("locks duplicate reads and ignores results after abort even when loader ignores signal", async () => {
  const old = deferred<DataPacket<number[]>>();
  const fresh = deferred<DataPacket<number[]>>();
  const loader = vi
    .fn()
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(fresh.promise);
  const resource = createReadResource(initial, loader);
  const first = resource.retry();
  await resource.retry();
  expect(loader).toHaveBeenCalledTimes(1);
  resource.abort();
  const second = resource.retry();
  fresh.resolve({ ...initial, data: [4] });
  await second;
  old.resolve({ ...initial, data: [99] });
  await first;
  expect(resource.getSnapshot().packet?.data).toEqual([4]);
});
it("never stores a raw adapter exception", async () => {
  const resource = createReadResource(null, async () => {
    throw new Error("Authorization: Bearer secret-token account=123456789");
  });
  await resource.retry();
  expect(JSON.stringify(resource.getSnapshot())).not.toMatch(
    /secret-token|123456789/,
  );
  expect(resource.getSnapshot().error).toBe("UNAVAILABLE");
});
it.each(["AUTH_REQUIRED", "FORBIDDEN", "TIMEOUT"] as const)(
  "preserves the safe %s classification without converting it to empty data",
  async (code) => {
    const resource = createReadResource(null, async () => {
      throw new ReadFailure(code);
    });
    await resource.retry();
    expect(resource.getSnapshot()).toMatchObject({ packet: null, error: code });
  },
);
