import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import App from "./App.jsx";

function HistoryControls() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>浏览器后退</button>;
}
function renderApp(path = "/assistant?view=skills") {
  const user = userEvent.setup();
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <HistoryControls />
      <App />
    </MemoryRouter>,
  );
  return { user, ...result };
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
const card = (name) => within(screen.getByRole("article", { name }));

it("registers local Skill sources, retains the manifest and blocks pending conversation selection", async () => {
  const { user } = renderApp();
  await user.click(
    await screen.findByRole("button", { name: "导入 Skill", exact: true }),
  );
  await user.type(screen.getByLabelText("导入 Skill 名称"), "文件导入");
  await user.type(screen.getByLabelText("导入 Skill 标识"), "local-import");
  await user.click(screen.getByRole("button", { name: "添加到 Skill 库" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "请选择 Skill 文件或文件夹",
  );
  const file = new File(["# Skill instructions"], "SKILL.md", {
    type: "text/markdown",
  });
  await user.upload(screen.getByLabelText("选择 Skill 文件"), file);
  expect(screen.getByLabelText("待导入文件清单")).toHaveTextContent("SKILL.md");
  await user.click(screen.getByRole("button", { name: "添加到 Skill 库" }));
  expect(card("文件导入").getByText("待导入")).toBeInTheDocument();
  expect(card("文件导入").getByRole("checkbox")).toBeDisabled();
  expect(
    card("文件导入").getByRole("button", { name: "等待导入" }),
  ).toBeDisabled();
  await user.click(card("文件导入").getByRole("button", { name: "查看来源" }));
  expect(screen.getByLabelText("待导入文件清单")).toHaveTextContent("SKILL.md");
  await user.click(screen.getByRole("button", { name: "关闭 Skill 导入" }));
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  expect(
    screen.getByRole("button", { name: "选择 Skill 文件导入" }),
  ).toBeDisabled();
});

it("registers and edits a repository source without marking it imported", async () => {
  const { user } = renderApp();
  await user.click(
    await screen.findByRole("button", { name: "导入 Skill", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "Git 仓库" }));
  await user.type(
    screen.getByLabelText("Skill 仓库地址"),
    "https://example.com/skills",
  );
  await user.type(screen.getByLabelText("Skill 仓库版本"), "main");
  await user.type(screen.getByLabelText("Skill 仓库子目录"), "research");
  await user.type(screen.getByLabelText("导入 Skill 名称"), "仓库导入");
  await user.type(screen.getByLabelText("导入 Skill 标识"), "repo-import");
  await user.click(screen.getByRole("button", { name: "添加到 Skill 库" }));
  expect(
    card("仓库导入").getByText(/https:\/\/example.com\/skills/),
  ).toHaveTextContent("main · research");
  await user.click(card("仓库导入").getByRole("button", { name: "查看来源" }));
  await user.clear(screen.getByLabelText("Skill 仓库版本"));
  await user.type(screen.getByLabelText("Skill 仓库版本"), "v2");
  await user.click(screen.getByRole("button", { name: "保存来源" }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(
    card("仓库导入").getByText(/https:\/\/example.com\/skills/),
  ).toHaveTextContent("v2 · research");
  expect(card("仓库导入").getByText("待导入")).toBeInTheDocument();
  await user.click(card("仓库导入").getByRole("button", { name: "删除" }));
  await user.click(screen.getByRole("button", { name: "确认删除 Skill" }));
  expect(
    screen.queryByRole("article", { name: "仓库导入" }),
  ).not.toBeInTheDocument();
});

it("enables, edits and deletes created Skills while keeping conversation references consistent", async () => {
  const { user } = renderApp();
  await user.click(
    await screen.findByRole("button", { name: "新建 Skill", exact: true }),
  );
  await user.type(screen.getByLabelText("Skill 名称"), "自建分析");
  await user.type(screen.getByLabelText(/Skill 标识/), "my-analysis");
  await user.type(screen.getByLabelText("用途说明"), "整理分析步骤");
  await user.type(screen.getByLabelText(/Skill 指令/), "按照输入整理资料。");
  await user.click(screen.getByRole("button", { name: "保存 Skill" }));
  await user.click(
    card("自建分析").getByRole("button", { name: "用于当前对话" }),
  );
  expect(
    screen.getByRole("button", { name: "从当前对话移除 自建分析" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  await user.click(card("自建分析").getByRole("checkbox"));
  expect(card("自建分析").getByText("已停用")).toBeInTheDocument();
  expect(
    card("自建分析").getByRole("button", { name: "用于当前对话" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  expect(
    screen.getByRole("button", { name: "选择 Skill 自建分析" }),
  ).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "从当前对话移除 自建分析" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  await user.click(card("自建分析").getByRole("checkbox"));
  await user.click(card("自建分析").getByRole("button", { name: "编辑" }));
  await user.clear(screen.getByLabelText("Skill 名称"));
  await user.type(screen.getByLabelText("Skill 名称"), "已更新分析");
  await user.click(screen.getByRole("button", { name: "保存 Skill" }));
  await user.click(
    card("已更新分析").getByRole("button", { name: "用于当前对话" }),
  );
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  await user.click(card("已更新分析").getByRole("button", { name: "删除" }));
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect(
    screen.getByRole("article", { name: "已更新分析" }),
  ).toBeInTheDocument();
  await user.click(card("已更新分析").getByRole("button", { name: "删除" }));
  await user.click(screen.getByRole("button", { name: "确认删除 Skill" }));
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  expect(
    screen.queryByRole("button", { name: "从当前对话移除 已更新分析" }),
  ).not.toBeInTheDocument();
});

it("manages MCP configuration across settings and assistant without persisting credentials", async () => {
  const storageBefore = { ...localStorage };
  const { user, unmount } = renderApp("/settings?section=mcp");
  expect(await screen.findByRole("tab", { name: "MCP 服务" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(
    screen.getByRole("button", { name: "添加 MCP 服务", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "保存服务" }));
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  await user.type(screen.getByLabelText("MCP 服务名称"), "资料检索");
  await user.type(
    screen.getByLabelText("MCP 服务地址"),
    "https://example.com/mcp",
  );
  await user.selectOptions(screen.getByLabelText("MCP 认证方式"), "bearer");
  await user.click(screen.getByRole("button", { name: "保存服务" }));
  expect(screen.getByRole("alert")).toHaveTextContent("请输入 Bearer Token");
  await user.type(
    screen.getByLabelText("MCP Bearer Token"),
    "session-only-test-token",
  );
  expect(screen.getByLabelText("MCP Bearer Token")).toHaveAttribute(
    "type",
    "password",
  );
  await user.click(screen.getByRole("button", { name: "保存服务" }));
  const details = screen.getByLabelText("MCP 服务详情");
  expect(details).toHaveTextContent("未连接");
  expect(details).toHaveTextContent("0 个工具");
  expect(details).not.toHaveTextContent("session-only-test-token");
  expect(screen.getByRole("button", { name: "测试连接" })).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: "启用 MCP 资料检索" }));
  expect(details).toHaveTextContent("已停用");
  await user.click(screen.getByRole("button", { name: "编辑", exact: true }));
  expect(screen.getByLabelText("MCP Bearer Token")).toHaveValue(
    "session-only-test-token",
  );
  await user.selectOptions(screen.getByLabelText("MCP 认证方式"), "none");
  await user.click(screen.getByRole("button", { name: "保存服务" }));
  expect(details).toHaveTextContent("无需认证");
  await user.click(nav().getByRole("link", { name: "助手" }));
  await user.click(await screen.findByRole("button", { name: "对话配置" }));
  expect(
    await screen.findByText("已配置 1 个服务，尚无可用工具。"),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "管理 MCP 服务" }));
  expect(await screen.findByRole("tab", { name: "MCP 服务" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(screen.getByRole("tab", { name: "显示偏好" }));
  await user.click(screen.getByRole("button", { name: "浏览器后退" }));
  expect(screen.getByRole("tab", { name: "MCP 服务" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(screen.getByRole("button", { name: "删除", exact: true }));
  await user.click(screen.getByRole("button", { name: "确认删除服务" }));
  expect(screen.getByText("还没有 MCP 服务")).toBeInTheDocument();
  expect({ ...localStorage }).toEqual(storageBefore);
  unmount();
  renderApp("/settings?section=mcp");
  expect(await screen.findByText("还没有 MCP 服务")).toBeInTheDocument();
});
