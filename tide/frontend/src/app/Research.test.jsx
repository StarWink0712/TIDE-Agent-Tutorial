import { expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period, model }) => (
    <div
      role="img"
      aria-label={`${contract.name} ${period}图表`}
      data-evidence={model.evidenceCount}
      data-panels={model.panels.map((panel) => panel.key).join(",")}
    />
  ),
}));

function setup(path = "/", data = mockMarketData) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App marketData={data} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const panel = () =>
  within(screen.getByRole("region", { name: "合约研究助手" }));
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));

it("opens from a quote, confirms scope, locates evidence and clears the chart marker", async () => {
  const user = setup();
  await user.click(
    await screen.findByRole("button", {
      name: "AI 分析 沪铜 cu2701",
      exact: true,
    }),
  );
  await screen.findByRole("region", { name: "合约研究助手" });
  expect(
    panel().queryByRole("region", { name: "统计分析结果" }),
  ).not.toBeInTheDocument();
  await user.selectOptions(
    panel().getByRole("combobox", { name: "分析周期" }),
    "15分钟",
  );
  await user.selectOptions(
    panel().getByRole("combobox", { name: "分析样本范围" }),
    "60",
  );
  await user.click(panel().getByRole("button", { name: "生成统计分析" }));
  expect(
    panel().getByRole("region", { name: "统计分析结果" }),
  ).toHaveTextContent("60 根15分钟");
  await user.click(
    panel().getByRole("button", { name: "在图表中查看成交与持仓" }),
  );
  const chart = screen.getByRole("img", { name: "沪铜 15分钟图表" });
  expect(chart).toHaveAttribute("data-evidence", "60");
  expect(chart).toHaveAttribute("data-panels", "volume,openInterest,macd");
  await user.click(screen.getByRole("button", { name: "清除标记" }));
  expect(chart).toHaveAttribute("data-evidence", "0");
});

it("keeps research pinned to its original contract and shares follow-ups and drafts with the assistant", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", {
      name: "AI 分析 沪铜 cu2701",
      exact: true,
    }),
  );
  await user.click(panel().getByRole("button", { name: "生成统计分析" }));
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  expect(panel().getByRole("status")).toHaveTextContent("保留的是 沪铜 cu2701");
  expect(panel().getByLabelText("本次分析范围")).toHaveTextContent("cu2701");
  await user.click(panel().getByRole("button", { name: "继续追问" }));
  await user.type(
    panel().getByRole("textbox", { name: "对话草稿" }),
    "需要更多供需信息",
  );
  await user.click(panel().getByRole("button", { name: "涨跌幅是怎么算的？" }));
  await user.click(panel().getByRole("button", { name: "展开研究" }));
  await screen.findByRole("heading", { name: "Agent 助手" });
  expect(await screen.findByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "需要更多供需信息",
  );
  expect(screen.getByLabelText("研究追问记录")).toHaveTextContent(
    "不是行情列表",
  );
  await user.click(
    screen.getByRole("button", { name: "在图表中查看价格区间" }),
  );
  expect(
    await screen.findByRole("img", { name: "沪铜 日K图表" }),
  ).toHaveAttribute("data-evidence", "20");
  expect(panel().getByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "需要更多供需信息",
  );
  expect(panel().getByLabelText("研究追问记录")).toHaveTextContent(
    "不是行情列表",
  );
});

it("starts separate research from a watchlist without replacing an existing result", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", {
      name: "AI 分析 沪铜 cu2701",
      exact: true,
    }),
  );
  await user.click(panel().getByRole("button", { name: "生成统计分析" }));
  await user.click(
    screen.getByRole("button", {
      name: "AI 分析自选 沪金 au2702",
      exact: true,
    }),
  );
  expect(panel().getByLabelText("本次分析范围")).toHaveTextContent("au2702");
  expect(
    panel().queryByRole("region", { name: "统计分析结果" }),
  ).not.toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "助手", exact: true }));
  await user.click(
    await screen.findByRole("button", {
      name: /沪铜 cu2701 · 日K\s*量价研究记录/,
    }),
  );
  expect(
    screen.getByRole("region", { name: "统计分析结果" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("cu2701");
});

it("prevents analysis with insufficient data rather than displaying a successful empty report", async () => {
  const user = setup("/", { ...mockMarketData, getCandles: () => [] });
  await user.click(
    await screen.findByRole("button", {
      name: "AI 分析 沪铜 cu2701",
      exact: true,
    }),
  );
  expect(
    await screen.findByRole("button", { name: "生成统计分析" }),
  ).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("样本不足");
  expect(
    screen.getByText("当前周期暂无行情数据，无法绘制图表。"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "统计分析结果" }),
  ).not.toBeInTheDocument();
});
