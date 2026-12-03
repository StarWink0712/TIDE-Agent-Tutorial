import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import {
  exportBackup,
  inspectBackup,
  omitUnknownSymbols,
  parseWorkspaceConfig,
  workspaceDefaults,
} from "./workspaceConfig";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import {
  mockAlertRule,
  mockTrigger,
  mockNotifications,
  createAlertTestSource,
} from "../mocks/alerts";
import { mockMarketData } from "../mocks/marketDataSource";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: () => <div aria-label="行情图表" />,
}));
afterEach(() => vi.restoreAllMocks());
function setup(props = {}, path = "/") {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
}
const readRules = () =>
  JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.alerts.rules;
function seed(rules = [mockAlertRule]) {
  const config = workspaceDefaults([mockAlertRule.symbol]);
  config.alerts.rules = rules;
  localStorage.setItem(workspaceConfigKey, exportBackup(config));
}
async function openCenter(user, tab = "提醒规则") {
  await user.click(screen.getByRole("button", { name: /^通知中心/ }));
  await user.click(screen.getByRole("tab", { name: new RegExp(`^${tab}`) }));
  return within(screen.getByRole("dialog", { name: "通知中心" }));
}
it("creates, validates and persists rules, edits and copies them without changing the original", async () => {
  const { user, unmount } = setup();
  await user.click(
    await screen.findByRole("button", { name: "添加提醒 沪铜 cu2701" }),
  );
  expect(screen.getByLabelText("月份合约")).toHaveValue(mockAlertRule.symbol);
  await user.type(screen.getByLabelText("提醒名称"), "铜价观察");
  await user.clear(screen.getByLabelText("价格阈值"));
  await user.type(screen.getByLabelText("价格阈值"), "78501");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(
    screen.getByRole("dialog", { name: "添加行情提醒" }),
  ).toHaveTextContent("最小变动价位");
  expect(screen.getByLabelText("价格阈值")).toHaveValue("78501");
  await user.clear(screen.getByLabelText("价格阈值"));
  await user.type(screen.getByLabelText("价格阈值"), "78500");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(screen.getByRole("dialog", { name: "通知中心" })).toHaveTextContent(
    "待监控",
  );
  expect(readRules()).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "复制", exact: true }));
  expect(screen.getByLabelText("启用此提醒")).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(readRules()).toHaveLength(2);
  expect(readRules()[1].activationId).not.toBe(readRules()[0].activationId);
  const original = within(
    screen.getByText("铜价观察", { exact: true }).closest("article"),
  );
  await user.click(original.getByRole("button", { name: "编辑" }));
  await user.clear(screen.getByLabelText("提醒名称"));
  await user.type(screen.getByLabelText("提醒名称"), "新的铜价观察");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  unmount();
  const second = setup();
  const center = await openCenter(second.user);
  expect(center.getByText("新的铜价观察")).toBeInTheDocument();
  expect(center.getByText("铜价观察 副本")).toBeInTheDocument();
  expect(
    within(center.getByLabelText("提醒规则列表")).queryByText("监控中"),
  ).not.toBeInTheDocument();
});
it("requires an explicit month selection and confirmation for continuous contracts", async () => {
  const { user } = setup({}, "/market/KQ.m%40SHFE.cu");
  await user.click(await screen.findByRole("button", { name: /添加提醒/ }));
  expect(screen.getByLabelText("月份合约")).toHaveValue("");
  await user.type(screen.getByLabelText("提醒名称"), "铜主连提醒");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "请确认提醒使用的具体月份合约",
  );
  await user.selectOptions(
    screen.getByLabelText("月份合约"),
    mockAlertRule.symbol,
  );
  await user.click(screen.getByLabelText("固定到选定月份，不随主力换月"));
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(readRules()[0].symbol).toBe(mockAlertRule.symbol);
});
it("deduplicates source events, consumes once, preserves history across edits and ignores previous activations", async () => {
  seed();
  const source = createAlertTestSource();
  const { user } = setup({ alertSource: source });
  await openCenter(user);
  act(() => {
    source.emit(mockTrigger);
    source.emit(mockTrigger);
    source.emit({ ...mockTrigger, eventId: "another-delivery" });
  });
  expect(
    within(screen.getByLabelText("提醒规则列表")).getByText("已触发"),
  ).toBeInTheDocument();
  expect(readRules()[0].enabled).toBe(false);
  expect(
    screen.getByRole("button", { name: "通知中心，1 条未读" }),
  ).toBeInTheDocument();
  await user.click(screen.getByLabelText(`启用提醒 ${mockAlertRule.name}`));
  const rearmed = readRules()[0];
  expect(rearmed.activationId).not.toBe(mockTrigger.activationId);
  act(() => source.emit({ ...mockTrigger, eventId: "late-event" }));
  expect(
    screen.getByRole("button", { name: "通知中心，1 条未读" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "编辑", exact: true }));
  await user.clear(screen.getByLabelText("提醒名称"));
  await user.type(screen.getByLabelText("提醒名称"), "新名称");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  await user.click(screen.getByRole("button", { name: "删除", exact: true }));
  await user.click(screen.getByRole("button", { name: "确认删除提醒" }));
  expect(readRules()).toEqual([]);
  await user.click(screen.getByRole("tab", { name: /^消息/ }));
  expect(
    screen.getByRole("heading", { name: mockAlertRule.name }),
  ).toBeInTheDocument();
  expect(screen.getByText(/触发价/)).toHaveTextContent("78,510");
  await user.click(screen.getByRole("button", { name: "查看来源" }));
  expect(
    await screen.findByRole("heading", { name: "合约看盘" }),
  ).toBeInTheDocument();
});
it("filters notification categories and unread messages and locates the original order", async () => {
  const source = createAlertTestSource();
  const { user } = setup({
    notifications: mockNotifications,
    alertSource: source,
  });
  const center = await openCenter(user, "消息");
  act(() =>
    source.emit({ kind: "notification", notification: mockNotifications[0] }),
  );
  expect(center.getAllByRole("article")).toHaveLength(2);
  await user.click(
    center.getByRole("button", { name: "助手任务", exact: true }),
  );
  await user.click(center.getByRole("button", { name: "查看来源" }));
  expect(center.getByRole("alert")).toHaveTextContent("该对话当前不可用");
  await user.click(center.getByRole("button", { name: "标记已读" }));
  await user.click(center.getByRole("checkbox", { name: "只看未读" }));
  expect(center.getByText("没有符合条件的消息")).toBeInTheDocument();
  await user.click(
    center.getByRole("button", { name: "交易事件", exact: true }),
  );
  await user.click(center.getByRole("button", { name: "查看来源" }));
  expect(
    await screen.findByRole("dialog", { name: "委托详情" }),
  ).toHaveTextContent("P-1005");
});
it("does not close the editor or mutate rules when storage fails", async () => {
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "添加提醒 沪铜 cu2701" }),
  );
  await user.type(screen.getByLabelText("提醒名称"), "保存失败保留");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(
    screen.getByRole("dialog", { name: "添加行情提醒" }),
  ).toHaveTextContent("保存失败");
  expect(screen.getByLabelText("提醒名称")).toHaveValue("保存失败保留");
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
});
it("rejects past dates and non-finite prices while retaining form inputs", async () => {
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "添加提醒 沪铜 cu2701" }),
  );
  await user.type(screen.getByLabelText("提醒名称"), "日期校验");
  fireEvent.change(screen.getByLabelText("截止时间（北京时间）"), {
    target: { value: "2020-01-01T12:00" },
  });
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(screen.getByRole("alert")).toHaveTextContent("晚于当前时间");
  await user.clear(screen.getByLabelText("价格阈值"));
  await user.type(screen.getByLabelText("价格阈值"), "Infinity");
  await user.click(screen.getByRole("button", { name: "保存提醒" }));
  expect(screen.getByRole("alert")).toHaveTextContent("有效的价格");
});
it("migrates old backups, exports only rule configuration and skips unavailable reminder contracts", () => {
  const defaults = workspaceDefaults([]);
  const old = { ...defaults };
  delete old.alerts;
  expect(
    parseWorkspaceConfig({ schemaVersion: 1, sections: old }).alerts.rules,
  ).toEqual([]);
  const config = {
    ...defaults,
    alerts: { rules: [mockAlertRule], notifications: mockNotifications },
  };
  const text = exportBackup(config);
  expect(text).not.toContain("trade-reject");
  const preview = inspectBackup(text, []);
  expect(preview.unknownSymbols).toContain(mockAlertRule.symbol);
  expect(omitUnknownSymbols(preview.sections, []).alerts.rules).toEqual([]);
});

it("rejects imported continuous symbols and prices that violate current tick size", () => {
  const defaults = workspaceDefaults([]);
  for (const rule of [
    { ...mockAlertRule, symbol: "KQ.m@SHFE.cu" },
    { ...mockAlertRule, threshold: 78501 },
  ]) {
    const text = exportBackup({ ...defaults, alerts: { rules: [rule] } });
    expect(() =>
      inspectBackup(
        text,
        mockMarketData.contracts.map((item) => item.id),
        mockMarketData.contracts,
      ),
    ).toThrow("价格精度");
  }
});
it("marks all messages read and offers creation from an empty notification center", async () => {
  const { user, unmount } = setup({ notifications: mockNotifications });
  const center = await openCenter(user, "消息");
  await user.click(center.getByRole("button", { name: "全部已读" }));
  expect(
    screen.getByRole("button", { name: "通知中心", exact: true }),
  ).toBeInTheDocument();
  expect(center.getByRole("button", { name: "全部已读" })).toBeDisabled();
  unmount();
  const next = setup();
  await openCenter(next.user, "消息");
  await next.user.click(
    screen.getByRole("button", { name: "添加提醒", exact: true }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("dialog", { name: "添加行情提醒" }),
    ).toBeInTheDocument(),
  );
});

it("opens the matching assistant conversation without sending or executing a task", async () => {
  const notification = {
    ...mockNotifications[1],
    eventId: "existing-conversation",
    target: { kind: "assistant", conversationId: "conversation-1" },
  };
  const { user } = setup({ notifications: [notification] });
  await openCenter(user, "消息");
  await user.click(screen.getByRole("button", { name: "查看来源" }));
  expect(
    await screen.findByRole("heading", { name: "Agent 助手" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
});

it("restores consumed rules as disabled after reload and ignores replayed trigger events", async () => {
  seed();
  const source = createAlertTestSource();
  const first = setup({ alertSource: source });
  act(() => source.emit(mockTrigger));
  expect(readRules()[0].enabled).toBe(false);
  first.unmount();
  const second = setup({ alertSource: source });
  await openCenter(second.user);
  act(() => source.emit(mockTrigger));
  expect(
    screen.getByRole("button", { name: "通知中心", exact: true }),
  ).toBeInTheDocument();
  expect(
    screen.getByLabelText(`启用提醒 ${mockAlertRule.name}`),
  ).not.toBeChecked();
});
