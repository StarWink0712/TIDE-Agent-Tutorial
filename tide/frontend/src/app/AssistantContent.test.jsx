import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";
import { createConversation } from "../features/assistant/model/workspace";

const chartInstance = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock("echarts/core", () => ({ use: vi.fn(), init: () => chartInstance }));
beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  ),
);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup(data = mockMarketData, props = {}) {
  render(
    <MemoryRouter initialEntries={["/assistant"]}>
      <App marketData={data} {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
async function createBoard(user, title = "金属看板") {
  await user.click(
    await screen.findByRole("button", { name: "选择能力", exact: true }),
  );
  expect(
    screen.queryByRole("button", { name: "快捷研究工具", exact: true }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: /自选看板/ }));
  const dialog = within(screen.getByRole("dialog", { name: "新建看板" }));
  await user.clear(dialog.getByLabelText("看板名称"));
  await user.type(dialog.getByLabelText("看板名称"), title);
  await user.type(dialog.getByLabelText("搜索看板合约"), "沪铜");
  await user.click(dialog.getAllByRole("checkbox")[0]);
  await user.click(dialog.getByRole("button", { name: "创建看板" }));
}
it("opens a live board, releases its subscriptions when hidden, and reopens a closed tab", async () => {
  const release = vi.fn();
  const observeQuotes = vi.fn(() => release);
  const user = setup({ ...mockMarketData, observeQuotes });
  await createBoard(user);
  expect(
    screen.getByRole("complementary", { name: "内容工作区" }),
  ).toHaveTextContent("买一");
  expect(screen.getByRole("tabpanel")).toHaveTextContent("cu2701");
  expect(screen.getByRole("tab", { name: "金属看板" })).toHaveAttribute(
    "title",
    "金属看板",
  );
  expect(
    screen.queryByRole("heading", { name: "金属看板" }),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByRole("img", { name: /沪铜.*1分钟K线与成交量/ }),
  ).toBeInTheDocument();
  expect(chartInstance.setOption.mock.lastCall[0].series[0].type).toBe(
    "candlestick",
  );
  await user.click(screen.getByRole("button", { name: "走势", exact: true }));
  expect(
    screen.getByRole("img", { name: /沪铜.*收盘价走势与成交量/ }),
  ).toBeInTheDocument();
  expect(chartInstance.setOption.mock.lastCall[0].series[0].type).toBe("line");
  expect(chartInstance.setOption.mock.lastCall[0].dataZoom).toBeUndefined();
  expect(observeQuotes).toHaveBeenCalledWith(
    expect.stringContaining("content:"),
    ["SHFE.cu2701"],
  );
  expect(screen.getByTitle("关联内容 v1")).toHaveTextContent("金属看板");
  const separator = screen.getByRole("separator");
  separator.focus();
  await user.keyboard("{ArrowLeft}");
  expect(separator).toHaveAttribute("aria-valuenow", "58");
  await user.click(screen.getByRole("button", { name: "展开内容" }));
  expect(
    screen.queryByRole("textbox", { name: "对话草稿" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "返回分栏" }));
  await user.click(screen.getByRole("button", { name: "关闭内容 金属看板" }));
  expect(release).toHaveBeenCalled();
  expect(chartInstance.dispose).toHaveBeenCalled();
  expect(
    screen.queryByRole("complementary", { name: "内容工作区" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  await user.click(screen.getByRole("button", { name: /金属看板.*v1/ }));
  expect(screen.getByRole("tab", { name: "金属看板" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});
it("edits versions without replacing other tabs and restores prior content", async () => {
  const user = setup();
  await createBoard(user);
  await createBoard(user, "第二看板");
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  await user.click(screen.getByRole("tab", { name: "金属看板" }));
  await user.click(screen.getByRole("button", { name: "编辑", exact: true }));
  await user.clear(screen.getByLabelText("看板名称"));
  await user.type(screen.getByLabelText("看板名称"), "修改后看板");
  await user.click(screen.getByRole("button", { name: "保存修改" }));
  expect(screen.getByTitle("关联内容 v2")).toHaveTextContent("修改后看板");
  await user.selectOptions(screen.getByLabelText("内容版本"), "1");
  expect(screen.getByTitle("关联内容 v1")).toHaveTextContent("金属看板");
  expect(screen.getByRole("heading", { name: "金属看板" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "恢复此版本" }));
  expect(screen.getByTitle("关联内容 v3")).toHaveTextContent("金属看板");
  expect(
    screen.queryByRole("heading", { name: "金属看板" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "收起内容" }));
  await user.click(screen.getByRole("button", { name: "新对话", exact: true }));
  expect(
    screen.queryByRole("complementary", { name: "内容工作区" }),
  ).not.toBeInTheDocument();
});
it("keeps the selected contract summary and chart aligned when switching board rows", async () => {
  const user = setup();
  await createBoard(user);
  await user.click(screen.getByRole("button", { name: "编辑", exact: true }));
  const editor = within(screen.getByRole("dialog", { name: "编辑看板" }));
  await user.selectOptions(editor.getByLabelText("合约跟踪方式"), "fixed");
  await user.type(editor.getByLabelText("搜索看板合约"), "铁矿石");
  await user.click(editor.getByRole("checkbox", { name: /铁矿石.*i2701/ }));
  await user.click(editor.getByRole("button", { name: "保存修改" }));
  const board = within(screen.getByRole("tabpanel"));
  await user.click(board.getByRole("button", { name: /铁矿石.*i2701/ }));
  const summary = within(board.getByRole("region", { name: "看板价格走势" }));
  const iron = mockMarketData.contracts.find((item) => item.id === "DCE.i2701");
  expect(summary.getByRole("heading", { name: /铁矿石.*i2701/ })).toBeVisible();
  expect(
    summary.getByText(
      `持仓量 ${iron.positionValue.toLocaleString("zh-CN")} 手`,
    ),
  ).toBeVisible();
  expect(summary.getByText(iron.unit)).toBeVisible();
  expect(
    await summary.findByRole("img", { name: /铁矿石.*K线与成交量/ }),
  ).toBeVisible();
  expect(summary.getByRole("link", { name: "打开看盘" })).toHaveAttribute(
    "href",
    `/market/${encodeURIComponent(iron.id)}`,
  );
});
it("opens the same board editor from the slash command", async () => {
  const user = setup();
  await user.type(
    await screen.findByRole("textbox", { name: "对话草稿" }),
    "/自选看板",
  );
  await user.click(
    within(screen.getByRole("listbox")).getByRole("option", {
      name: /自选看板/,
    }),
  );
  expect(screen.getByRole("dialog", { name: "新建看板" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("previews saved documents and code without a toolbar or executing embedded content", async () => {
  const conversation = {
    ...createConversation("saved-content"),
    contentView: {
      openIds: ["note", "script"],
      activeId: "note",
      mode: "split",
    },
  };
  const bodies = [
    {
      kind: "document",
      format: "markdown",
      text: "# 研究结论\n\n价格待观察\n\n<script>window.unwanted = true</script>\n\n![外链图片](https://example.com/image.png)",
    },
    { kind: "code", language: "python", text: 'print("research")' },
  ];
  const taskAdapter = {
    info: {
      id: "tide-agent",
      label: "Agent",
      isSample: false,
      readOnlyAnalysis: true,
    },
    restore: async () => ({
      conversations: [conversation],
      tasks: [],
      contents: bodies.map((body, index) => ({
        id: index ? "script" : "note",
        conversationId: conversation.id,
        versions: [
          {
            revision: 1,
            title: index ? "analysis.py" : "研究笔记",
            body,
            updatedAt: conversation.createdAt,
          },
        ],
      })),
    }),
  };
  const user = setup(mockMarketData, { taskAdapter });
  expect(
    await screen.findByRole("heading", { name: "研究结论" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("tabpanel").querySelector("script, img")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "打开文件" }),
  ).not.toBeInTheDocument();
  expect(document.querySelector(".assistant-content-toolbar")).toBeNull();
  expect(
    screen.getByRole("button", { name: "切换对话列表" }).closest("header"),
  ).not.toBeNull();
  await user.click(screen.getByRole("tab", { name: "analysis.py" }));
  expect(
    await screen.findByRole("tab", { name: "analysis.py" }),
  ).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel")).toHaveTextContent('print("research")');
  expect(screen.getAllByRole("tab")).toHaveLength(2);
});
