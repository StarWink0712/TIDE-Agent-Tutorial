import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import {
  ConnectionProvider,
  useConnections,
  diagnosticSnapshot,
  type ServiceDescriptor,
} from "./ConnectionContext";
import { deferred } from "../../../mocks/connectionScenarios";
import { ReadFailure } from "../../../shared/lib/readResource";

const model: ServiceDescriptor = {
  id: "model:1",
  kind: "model",
  name: "Model",
  configured: true,
  enabled: true,
  revision: 1,
  href: "/settings",
};
it("keeps failures independent, deduplicates by source and clears them only on success", async () => {
  const probe = vi
    .fn()
    .mockRejectedValueOnce(new ReadFailure("AUTH_REQUIRED"))
    .mockRejectedValueOnce(new ReadFailure("AUTH_REQUIRED"))
    .mockResolvedValue(undefined);
  const services = [model, { ...model, id: "mcp:1", kind: "mcp" as const }];
  const { result } = renderHook(useConnections, {
    wrapper: ({ children }: PropsWithChildren) => (
      <ConnectionProvider services={services} probe={probe}>
        {children}
      </ConnectionProvider>
    ),
  });
  await act(() => result.current.check(model.id));
  await act(() => result.current.check(model.id));
  expect(result.current.states[model.id]).toMatchObject({
    status: "failed",
    occurrences: 2,
  });
  expect(result.current.states["mcp:1"].status).toBe("disconnected");
  await act(() => result.current.check(model.id));
  expect(result.current.states[model.id]).toMatchObject({
    status: "connected",
    error: null,
    occurrences: 0,
  });
});
it("locks duplicate probes and discards results after a configuration revision", async () => {
  const pending = deferred<void>();
  const probe = vi.fn(() => pending.promise);
  let services = [model];
  const { result, rerender } = renderHook(useConnections, {
    wrapper: ({ children }: PropsWithChildren) => (
      <ConnectionProvider services={services} probe={probe}>
        {children}
      </ConnectionProvider>
    ),
  });
  act(() => {
    void result.current.check(model.id);
    void result.current.check(model.id);
  });
  expect(probe).toHaveBeenCalledTimes(1);
  expect(result.current.states[model.id].status).toBe("connecting");
  services = [{ ...model, revision: 2 }];
  rerender();
  expect(result.current.states[model.id].status).toBe("disconnected");
  await act(async () => {
    pending.resolve();
    await pending.promise;
  });
  expect(result.current.states[model.id].status).toBe("disconnected");
});
it("aborts removed services and does not test disabled or unconfigured instances", async () => {
  const pending = deferred<void>();
  const probe = vi.fn(
    (_service: ServiceDescriptor, _signal: AbortSignal) => pending.promise,
  );
  let services = [
    model,
    { ...model, id: "off", enabled: false },
    { ...model, id: "new", configured: false },
  ];
  const { result, rerender } = renderHook(useConnections, {
    wrapper: ({ children }: PropsWithChildren) => (
      <ConnectionProvider services={services} probe={probe}>
        {children}
      </ConnectionProvider>
    ),
  });
  act(() => {
    void result.current.check("off");
    void result.current.check("new");
    void result.current.check(model.id);
  });
  expect(probe).toHaveBeenCalledTimes(1);
  services = [];
  rerender();
  expect(probe.mock.calls[0][1].aborted).toBe(true);
  await act(async () => {
    pending.resolve();
    await pending.promise;
  });
  expect(result.current.states).toEqual({});
});
it("exports allowlisted diagnostics without user-controlled identifiers or raw errors", async () => {
  const services = [
    {
      ...model,
      id: "123456789",
      name: "sk-secret",
      href: "https://user:password@example.com",
    },
  ];
  const probe = vi.fn().mockRejectedValue(new Error("token=abc"));
  const { result } = renderHook(useConnections, {
    wrapper: ({ children }: PropsWithChildren) => (
      <ConnectionProvider services={services} probe={probe}>
        {children}
      </ConnectionProvider>
    ),
  });
  await act(() => result.current.check(services[0].id));
  const exported = JSON.stringify(
    diagnosticSnapshot(services, result.current.states),
  );
  expect(exported).not.toMatch(/123456789|sk-secret|password|token=abc/);
  expect(exported).toContain("UNAVAILABLE");
});
