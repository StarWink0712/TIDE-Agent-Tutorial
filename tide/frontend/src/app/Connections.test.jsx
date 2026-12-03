import { act, render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";
import { mockTradingPreview } from "../mocks/trading";
import {
  deferred,
  mockMarketUpdatedAt,
  readSequence,
} from "../mocks/connectionScenarios";
import { ReadFailure } from "../shared/lib/readResource";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, model }) => (
    <div role="img" aria-label={`${contract.code}图表`}>
      {model.candles?.length}
    </div>
  ),
}));
function setup(props = {}, path = "/") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const packet = (data) => ({ data, updatedAt: mockMarketUpdatedAt });
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));

it("preserves old market rows during failure and refreshes data after read-only retry", async () => {
  const changed = {
    ...mockMarketData,
    contracts: mockMarketData.contracts.map((item) => ({
      ...item,
      price: 12345,
    })),
  };
  const pending = deferred();
  const loader = vi
    .fn()
    .mockRejectedValueOnce(new ReadFailure("DISCONNECTED"))
    .mockReturnValueOnce(pending.promise);
  const user = setup({ marketLoader: loader });
  expect(await screen.findByRole("alert")).toHaveTextContent("连接已中断");
  expect(screen.getByRole("alert")).toHaveTextContent("保留上次数据");
  expect(screen.getByRole("table")).toHaveTextContent("78,460");
  await user.click(screen.getByRole("button", { name: "重新获取" }));
  expect(screen.getByRole("button", { name: "正在获取…" })).toBeDisabled();
  await act(async () => pending.resolve(packet(changed)));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("table")).toHaveTextContent("12,345");
  expect(loader).toHaveBeenCalledTimes(2);
});
it("isolates first-load market errors from navigation and account data", async () => {
  const user = setup({
    marketInitial: null,
    marketLoader: readSequence("FORBIDDEN"),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("没有访问权限");
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "账户" }));
  expect(await screen.findByLabelText("账户资金摘要")).toHaveTextContent(
    "506,820",
  );
});

it("handles an empty contract catalog without crashing or redirect loops", async () => {
  const user = setup({
    marketData: { ...mockMarketData, contracts: [], initialFavorites: [] },
  });
  expect(await screen.findByText("暂无行情数据")).toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "看盘" }));
  expect(await screen.findByText("暂无行情数据")).toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "交易" }));
  expect(await screen.findByText("暂无行情数据")).toBeInTheDocument();
});
it("displays chart authentication errors and ignores an earlier contract's late result", async () => {
  const old = deferred();
  const newer = deferred();
  const loader = vi.fn((contract) =>
    contract.id === "SHFE.cu2701" ? old.promise : newer.promise,
  );
  const user = setup({ candleLoader: loader }, "/trade/SHFE.cu2701");
  await screen.findByText("正在加载图表数据");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "交易合约" }),
    "DCE.m2701",
  );
  await act(async () => newer.reject(new ReadFailure("AUTH_REQUIRED")));
  expect(screen.getByRole("alert")).toHaveTextContent("认证失败");
  const copper = mockMarketData.contracts.find(
    (item) => item.id === "SHFE.cu2701",
  );
  await act(async () =>
    old.resolve(packet(mockMarketData.getCandles(copper, "日K"))),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("认证失败");
  expect(
    screen.queryByRole("img", { name: "cu2701图表" }),
  ).not.toBeInTheDocument();
  expect(loader.mock.calls[0][2].aborted).toBe(true);
});
it("keeps external account reads separate and discards the previous account response", async () => {
  const old = deferred();
  const accountLoader = vi.fn((id) =>
    id === "preview"
      ? old.promise
      : Promise.reject(new ReadFailure("FORBIDDEN")),
  );
  const user = setup({ accountLoader }, "/accounts");
  await user.click(await screen.findByRole("button", { name: "添加账户" }));
  await user.type(screen.getByLabelText("账户名称"), "独立账户");
  await user.type(screen.getByLabelText("期货公司 / 模拟服务"), "期货公司");
  await user.type(screen.getByLabelText("资金账号"), "12345678");
  await user.click(screen.getByRole("button", { name: "保存账户配置" }));
  await waitFor(() =>
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("没有访问权限"),
  );
  await act(async () => old.resolve(packet(mockTradingPreview)));
  expect(screen.getByLabelText("账户资金摘要")).not.toHaveTextContent(
    "506,820",
  );
  expect(screen.getByLabelText("账户资金摘要")).toHaveTextContent("—");
  expect(accountLoader.mock.calls[0][1].aborted).toBe(true);
});
it("shows unknown trade outcomes for verification without allowing cancellation or resubmission", async () => {
  const preview = {
    ...mockTradingPreview,
    orders: [
      {
        ...mockTradingPreview.orders[0],
        status: "unknown",
        message: "回报中断",
      },
    ],
  };
  const user = setup({ tradingPreview: preview }, "/accounts");
  await user.click(await screen.findByRole("tab", { name: /未完成委托/ }));
  expect(screen.getByText("待核对")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "撤单", exact: true }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "撤销当前筛选挂单" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "核对详情" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("确认前不要重复提交");
  expect(
    screen.queryByRole("button", { name: /重发|重试/ }),
  ).not.toBeInTheDocument();
});
it("requires diagnostic preview before export and never pretends unavailable services are connected", async () => {
  const user = setup();
  await user.click(screen.getByRole("button", { name: "连接状态" }));
  const dialog = within(screen.getByRole("dialog", { name: "连接与诊断" }));
  expect(
    dialog
      .getAllByRole("button", { name: "测试连接" })
      .every((button) => button.disabled),
  ).toBe(true);
  expect(
    dialog.queryByRole("button", { name: "导出诊断" }),
  ).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "预览诊断" }));
  expect(
    dialog.getByRole("region", { name: "诊断导出预览" }),
  ).toHaveTextContent('"status": "disconnected"');
  expect(dialog.getByRole("button", { name: "导出诊断" })).toBeEnabled();
});

it("renders partial account fields as unavailable while retaining the received amounts", async () => {
  setup(
    {
      accountLoader: readSequence({
        ...packet({
          ...mockTradingPreview,
          funds: { ...mockTradingPreview.funds, available: null, margin: null },
        }),
        partial: true,
      }),
    },
    "/accounts",
  );
  await screen.findAllByText("部分数据缺失");
  const summary = screen.getByLabelText("账户资金摘要");
  expect(summary).toHaveTextContent("506,820.00");
  expect(within(summary).getByText("可用资金").parentElement).toHaveTextContent(
    "—",
  );
  expect(within(summary).getByText("风险度").parentElement).toHaveTextContent(
    "—",
  );
});
it("model failure preserves assistant drafts and a successful model check does not enable Agent execution", async () => {
  const probe = vi
    .fn()
    .mockRejectedValueOnce(new ReadFailure("AUTH_REQUIRED"))
    .mockResolvedValue(undefined);
  const user = setup({ connectionProbe: probe }, "/settings");
  await user.type(await screen.findByLabelText("API Key"), "secret-key");
  await user.click(screen.getByRole("button", { name: "保存配置" }));
  await user.click(screen.getByRole("button", { name: "设为默认" }));
  await user.click(screen.getByRole("button", { name: "测试连接" }));
  await user.click(nav().getByRole("link", { name: "助手" }));
  const draft = await screen.findByRole("textbox", { name: "对话草稿" });
  await user.type(draft, "分析当前市场");
  expect(screen.getByRole("alert")).toHaveTextContent("认证失败");
  await user.click(screen.getByRole("button", { name: "测试连接" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(draft).toHaveValue("分析当前市场");
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
});
