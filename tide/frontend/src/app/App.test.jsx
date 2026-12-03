import { describe, expect, it, vi } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period, model }) => (
    <div
      role="img"
      aria-label={`${contract.name} ${period}图表`}
      data-panels={model.panels.map((panel) => panel.key).join(",")}
    />
  ),
}));

function HistoryControls() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div>
      <output aria-label="当前路径">{location.pathname}</output>
      <button onClick={() => navigate(-1)}>浏览器后退</button>
      <button onClick={() => navigate(1)}>浏览器前进</button>
    </div>
  );
}
function renderApp(path = "/", marketData) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <HistoryControls />
      <App marketData={marketData} />
    </MemoryRouter>,
  );
  return user;
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));

describe("application routes and session state", () => {
  it("shows six market cards with quote subscriptions and contract navigation", async () => {
    const observeQuotes = vi.fn(() => () => {});
    const user = renderApp("/market/SHFE.cu2701", {
      ...mockMarketData,
      observeQuotes,
    });
    const strip = within(
      await screen.findByRole("region", { name: "重点合约行情" }),
    );
    const cards = strip.getAllByRole("button");
    expect(cards).toHaveLength(6);
    expect(observeQuotes).toHaveBeenCalledWith(
      expect.any(String),
      expect.arrayContaining(
        mockMarketData.contracts.slice(0, 6).map((contract) => contract.id),
      ),
    );
    await user.click(cards[5]);
    expect(screen.getByLabelText("当前路径")).toHaveTextContent(
      `/market/${mockMarketData.contracts[5].id}`,
    );
    expect(strip.getAllByRole("button")[5]).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("restores assistant tools through history and opens research in the conversation view", async () => {
    const user = renderApp("/assistant?task=digest");
    await user.click(await screen.findByRole("button", { name: "生成摘要" }));
    await user.click(screen.getByRole("button", { name: /^能力库/ }));
    expect(screen.queryByLabelText("自选摘要结果")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "浏览器后退" }));
    expect(await screen.findByLabelText("自选摘要结果")).toHaveTextContent(
      "共同 20 根日K",
    );
    await user.click(
      screen.getAllByRole("button", { name: /^研究自选变化/ })[0],
    );
    expect(
      await screen.findByRole("region", { name: "对话内容" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("本次分析范围")).toHaveTextContent(
      "20 根样本",
    );
  });

  it("supports deep links and browser history", async () => {
    const user = renderApp("/assistant");
    expect(
      await screen.findByRole("heading", { name: "Agent 助手" }),
    ).toBeInTheDocument();
    expect(nav().queryByRole("link", { name: "自选" })).not.toBeInTheDocument();
    await user.click(nav().getByRole("link", { name: "设置" }));
    expect(
      await screen.findByRole("heading", { name: "设置" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "浏览器后退" }));
    expect(
      await screen.findByRole("heading", { name: "Agent 助手" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "浏览器前进" }));
    expect(
      await screen.findByRole("heading", { name: "设置" }),
    ).toBeInTheDocument();
  });

  it("reads the selected contract from the URL and retains favorites across routes", async () => {
    const user = renderApp("/market/SHFE.cu2701");
    expect(
      await screen.findByRole("img", { name: "沪铜 日K图表" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "添加自选", exact: true }),
    );
    const dialog = screen.getByRole("dialog", { name: "管理自选" });
    await user.type(
      within(dialog).getByRole("textbox", { name: "搜索可添加合约" }),
      "棕榈油",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "添加 棕榈油 p2701" }),
    );
    await user.click(within(dialog).getByRole("button", { name: "完成" }));
    await user.click(nav().getByRole("link", { name: "工作台" }));
    expect(
      await screen.findByRole("button", { name: "取消关注 棕榈油 p2701" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "查看 沪金 au2702" }));
    expect(
      await screen.findByRole("img", { name: "沪金 日K图表" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("当前路径")).toHaveTextContent(
      "/market/SHFE.au2702",
    );
    await user.click(screen.getByRole("button", { name: "浏览器后退" }));
    expect(
      await screen.findByRole("heading", { name: "市场总览" }),
    ).toBeInTheDocument();
  });

  it("retains the details tab across contract changes and exits focus from the home link", async () => {
    const user = renderApp("/market/SHFE.cu2701");
    await user.click(
      await screen.findByRole("button", { name: "合约资料", exact: true }),
    );
    await user.click(
      within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
        "button",
        { name: /沪金\s*au2702/ },
      ),
    );
    expect(
      await screen.findByRole("img", { name: "沪金 日K图表" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "合约资料", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(
      screen.getByRole("button", { name: "专注看盘", exact: true }),
    );
    await user.click(nav().getByRole("link", { name: "工作台", exact: true }));
    await screen.findByRole("heading", { name: "市场总览" });
    await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
    expect(
      await screen.findByRole("button", { name: "专注看盘", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("retains saved model configuration and default selection across routes", async () => {
    const user = renderApp("/settings");
    await user.type(
      await screen.findByLabelText("API Key", { exact: true }),
      "test-placeholder-not-a-real-key",
    );
    await user.click(
      screen.getByRole("button", { name: "保存配置", exact: true }),
    );
    await user.click(
      screen.getByRole("button", { name: "设为默认", exact: true }),
    );
    await user.click(nav().getByRole("link", { name: "工作台", exact: true }));
    await screen.findByRole("heading", { name: "市场总览" });
    await user.click(nav().getByRole("link", { name: "设置", exact: true }));
    expect(
      await screen.findByLabelText("API Key", { exact: true }),
    ).toHaveValue("test-placeholder-not-a-real-key");
    expect(
      screen.getByRole("button", { name: "已设为默认", exact: true }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "测试连接", exact: true }),
    ).toBeDisabled();
  });

  it("keeps drafts and shared skill references while navigating", async () => {
    const user = renderApp("/assistant");
    await user.type(
      await screen.findByRole("textbox", { name: "对话草稿" }),
      "第一份草稿",
    );
    await user.click(screen.getByRole("button", { name: /^能力库/ }));
    await user.click(
      screen.getByRole("button", { name: "新建 Skill", exact: true }),
    );
    await user.click(screen.getByRole("button", { name: "保存 Skill" }));
    expect(screen.getAllByRole("alert")).toHaveLength(4);
    await user.type(
      screen.getByRole("textbox", { name: "Skill 名称" }),
      "复用测试",
    );
    await user.type(
      screen.getByRole("textbox", { name: /Skill 标识/ }),
      "reusable-test",
    );
    await user.type(
      screen.getByRole("textbox", { name: "用途说明" }),
      "验证跨对话引用",
    );
    await user.type(
      screen.getByRole("textbox", { name: /Skill 指令/ }),
      "按输入说明处理。",
    );
    await user.click(screen.getByRole("button", { name: "保存 Skill" }));
    await user.click(screen.getByRole("button", { name: "用于当前对话" }));
    await user.click(
      screen.getByRole("button", { name: "新对话", exact: true }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "对话草稿" }),
      "第二份草稿",
    );
    await user.click(screen.getByRole("button", { name: "对话配置" }));
    await user.click(
      screen.getByRole("button", { name: "选择 Skill 复用测试" }),
    );
    await user.click(screen.getByRole("button", { name: "关闭对话框" }));
    await user.click(nav().getByRole("link", { name: "工作台" }));
    await screen.findByRole("heading", { name: "市场总览" });
    await user.click(nav().getByRole("link", { name: "助手" }));
    expect(
      await screen.findByRole("textbox", { name: "对话草稿" }),
    ).toHaveValue("第二份草稿");
    await user.click(
      screen.getByRole("button", { name: /^第一份草稿\s*未发送草稿/ }),
    );
    expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue(
      "第一份草稿",
    );
    expect(
      screen.getByRole("button", { name: "从当前对话移除 复用测试" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "发送", exact: true }),
    ).toBeDisabled();
  });

  it("validates indicator settings, preserves focus on Escape and retains settings", async () => {
    const user = renderApp("/market/SHFE.cu2701");
    await user.click(await screen.findByRole("button", { name: "专注看盘" }));
    await user.click(screen.getByLabelText("图表指标"));
    await user.click(
      screen.getByRole("button", { name: "指标参数", exact: true }),
    );
    await user.clear(screen.getByRole("spinbutton", { name: "MACD 快线" }));
    await user.type(
      screen.getByRole("spinbutton", { name: "MACD 快线" }),
      "40",
    );
    await user.click(screen.getByRole("button", { name: "应用参数" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "快线周期必须小于慢线周期",
    );
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("button", { name: "退出专注看盘" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "关闭指标参数" }));
    await user.click(screen.getByLabelText("图表指标"));
    await user.click(screen.getByRole("button", { name: "RSI", exact: true }));
    await user.click(nav().getByRole("link", { name: "助手" }));
    await screen.findByRole("heading", { name: "Agent 助手" });
    await user.click(nav().getByRole("link", { name: "看盘" }));
    await user.click(await screen.findByLabelText("图表指标"));
    expect(
      await screen.findByRole("button", { name: "RSI", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("accepts an injected market snapshot instead of importing fixtures in the page", async () => {
    const data = {
      ...mockMarketData,
      contracts: mockMarketData.contracts.map((contract) => ({
        ...contract,
        name: `注入${contract.name}`,
      })),
    };
    renderApp("/", data);
    expect(
      await screen.findByRole("button", { name: "查看 注入沪铜 cu2701" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "查看 沪铜 cu2701" }),
    ).not.toBeInTheDocument();
  });

  it.each(["/market/missing", "/missing"])(
    "shows an explicit empty route at %s",
    async (path) => {
      renderApp(path);
      await waitFor(() =>
        expect(
          screen.getByRole("heading", {
            name: path.startsWith("/market") ? "未找到合约" : "页面未找到",
          }),
        ).toBeInTheDocument(),
      );
    },
  );
});
