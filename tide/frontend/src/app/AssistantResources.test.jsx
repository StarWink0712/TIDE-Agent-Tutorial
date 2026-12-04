import { expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { createControlledTaskAdapter } from "../mocks/agentTasks";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: () => <div role="img" aria-label="行情图" />,
}));
function setup(props = {}) {
  const view = render(
    <MemoryRouter initialEntries={["/assistant"]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
async function library(user) {
  await user.click(await screen.findByRole("button", { name: /^能力库/ }));
  await user.click(screen.getByRole("tab", { name: /^指令文档/ }));
}
async function createDocument(user, name = "AGENTS.md") {
  await library(user);
  await user.click(
    screen.getByRole("button", { name: "新建文档", exact: true }),
  );
  await user.type(screen.getByLabelText("文档文件名"), name);
  await user.type(
    screen.getByLabelText("文档内容"),
    "保留研究来源，不执行交易。",
  );
  await user.click(screen.getByRole("button", { name: "保存文档" }));
}

it("keeps chat controls compact and moves Skill/MCP management into conversation configuration", async () => {
  const { user } = setup({ taskPreview: true });
  expect(
    await screen.findByRole("region", { name: "对话内容" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "新建 Skill", exact: true }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("选择模型服务")).not.toBeInTheDocument();
  expect(
    document.querySelector(".assistant-chat-layout > .assistant-capabilities"),
  ).toBeNull();
  expect(
    screen.getByLabelText("任务模型").closest(".assistant-composer-footer"),
  ).not.toBeNull();
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  expect(screen.getByRole("dialog", { name: "对话配置" })).toHaveTextContent(
    "管理 MCP 服务",
  );
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  expect(screen.getByRole("region", { name: "能力库" })).toContainElement(
    screen.getByRole("button", { name: "新建 Skill", exact: true }),
  );
});

it("retains library view state and opens the Skill editor from conversation settings", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: /^能力库/ }));
  await user.type(screen.getByRole("textbox", { name: "搜索 Skill" }), "量价");
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  expect(screen.getByRole("textbox", { name: "搜索 Skill" })).toHaveValue(
    "量价",
  );
  await user.click(screen.getByRole("tab", { name: /^指令文档/ }));
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  expect(screen.getByRole("tab", { name: /^指令文档/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  await user.click(screen.getByRole("button", { name: "创建第一个 Skill" }));
  expect(
    screen.queryByRole("dialog", { name: "对话配置" }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Skill 名称")).toBeInTheDocument();
});

it("creates and imports Markdown, validates duplicates, and renders imported content as text", async () => {
  const storage = { ...localStorage };
  const { user } = setup();
  await createDocument(user);
  await user.click(
    screen.getByRole("button", { name: "新建文档", exact: true }),
  );
  await user.upload(
    screen.getByLabelText("导入 Markdown 文档"),
    new File(["<script>alert('x')</script>"], "research.md", {
      type: "text/markdown",
    }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText("文档文件名")).toHaveValue("research.md"),
  );
  await user.click(screen.getByRole("button", { name: "保存文档" }));
  const row = screen.getByRole("article", { name: "research.md" });
  expect(row).toHaveTextContent("<script>alert('x')</script>");
  expect(row.querySelector("script")).toBeNull();
  await user.click(
    within(row).getByRole("button", { name: "编辑", exact: true }),
  );
  await user.clear(screen.getByLabelText("文档文件名"));
  await user.type(screen.getByLabelText("文档文件名"), "agents.md");
  await user.click(screen.getByRole("button", { name: "保存文档" }));
  expect(screen.getByRole("alert")).toHaveTextContent("同名");
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect({ ...localStorage }).toEqual(storage);
});

it("selects references with @, retains them across pages, and removes deleted documents from drafts", async () => {
  const { user } = setup();
  await createDocument(user);
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  const input = screen.getByRole("textbox", { name: "对话草稿" });
  await user.type(input, "@agent");
  expect(screen.getByRole("option", { name: /AGENTS.md/ })).toBeInTheDocument();
  await user.keyboard("{Enter}");
  expect(input).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "移除文档 AGENTS.md" }),
  ).toBeInTheDocument();
  await user.type(input, "核对趋势");
  await user.click(nav().getByRole("link", { name: "工作台", exact: true }));
  await user.click(nav().getByRole("link", { name: "助手", exact: true }));
  expect(await screen.findByLabelText("对话草稿")).toHaveValue("核对趋势");
  expect(
    screen.getByRole("button", { name: "移除文档 AGENTS.md" }),
  ).toBeInTheDocument();
  await library(user);
  await user.click(
    within(screen.getByRole("article", { name: "AGENTS.md" })).getByRole(
      "button",
      { name: "删除" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "确认删除文档" }));
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  expect(
    screen.queryByRole("button", { name: "移除文档 AGENTS.md" }),
  ).not.toBeInTheDocument();
});

it("opens research tools from slash commands without losing the rest of the draft", async () => {
  const { user } = setup();
  const input = await screen.findByLabelText("对话草稿");
  await user.type(input, "观察铜 /spread");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  fireEvent.click(input);
  await user.keyboard("{Enter}");
  expect(
    await screen.findByRole("region", { name: "跨期价差研究" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  expect(screen.getByLabelText("对话草稿")).toHaveValue("观察铜 ");
});

it("selects a reusable Skill through slash search and removes it when disabled", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: /^能力库/ }));
  await user.click(
    screen.getByRole("button", { name: "新建 Skill", exact: true }),
  );
  await user.type(screen.getByLabelText("Skill 名称"), "量价分析");
  await user.type(screen.getByLabelText(/Skill 标识/), "price-volume");
  await user.type(screen.getByLabelText("用途说明"), "分析量价");
  await user.type(screen.getByLabelText(/Skill 指令/), "对齐样本范围");
  await user.click(screen.getByRole("button", { name: "保存 Skill" }));
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  const shortcuts = within(screen.getByRole("group", { name: "快捷能力" }));
  expect(
    shortcuts.getByRole("button", { name: "跨期价差", exact: true }),
  ).toBeInTheDocument();
  await user.click(
    shortcuts.getByRole("button", { name: "量价分析", exact: true }),
  );
  expect(
    shortcuts.getByRole("button", { name: "量价分析", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.getByRole("button", { name: "发送", exact: true }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole("button", { name: "从当前对话移除 量价分析" }),
  );
  await user.type(screen.getByLabelText("对话草稿"), "/price");
  await user.keyboard("{ArrowDown}{Enter}");
  expect(
    screen.getByRole("button", { name: "从当前对话移除 量价分析" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("对话草稿")).toHaveValue("");
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  await user.click(
    within(screen.getByRole("article", { name: "量价分析" })).getByRole(
      "checkbox",
    ),
  );
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  expect(
    within(screen.getByRole("group", { name: "快捷能力" })).queryByRole(
      "button",
      { name: "量价分析" },
    ),
  ).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("对话草稿"), "/price");
  expect(
    screen.queryByRole("option", { name: /量价分析/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "从当前对话移除 量价分析" }),
  ).not.toBeInTheDocument();
});

it("captures selected document contents on direct send and preserves that revision after editing", async () => {
  const control = createControlledTaskAdapter();
  const { user } = setup({ taskPreview: true, taskAdapter: control.adapter });
  await createDocument(user);
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.clear(screen.getByLabelText("对话草稿"));
  await user.type(screen.getByLabelText("对话草稿"), "@AGENTS");
  await user.keyboard("{Enter}");
  await user.type(screen.getByLabelText("对话草稿"), "分析月线");
  await user.click(screen.getByRole("button", { name: "发送", exact: true }));
  expect(
    screen.queryByRole("dialog", { name: "确认发起任务" }),
  ).not.toBeInTheDocument();
  expect(control.requests).toHaveLength(1);
  expect(control.requests[0].task.snapshot.documents[0].content).toBe(
    "保留研究来源，不执行交易。",
  );
  await library(user);
  await user.click(
    within(screen.getByRole("article", { name: "AGENTS.md" })).getByRole(
      "button",
      { name: "编辑" },
    ),
  );
  await user.clear(screen.getByLabelText("文档内容"));
  await user.type(screen.getByLabelText("文档内容"), "新版内容");
  await user.click(screen.getByRole("button", { name: "保存文档" }));
  expect(control.requests[0].task.snapshot.documents[0].revision).toBe(1);
  expect(control.requests[0].task.snapshot.documents[0].content).not.toBe(
    "新版内容",
  );
});
