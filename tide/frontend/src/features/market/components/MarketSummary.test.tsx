import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { mockMarketData } from "../../../mocks/marketDataSource";
import MarketSummary from "./MarketSummary.jsx";

it("counts valid main-contract changes without letting one missing value hide the distribution", () => {
  const contracts = [2, -1, 0, Number.NaN, 5].map((change, index) => ({
    ...mockMarketData.contracts[index],
    isMain: index !== 4,
    change,
  }));
  const view = (items = contracts) => (
    <MarketSummary
      contracts={items}
      exchanges={mockMarketData.exchanges}
      favoriteCount={0}
      openContract={vi.fn()}
    />
  );
  const { rerender } = render(view());
  const distribution = screen.getByRole("group", { name: "主力合约涨跌分布" });
  expect(distribution).toHaveTextContent("主力涨跌1涨1跌1 平 · 1 未计入");
  expect(
    screen.queryByRole("region", { name: "主力合约排行" }),
  ).not.toBeInTheDocument();
  rerender(
    view(contracts.map((contract) => ({ ...contract, change: Number.NaN }))),
  );
  expect(distribution).toHaveTextContent("—涨—跌");
  expect(within(distribution).getByText("4 未计入")).toBeInTheDocument();
});
