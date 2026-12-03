import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { TickStreamContext, useTickResource } from "./TickResource";
import type { ReadState } from "../../../shared/lib/readResource";
import type { Tick } from "./types";

it("only subscribes while the Tick tab is active and releases on contract changes", () => {
  const release = vi.fn();
  const snapshot: ReadState<Tick[]> = {
    packet: null,
    pending: true,
    error: null,
    failedAt: null,
  };
  const factory = vi.fn(() => ({
    getSnapshot: () => snapshot,
    subscribe: vi.fn(() => release),
    retry: async () => {},
  }));
  const wrapper = ({ children }: PropsWithChildren) => (
    <TickStreamContext value={factory}>{children}</TickStreamContext>
  );
  const contract = mockMarketData.contracts[0];
  const { rerender, unmount } = renderHook(
    ({ active, id }) =>
      useTickResource(
        mockMarketData,
        { ...contract, id, kind: "future" },
        active,
      ),
    { wrapper, initialProps: { active: false, id: contract.id } },
  );
  expect(factory).not.toHaveBeenCalled();
  rerender({ active: true, id: contract.id });
  expect(factory).toHaveBeenCalledTimes(1);
  rerender({ active: true, id: "SHFE.cu2702" });
  expect(release).toHaveBeenCalledTimes(1);
  rerender({ active: false, id: "SHFE.cu2702" });
  expect(release).toHaveBeenCalledTimes(2);
  unmount();
});
