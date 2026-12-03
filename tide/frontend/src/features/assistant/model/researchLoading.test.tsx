import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import type { PropsWithChildren } from "react";
import {
  AgentWorkspaceProvider,
  useAgentWorkspace,
} from "./AgentWorkspaceContext";
import { captureResearchContext } from "./research";
import { statisticalResearchSource } from "./statisticalResearch";
import { mockMarketData } from "../../../mocks/marketDataSource";
import type { Candle } from "../../market/api/types";
import type { DataPacket } from "../../../shared/lib/readResource";

it("shares asynchronous research samples and ignores superseded scope results", async () => {
  const requests: ((packet: DataPacket<Candle[]>) => void)[] = [];
  const loader = () =>
    new Promise<DataPacket<Candle[]>>((resolve) => {
      requests.push(resolve);
    });
  const wrapper = ({ children }: PropsWithChildren) => (
    <AgentWorkspaceProvider
      source={statisticalResearchSource}
      candleLoader={loader}
    >
      {children}
    </AgentWorkspaceProvider>
  );
  const { result } = renderHook(useAgentWorkspace, { wrapper });
  const contract = mockMarketData.contracts[0];
  act(() =>
    result.current.prepareResearch(
      captureResearchContext(contract, "日K", []),
      "",
      true,
    ),
  );
  const id = result.current.conversation!.id;
  expect(result.current.conversation?.research?.loading).toBe(true);
  act(() =>
    result.current.changeResearchScope(
      id,
      captureResearchContext(contract, "月K", []),
      true,
    ),
  );
  await act(async () =>
    requests[0]({
      data: mockMarketData.getCandles(contract, "日K"),
      updatedAt: null,
    }),
  );
  expect(result.current.conversation?.research?.context.candles).toHaveLength(
    0,
  );
  await act(async () =>
    requests[1]({
      data: mockMarketData.getCandles(contract, "月K"),
      updatedAt: null,
    }),
  );
  await waitFor(() =>
    expect(result.current.conversation?.research?.loading).toBe(false),
  );
  act(() => result.current.analyzeResearch(id));
  expect(result.current.conversation?.research?.source.isSample).toBe(false);
  expect(result.current.conversation?.research?.report?.summary).toContain(
    "月K",
  );
});
