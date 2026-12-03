import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import { CandleLoaderContext } from "../../charts/model/CandleResource";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { useSeriesAnalysis } from "./useSeriesAnalysis";
import type { Candle } from "../api/types";
import type { DataPacket } from "../../../shared/lib/readResource";

it("uses asynchronous snapshots and retains the same samples for evidence", async () => {
  const contract = mockMarketData.contracts[0];
  const candles = mockMarketData.getCandles(contract, "日K");
  const source = { ...mockMarketData, getCandles: vi.fn(() => []) };
  const load = vi.fn(async () => ({ data: candles, updatedAt: null }));
  const wrapper = ({ children }: PropsWithChildren) => (
    <CandleLoaderContext value={load}>{children}</CandleLoaderContext>
  );
  const { result } = renderHook(
    () => useSeriesAnalysis(source, [contract], "日K", 20),
    { wrapper },
  );
  await act(() => result.current.generate());
  expect(result.current.result?.rows[0].candles).toEqual(candles.slice(-20));
  expect(source.getCandles).not.toHaveBeenCalled();
  candles[candles.length - 1] = { ...candles.at(-1)!, close: 1 };
  expect(result.current.result?.rows[0].candles.at(-1)?.close).not.toBe(1);
});

it("drops a late response after period changes", async () => {
  let resolve: (value: DataPacket<Candle[]>) => void = () => {};
  const contract = mockMarketData.contracts[0];
  const load = () =>
    new Promise<DataPacket<Candle[]>>((done) => {
      resolve = done;
    });
  const wrapper = ({ children }: PropsWithChildren) => (
    <CandleLoaderContext value={load}>{children}</CandleLoaderContext>
  );
  const { result, rerender } = renderHook(
    ({ period }) => useSeriesAnalysis(mockMarketData, [contract], period, 20),
    { wrapper, initialProps: { period: "日K" } },
  );
  let request: Promise<void>;
  act(() => {
    request = result.current.generate();
  });
  rerender({ period: "月K" });
  await act(async () => {
    resolve({
      data: mockMarketData.getCandles(contract, "日K"),
      updatedAt: null,
    });
    await request;
  });
  expect(result.current.result).toBeNull();
  expect(result.current.pending).toBe(false);
});
