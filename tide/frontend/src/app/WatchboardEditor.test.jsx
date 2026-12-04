import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MarketDataProvider } from "../features/market/api/MarketDataContext";
import WatchboardEditor from "../features/market/components/WatchboardEditor";
import { mockMarketData } from "../mocks/marketDataSource";

function editor(source, props) {
  return (
    <MarketDataProvider source={source} initial={null}>
      <WatchboardEditor title="合约对比看板" close={() => {}} {...props} />
    </MarketDataProvider>
  );
}

it("keeps prefilled symbols while the backend instrument directory loads", async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  const props = { prefillSymbols: ["SHFE.cu2701", "SHFE.rb2701"], save };
  const { rerender } = render(
    editor({ ...mockMarketData, contracts: [] }, props),
  );
  expect(screen.getByLabelText("已选看板合约")).toHaveTextContent(
    "SHFE.cu2701",
  );
  rerender(editor(mockMarketData, props));
  expect(screen.getByRole("checkbox", { name: "沪铜cu2701" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "螺纹钢rb2701" })).toBeChecked();
  await user.click(screen.getByRole("button", { name: "创建看板" }));
  expect(save).toHaveBeenCalledWith("合约对比看板", {
    kind: "watchboard",
    symbols: props.prefillSymbols,
    columns: ["last", "change", "position"],
    period: "日K",
  });
});

it("normalizes URL-prefilled symbols to the backend watchboard bounds", async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  const symbols = Array.from({ length: 18 }, (_, i) => `SHFE.cu${2701 + i}`);
  render(
    editor(
      { ...mockMarketData, contracts: [] },
      { prefillSymbols: ["", "x".repeat(129), symbols[0], ...symbols], save },
    ),
  );
  expect(
    within(screen.getByLabelText("已选看板合约")).getAllByRole("button"),
  ).toHaveLength(16);
  await user.click(screen.getByRole("button", { name: "创建看板" }));
  expect(save.mock.calls[0][1].symbols).toEqual(symbols.slice(0, 16));
});

it("excludes unknown prefilled symbols when the instrument directory is ready", () => {
  render(
    editor(mockMarketData, {
      prefillSymbols: ["SHFE.cu2701", "UNKNOWN.invalid"],
      save: vi.fn(),
    }),
  );
  const selected = within(screen.getByLabelText("已选看板合约"));
  expect(selected.getAllByRole("button")).toHaveLength(1);
  expect(selected.getByRole("button", { name: "沪铜" })).toBeInTheDocument();
});
