import { expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period }) => (
    <div role="img" aria-label={`${contract.name} ${period}图表`} />
  ),
}));
function setup(path = "/trade/SHFE.cu2701", props = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
const records = () => within(screen.getByRole("region", { name: "交易记录" }));

it("starts the local app with no preview account and returns to empty after removing its last account", async () => {
  const user = setup("/accounts", { tradingPreview: null });
  await screen.findByRole("heading", { name: "尚未添加交易账户" });
  expect(screen.queryByText("默认账户")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("账户资金摘要")).not.toBeInTheDocument();
  await user.click(screen.getAllByRole("button", { name: "添加账户" })[0]);
  await user.type(screen.getByLabelText("账户名称"), "研究账户");
  await user.type(screen.getByLabelText("期货公司 / 模拟服务"), "期货公司");
  await user.type(screen.getByLabelText("资金账号"), "12345678");
  await user.click(screen.getByRole("button", { name: "保存账户配置" }));
  expect(screen.getByLabelText("账户资金摘要")).toHaveTextContent("—");
  await user.click(screen.getByRole("button", { name: "移除", exact: true }));
  await user.click(screen.getByRole("button", { name: "确认移除" }));
  await screen.findByRole("heading", { name: "尚未添加交易账户" });
  await user.click(nav().getByRole("link", { name: "交易", exact: true }));
  expect(
    await screen.findByRole("link", { name: "管理账户" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "核对委托" }),
  ).not.toBeInTheDocument();
});

it("opens the trading desk without platform login and validates and confirms preview orders", async () => {
  const user = setup();
  await screen.findByRole("heading", { name: "交易", exact: true });
  await screen.findByRole("img", { name: "沪铜 日K图表" });
  expect(
    screen.queryByRole("button", { name: "注册" }),
  ).not.toBeInTheDocument();
  const funds = screen.getByLabelText("账户资金摘要").textContent;
  await user.clear(screen.getByRole("spinbutton", { name: "委托价格" }));
  await user.type(
    screen.getByRole("spinbutton", { name: "委托价格" }),
    "78461",
  );
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  expect(screen.getByRole("alert")).toHaveTextContent("最小变动价位");
  await user.clear(screen.getByRole("spinbutton", { name: "委托价格" }));
  await user.type(
    screen.getByRole("spinbutton", { name: "委托价格" }),
    "78460",
  );
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  const confirmation = within(screen.getByRole("dialog", { name: "核对委托" }));
  expect(confirmation.getByText(/默认账户/)).toHaveTextContent("0001");
  await user.click(confirmation.getByRole("button", { name: "保存委托" }));
  expect(screen.getByLabelText("账户资金摘要").textContent).toBe(funds);
  await user.click(records().getByRole("tab", { name: /未完成委托/ }));
  expect(
    records().getByRole("tabpanel", { name: "未完成委托" }),
  ).toHaveTextContent("待发送");
  const row = records().getByText("待发送").closest("tr");
  await user.click(
    within(row).getByRole("button", { name: "撤单", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认撤销" }));
  expect(records().queryByText("待发送")).not.toBeInTheDocument();
  await user.click(records().getByRole("tab", { name: "全部委托" }));
  expect(records().getByText("已撤销")).toBeInTheDocument();
  expect(records().getByText("已拒绝")).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: "只读模式" }));
  expect(screen.getByRole("button", { name: "只读模式" })).toBeDisabled();
  expect(
    records()
      .getAllByRole("button", { name: "撤单", exact: true })
      .every((button) => button.disabled),
  ).toBe(true);
});

it("prefills close direction and yesterday quantity from account positions", async () => {
  const user = setup("/accounts");
  await screen.findByRole("heading", { name: "交易账户", exact: true });
  const copperRow = records().getByText("沪铜", { exact: true }).closest("tr");
  await user.click(within(copperRow).getByRole("button", { name: "平仓" }));
  await screen.findByRole("heading", { name: "交易", exact: true });
  expect(
    screen.getByRole("button", { name: "卖出", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "开平" })).toHaveValue(
    "CLOSEYESTERDAY",
  );
  expect(screen.getByRole("spinbutton", { name: "委托手数" })).toHaveValue(3);
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  await user.click(screen.getByRole("button", { name: "保存委托" }));
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  expect(screen.getByRole("alert")).toHaveTextContent("可平持仓不足");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "交易合约" }),
    "DCE.m2701",
  );
  expect(screen.getByRole("combobox", { name: "开平" })).toHaveValue("OPEN");
  expect(
    screen.queryByRole("option", { name: "平昨" }),
  ).not.toBeInTheDocument();
});

it("keeps actual accounts disconnected and isolated from preview funds, orders and passwords", async () => {
  const storageBefore = { ...localStorage };
  const user = setup("/accounts");
  await user.click(await screen.findByRole("button", { name: "添加账户" }));
  await user.click(screen.getByRole("button", { name: "保存账户配置" }));
  expect(screen.getByRole("alert")).toHaveTextContent("账户名称");
  await user.type(screen.getByLabelText("账户名称"), "我的实盘");
  await user.selectOptions(screen.getByLabelText("账户类型"), "live");
  await user.type(screen.getByLabelText("期货公司 / 模拟服务"), "期货公司示例");
  await user.type(screen.getByLabelText("资金账号"), "123456789");
  await user.type(screen.getByLabelText("交易密码"), "not-a-real-password");
  expect(
    screen.getByRole("button", { name: "连接账户", exact: true }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "保存账户配置" }));
  expect(
    screen.getByRole("region", { name: "交易账户详情" }),
  ).toHaveTextContent("•••• 6789");
  expect(screen.getByLabelText("账户资金摘要")).not.toHaveTextContent(
    "506,820",
  );
  expect(screen.getByLabelText("账户资金摘要")).toHaveTextContent("—");
  expect(records().getByText("交易账户未连接")).toBeInTheDocument();
  const actualAccountId = screen.getByRole("combobox", {
    name: "切换交易账户",
  }).value;
  await user.selectOptions(
    screen.getByRole("combobox", { name: "切换交易账户" }),
    "preview",
  );
  expect(screen.getByLabelText("账户资金摘要")).toHaveTextContent("506,820.00");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "切换交易账户" }),
    actualAccountId,
  );
  expect(screen.getByLabelText("账户资金摘要")).not.toHaveTextContent(
    "506,820.00",
  );
  await user.click(screen.getByRole("button", { name: "编辑配置" }));
  expect(screen.getByLabelText("交易密码")).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "关闭账户配置" }));
  await user.click(screen.getByRole("button", { name: "进入交易" }));
  await screen.findByRole("heading", { name: "交易", exact: true });
  expect(
    screen.getByRole("button", { name: "账户未连接", exact: true }),
  ).toBeDisabled();
  await user.click(nav().getByRole("link", { name: "账户", exact: true }));
  await user.click(
    await screen.findByRole("button", { name: "移除", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认移除" }));
  expect(screen.getByLabelText("账户资金摘要")).toHaveTextContent("506,820.00");
  expect({ ...localStorage }).toEqual(storageBefore);
});

it("uses compact account switching and removes preview commentary from account and trading screens", async () => {
  const user = setup("/accounts");
  expect(
    await screen.findByRole("combobox", { name: "切换交易账户" }),
  ).toHaveValue("preview");
  const accounts = within(screen.getByRole("main"));
  expect(
    accounts.getByRole("group", { name: "交易账户列表" }),
  ).toContainElement(accounts.getByRole("combobox", { name: "切换交易账户" }));
  const toolbar = accounts.getByRole("group", {
    name: "交易账户列表",
  }).parentElement;
  expect(toolbar).toContainElement(
    accounts.getByRole("tablist", { name: "账户视图" }),
  );
  expect(accounts.queryByRole("complementary")).not.toBeInTheDocument();
  expect(screen.getByRole("main")).not.toHaveTextContent(
    /界面预览|本地预览|本地样例|可用资金不等于|账户配置保留/,
  );
  expect(
    accounts.queryByText(/TIDE · LOCAL WORKSPACE/),
  ).not.toBeInTheDocument();
  await user.click(accounts.getByRole("button", { name: "进入交易" }));
  await screen.findByRole("heading", { name: "交易", exact: true });
  expect(screen.getByRole("main")).not.toHaveTextContent(
    /界面预览|本地预览|当前账户的操作与记录独立管理|EXECUTION DESK/,
  );
  await user.click(screen.getByRole("button", { name: "核对委托" }));
  expect(screen.getByRole("dialog")).not.toHaveTextContent(
    /本地|预览|不报单|不撮合/,
  );
  expect(screen.getByRole("button", { name: "保存委托" })).toBeEnabled();
});

it("configures data authentication separately and clears the password after saving", async () => {
  const user = setup("/settings?section=data");
  await user.click(await screen.findByRole("button", { name: "保存数据账户" }));
  expect(screen.getByRole("alert")).toHaveTextContent("请输入快期账户");
  expect(
    screen.getByRole("region", { name: "行情数据服务" }),
  ).not.toHaveTextContent("不是 TIDE 用户登录");
  await user.type(screen.getByLabelText("快期账户"), "preview-user");
  await user.type(screen.getByLabelText("快期密码"), "not-a-real-password");
  await user.click(screen.getByRole("button", { name: "保存数据账户" }));
  expect(screen.getByLabelText("快期密码")).toHaveValue("");
  expect(screen.getByRole("button", { name: "登录数据服务" })).toBeDisabled();
  await user.click(nav().getByRole("link", { name: "账户", exact: true }));
  await user.click(
    await screen.findByRole("button", { name: "数据服务", exact: true }),
  );
  expect(await screen.findByLabelText("快期账户")).toHaveValue("preview-user");
});

it("shows settlement samples, empty date results and linked research without leaving trading", async () => {
  const user = setup();
  await screen.findByRole("heading", { name: "交易", exact: true });
  await user.click(records().getByRole("tab", { name: "历史结算" }));
  await user.click(records().getAllByRole("button", { name: "查看原文" })[0]);
  expect(screen.getByRole("dialog")).toHaveTextContent("客户权益：500,000.00");
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  await user.type(screen.getByLabelText("结算交易日"), "2026-01-01");
  expect(records().getByText("暂无符合条件的记录")).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "研究助手", exact: true }),
  );
  const research = within(screen.getByLabelText("交易研究助手"));
  await user.click(
    research.getByRole("button", { name: "AI 分析", exact: true }),
  );
  await user.click(research.getByRole("button", { name: "生成统计分析" }));
  expect(
    screen.getByRole("heading", { name: "交易", exact: true }),
  ).toBeInTheDocument();
  expect(
    research.getByRole("region", { name: "统计分析结果" }),
  ).toBeInTheDocument();
  await user.click(research.getByRole("button", { name: "收起研究助手" }));
  expect(screen.queryByLabelText("交易研究助手")).not.toBeInTheDocument();
});
