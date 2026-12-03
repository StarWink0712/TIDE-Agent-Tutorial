import { afterEach, expect, it, vi } from "vitest";
import { createDataServiceStore } from "./dataServiceStore";
import type { DataServiceAdapter, DataServiceStatus } from "../api/dataService";

const disconnected: DataServiceStatus = {
  username: "saved-user",
  configured: true,
  credentialStorage: "keyring",
  phase: "disconnected",
  errorCode: null,
  message: null,
  updatedAt: null,
  sdkVersion: "3.10.6",
  catalogCount: 0,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
function adapter(): DataServiceAdapter {
  return {
    status: vi.fn().mockResolvedValue(disconnected),
    save: vi.fn().mockResolvedValue(disconnected),
    connect: vi
      .fn()
      .mockResolvedValue({ ...disconnected, phase: "connecting" }),
    disconnect: vi.fn().mockResolvedValue(disconnected),
  };
}
afterEach(() => vi.useRealTimers());

it("serializes mutations and prevents an obsolete status read from overriding them", async () => {
  const source = adapter();
  const store = createDataServiceStore(source);
  store.start();
  await Promise.resolve();
  const oldRead = deferred<DataServiceStatus>();
  vi.mocked(source.status).mockReturnValueOnce(oldRead.promise);
  const read = store.refresh();
  const write = deferred<DataServiceStatus>();
  vi.mocked(source.save).mockReturnValueOnce(write.promise);
  const saving = store.save({
    username: "new-user",
    password: "test-password",
    remember: false,
  });
  expect(vi.mocked(source.status).mock.calls[1][0].aborted).toBe(true);
  expect(await store.connect()).toBe(false);
  expect(source.connect).not.toHaveBeenCalled();
  write.resolve({
    ...disconnected,
    username: "new-user",
    credentialStorage: "session",
  });
  expect(await saving).toBe(true);
  oldRead.resolve({ ...disconnected, phase: "connected" });
  await read;
  expect(store.getSnapshot()).toMatchObject({
    pending: false,
    checking: false,
    status: { username: "new-user", phase: "disconnected" },
  });
  expect(JSON.stringify(store.getSnapshot())).not.toContain("test-password");
  store.stop();
});

it("polls transitions and connected status at their existing cadence and stops after disconnect", async () => {
  vi.useFakeTimers();
  const source = adapter();
  const store = createDataServiceStore(source);
  store.start();
  await Promise.resolve();
  await store.connect();
  vi.mocked(source.status).mockResolvedValue({
    ...disconnected,
    phase: "connected",
    catalogCount: 100,
  });
  await vi.advanceTimersByTimeAsync(999);
  expect(source.status).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(source.status).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(10000);
  expect(source.status).toHaveBeenCalledTimes(3);
  await store.disconnect();
  await vi.advanceTimersByTimeAsync(20000);
  expect(source.status).toHaveBeenCalledTimes(3);
  store.stop();
});

it("supports explicit recovery after a failed read and never automatically retries credential writes", async () => {
  vi.useFakeTimers();
  const source = adapter();
  vi.mocked(source.status).mockRejectedValueOnce(new Error("状态读取失败"));
  const store = createDataServiceStore(source);
  store.start();
  await Promise.resolve();
  expect(store.getSnapshot()).toMatchObject({
    checking: false,
    error: "状态读取失败",
    status: null,
  });
  await vi.advanceTimersByTimeAsync(60000);
  expect(source.status).toHaveBeenCalledTimes(1);
  await store.refresh();
  expect(store.getSnapshot()).toMatchObject({
    error: "",
    status: disconnected,
  });
  vi.mocked(source.save).mockRejectedValueOnce(new Error("保存未确认"));
  expect(
    await store.save({
      username: "changed",
      password: "test-password",
      remember: true,
    }),
  ).toBe(false);
  await vi.advanceTimersByTimeAsync(60000);
  expect(source.save).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot()).toMatchObject({
    pending: false,
    status: disconnected,
    error: "保存未确认",
  });
  store.stop();
});

it("aborts outstanding reads when the provider stops and does not poll afterward", async () => {
  vi.useFakeTimers();
  const source = adapter();
  const read = deferred<DataServiceStatus>();
  vi.mocked(source.status).mockReturnValueOnce(read.promise);
  const store = createDataServiceStore(source);
  store.start();
  store.stop();
  read.resolve({ ...disconnected, phase: "connected" });
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(60000);
  expect(store.getSnapshot().status).toBeNull();
  expect(vi.mocked(source.status).mock.calls[0][0].aborted).toBe(true);
  expect(source.status).toHaveBeenCalledTimes(1);
});
