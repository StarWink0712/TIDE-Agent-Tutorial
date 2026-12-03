import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { downloadText } from "../shared/lib/downloadText";
import { useTrading } from "../features/trading/model/TradingContext";
import AppProviders from "./AppProviders.jsx";
import AppRoutes from "./routes.jsx";
import { mockAccountHistory, mockReviewSource } from "../mocks/tradingHistory";
import { useAlerts } from "../features/alerts/model/AlertsContext";

vi.mock("../shared/lib/downloadText", () => ({ downloadText: vi.fn() }));
vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, accountMarks = [] }) => (
    <div role="img" aria-label={`${contract.name}图表`}>
      {accountMarks.map((mark) => (
        <span key={mark.id}>{mark.label}</span>
      ))}
    </div>
  ),
}));
const setup = (path = "/accounts", props = {}) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
};
it("saves account-specific settings, explicitly fills preferences and enforces the volume cap", async () => {
  const user = setup("/trade/SHFE.cu2701");
  await user.click(await screen.findByRole("button", { name: "交易设置" }));
  await user.clear(screen.getByLabelText("默认手数"));
  await user.type(screen.getByLabelText("默认手数"), "2");
  await user.selectOptions(screen.getByLabelText("限价取价"), "opponent");
  await user.type(screen.getByLabelText("单笔最大手数", { exact: false }), "1");
  await user.click(screen.getByRole("button", { name: "保存交易设置" }));
  await user.clear(screen.getByLabelText("委托价格", { exact: true }));
  await user.type(screen.getByLabelText("委托价格", { exact: true }), "78000");
  await user.click(screen.getByRole("checkbox", { name: "成交点" }));
  expect(screen.getByLabelText("委托价格", { exact: true })).toHaveValue(78000);
  await user.click(screen.getByRole("button", { name: "按偏好填入限价" }));
  expect(screen.getByLabelText("委托价格", { exact: true })).not.toHaveValue(
    78000,
  );
  await user.clear(screen.getByLabelText("委托手数"));
  await user.type(screen.getByLabelText("委托手数"), "2");
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  expect(screen.getByRole("alert")).toHaveTextContent("最大手数 1");
  expect(JSON.stringify({ ...localStorage })).not.toContain("maxVolume");
});
it("creates, pauses and resumes position exits with separate trigger and limit prices", async () => {
  const user = setup("/trade/SHFE.cu2701");
  await user.click(
    (await screen.findAllByRole("button", { name: "设置止盈止损" }))[0],
  );
  expect(screen.getByLabelText("委托方向")).toHaveValue("SELL");
  expect(screen.getByLabelText("委托开平")).toHaveValue("CLOSEYESTERDAY");
  expect(screen.getByLabelText("条件委托手数")).toHaveValue(3);
  await user.clear(screen.getByLabelText("触发价格"));
  await user.type(screen.getByLabelText("触发价格"), "79000");
  expect(screen.getByLabelText("委托限价")).not.toHaveValue(79000);
  await user.click(screen.getByRole("button", { name: "保存为待监控" }));
  await user.click(screen.getByRole("tab", { name: "条件单" }));
  expect(screen.getByRole("tabpanel", { name: "条件单" })).toHaveTextContent(
    "待监控",
  );
  await user.click(screen.getByRole("button", { name: "暂停", exact: true }));
  await user.click(screen.getByRole("button", { name: "编辑 / 恢复" }));
  expect(screen.getByLabelText("触发价格")).toHaveValue(79000);
  await user.click(screen.getByRole("button", { name: "保存为待监控" }));
  expect(screen.getByRole("tabpanel", { name: "条件单" })).toHaveTextContent(
    "待监控",
  );
});
it("rechecks changed protections at final confirmation and deduplicates condition notifications", async () => {
  let controller, receive, alerts;
  function Probe() {
    controller = useTrading();
    alerts = useAlerts();
    return null;
  }
  render(
    <MemoryRouter initialEntries={["/trade/SHFE.cu2701"]}>
      <AppProviders
        tradingSampleSource={{
          subscribe(listener) {
            receive = listener;
            return () => {};
          },
        }}
      >
        <Probe />
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "核对委托" }));
  act(() =>
    controller.saveSettings({
      ...controller.settings,
      protection: { ...controller.settings.protection, allowOpen: false },
    }),
  );
  await user.click(screen.getByRole("button", { name: "保存委托" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("禁止开仓");
  await user.click(screen.getByRole("button", { name: "返回修改" }));
  await user.click(screen.getAllByRole("button", { name: "设置止盈止损" })[0]);
  await user.click(screen.getByRole("button", { name: "保存为待监控" }));
  const rule = controller.workspace.conditions[0];
  const funds = structuredClone(controller.preview.funds);
  const event = (action) => ({
    type: "condition",
    action,
    conditionId: rule.id,
    activationId: rule.activationId,
    accountId: "preview",
    at: new Date().toISOString(),
    price: rule.triggers[0].price,
  });
  act(() => {
    receive(event("monitor"));
    receive(event("trigger"));
  });
  expect(controller.workspace.conditions[0].status).toBe("triggering");
  act(() => {
    receive(event("create-order"));
    receive(event("create-order"));
  });
  expect(
    controller.workspace.orders.filter((item) =>
      item.id.startsWith("condition-"),
    ),
  ).toHaveLength(1);
  expect(controller.preview.funds).toEqual(funds);
  expect(
    alerts.notifications.filter((item) => item.title === "条件单已产生委托"),
  ).toHaveLength(1);
});
it("filters review metrics, opens historical chart and exports selected records and opt-in notes", async () => {
  const user = setup();
  await user.click(await screen.findByRole("tab", { name: "统计与复盘" }));
  const review = within(
    await screen.findByRole("region", { name: "统计与复盘" }),
  );
  expect(
    await review.findByRole("button", { name: /区间交易净盈亏/ }),
  ).toHaveTextContent("1,820.00");
  fireEvent.change(screen.getByLabelText("起始交易日"), {
    target: { value: "2026-11-30" },
  });
  await user.selectOptions(screen.getByLabelText("复盘品种"), "cu");
  expect(
    review.queryByRole("button", { name: /时间加权收益/ }),
  ).not.toBeInTheDocument();
  await user.click(review.getByRole("tab", { name: "成交明细" }));
  await user.click(review.getByRole("button", { name: "图表复盘" }));
  expect(
    await screen.findByRole("img", { name: "沪铜图表" }),
  ).toHaveTextContent("成交 78200");
  await user.type(screen.getByLabelText("复盘备注"), "开仓前核对持仓");
  await user.click(screen.getByRole("button", { name: "保存备注" }));
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  await user.click(screen.getByRole("button", { name: "导出复盘" }));
  const exported = within(screen.getByRole("dialog"));
  expect(exported.getByLabelText("账户标识脱敏")).toBeChecked();
  expect(exported.getByLabelText("导出内容预览")).not.toHaveTextContent(
    "开仓前核对持仓",
  );
  await user.click(exported.getByLabelText("包含复盘备注"));
  vi.mocked(downloadText).mockImplementationOnce(() => {
    throw new Error("blocked");
  });
  await user.click(exported.getByRole("button", { name: "下载 JSON" }));
  expect(screen.getByRole("alert")).toHaveTextContent("导出失败");
  await user.click(exported.getByRole("button", { name: "下载 JSON" }));
  const payload = JSON.parse(vi.mocked(downloadText).mock.lastCall[1]);
  expect(payload.account).toBe("•••• 0001");
  expect(payload.trades).toHaveLength(1);
  expect(payload.trades[0].note).toBe("开仓前核对持仓");
  expect(JSON.stringify({ ...localStorage })).not.toContain("开仓前核对持仓");
});

it("isolates account settings, marks and historical responses when switching accounts", async () => {
  let controller;
  function Probe() {
    controller = useTrading();
    return null;
  }
  render(
    <MemoryRouter initialEntries={["/trade/SHFE.cu2701"]}>
      <AppProviders
        reviewSource={{
          ...mockReviewSource,
          load: async () => ({ data: mockAccountHistory, updatedAt: null }),
        }}
      >
        <Probe />
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "交易", exact: true });
  act(() => {
    controller.saveSettings({
      ...controller.settings,
      readOnly: true,
      protection: { ...controller.settings.protection, maxVolume: 7 },
    });
    controller.saveAccount({
      ...controller.activeAccount,
      id: "real",
      mode: "live",
      name: "另一个账户",
      accountNumber: "987654321",
    });
    controller.selectAccount("real");
  });
  expect(controller.settings.readOnly).toBe(false);
  expect(controller.settings.protection.maxVolume).toBeNull();
  expect(screen.getByRole("img", { name: "沪铜图表" })).not.toHaveTextContent(
    "多仓成本",
  );
  await user.click(screen.getByRole("link", { name: "账户", exact: true }));
  await user.click(await screen.findByRole("tab", { name: "统计与复盘" }));
  expect(
    await screen.findByText("服务暂不可用，请稍后重试。"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /区间交易净盈亏/ }),
  ).not.toBeInTheDocument();
  act(() => controller.selectAccount("preview"));
  expect(controller.settings.readOnly).toBe(true);
  expect(controller.settings.protection.maxVolume).toBe(7);
});
it("reports historical chart gaps without placing the trade at an unrelated bar", async () => {
  const user = setup("/accounts", {
    reviewSource: {
      ...mockReviewSource,
      candles: async () => ({ data: [], updatedAt: null }),
    },
  });
  await user.click(await screen.findByRole("tab", { name: "统计与复盘" }));
  await screen.findByRole("region", { name: "统计与复盘" });
  await user.click(screen.getByRole("tab", { name: "成交明细" }));
  await user.click(screen.getAllByRole("button", { name: "图表复盘" })[0]);
  expect(
    await screen.findByText("该成交时间没有历史行情。"),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("dialog")).queryByRole("img"),
  ).not.toBeInTheDocument();
});
