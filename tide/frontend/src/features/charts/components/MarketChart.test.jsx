import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MarketChart from "./MarketChart.jsx";

const chart = vi.hoisted(() => ({
  on: vi.fn(),
  off: vi.fn(),
  dispose: vi.fn(),
  resize: vi.fn(),
  getOption: vi.fn(() => ({})),
  setOption: vi.fn(),
  dispatchAction: vi.fn(),
  getWidth: () => 800,
  convertToPixel: (_, point) => point,
}));
vi.mock("echarts/core", () => ({ use: vi.fn(), init: () => chart }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("uses current brush inputs and detaches the listener before disposing the chart", () => {
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  const model = {
    height: 400,
    mainGrid: { top: 20, height: 290 },
    panels: [],
    times: [100, 200, 300],
    option: { dataZoom: [{ type: "inside" }] },
  };
  const props = {
    model,
    contract: { id: "test", name: "test" },
    period: "日K",
    onRangeSelected: vi.fn(),
  };
  const view = render(<MarketChart {...props} selecting />);
  const handler = chart.on.mock.calls[0][1];
  act(() => handler({ areas: [{ coordRange: [0, 2] }] }));
  expect(props.onRangeSelected).toHaveBeenCalledWith({
    startTime: 100,
    endTime: 300,
    count: 3,
  });
  expect(chart.setOption.mock.lastCall[0]).toMatchObject({
    toolbox: { show: false },
    dataZoom: [{ disabled: true }],
  });

  const updatedSelection = vi.fn();
  view.rerender(<MarketChart {...props} onRangeSelected={updatedSelection} />);
  act(() => handler({ areas: [{ coordRange: [0, 2] }] }));
  expect(updatedSelection).not.toHaveBeenCalled();
  expect(chart.setOption.mock.lastCall[0].dataZoom[0].disabled).toBe(false);
  view.rerender(
    <MarketChart
      {...props}
      selecting
      model={{ ...model, times: [400, 500, 600] }}
      onRangeSelected={updatedSelection}
    />,
  );
  act(() => handler({ areas: [{ coordRange: [0, 1] }] }));
  expect(updatedSelection).toHaveBeenCalledWith({
    startTime: 400,
    endTime: 500,
    count: 2,
  });
  expect(chart.on).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(chart.off).toHaveBeenCalledWith("brushEnd", handler);
  expect(chart.off.mock.invocationCallOrder[0]).toBeLessThan(
    chart.dispose.mock.invocationCallOrder[0],
  );
});

it("applies time windows silently, preserves them across prepends and lets new research evidence take focus", () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const model = {
    height: 330,
    mainGrid: { top: 20, height: 220 },
    times: [100, 200, 300],
    panels: [],
    option: { dataZoom: [{ start: 0, end: 100 }] },
  };
  const props = {
    model,
    contract: { id: "CU", name: "铜" },
    period: "日K",
    viewport: { id: "date", startTime: 200, endTime: 300 },
    onWindowChanged: vi.fn(),
  };
  const view = render(<MarketChart {...props} />);
  expect(chart.dispatchAction).toHaveBeenCalledWith(
    { type: "dataZoom", start: 50, end: 100 },
    { silent: true },
  );
  chart.getOption.mockReturnValue({ dataZoom: [{ start: 50, end: 100 }] });
  act(() => chart.on.mock.calls.find(([name]) => name === "datazoom")[1]());
  expect(props.onWindowChanged).toHaveBeenCalledWith({
    startTime: 200,
    endTime: 300,
  });
  const earlier = { ...model, times: [0, 100, 200, 300] };
  view.rerender(<MarketChart {...props} model={earlier} />);
  expect(chart.setOption.mock.lastCall[0].dataZoom[0].start).toBeCloseTo(
    200 / 3,
  );
  chart.dispatchAction.mockClear();
  view.rerender(
    <MarketChart
      {...props}
      model={{
        ...earlier,
        focusKey: "new-research",
        option: { dataZoom: [{ start: 0, end: 30 }] },
      }}
    />,
  );
  expect(chart.setOption.mock.lastCall[0].dataZoom[0]).toMatchObject({
    start: 0,
    end: 30,
  });
  expect(
    chart.dispatchAction.mock.calls.some(
      ([action]) => action.type === "dataZoom",
    ),
  ).toBe(false);
  chart.getOption.mockReturnValue({});
});

it("restores a stationary tooltip after chart updates and clears it on leave or a different contract", () => {
  const model = {
    height: 330,
    mainGrid: { top: 20, height: 220 },
    times: [100, 200],
    panels: [],
    option: { dataZoom: [{ start: 0, end: 100 }] },
  };
  const props = { model, contract: { id: "CU", name: "铜" }, period: "日K" };
  const { rerender } = render(<MarketChart {...props} />);
  const image = screen.getByRole("img", { name: /铜 日K行情图/ });
  fireEvent.mouseMove(image, { clientX: 120, clientY: 80 });
  chart.dispatchAction.mockClear();
  rerender(<MarketChart {...props} model={{ ...model }} />);
  expect(chart.dispatchAction).toHaveBeenCalledWith({
    type: "showTip",
    x: 120,
    y: 80,
  });
  fireEvent.mouseLeave(image);
  expect(chart.dispatchAction).toHaveBeenCalledWith({ type: "hideTip" });
  chart.dispatchAction.mockClear();
  rerender(<MarketChart {...props} model={{ ...model }} />);
  expect(
    chart.dispatchAction.mock.calls.some(
      ([action]) => action.type === "showTip",
    ),
  ).toBe(false);
  fireEvent.mouseMove(image, { clientX: 120, clientY: 80 });
  chart.dispatchAction.mockClear();
  rerender(<MarketChart {...props} contract={{ id: "AU", name: "金" }} />);
  expect(
    chart.dispatchAction.mock.calls.some(
      ([action]) => action.type === "showTip",
    ),
  ).toBe(false);
});
