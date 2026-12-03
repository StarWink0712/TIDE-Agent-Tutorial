import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "./App.jsx";
import {
  sampleSkillImport,
  sampleSkillPackage,
  sampleMcpLoader,
  sampleMcpCalls,
} from "../mocks/skillMcp";
import { deferred } from "../mocks/connectionScenarios";

function setup(props = {}, path = "/assistant?view=skills") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
const card = (name) => within(screen.getByRole("article", { name }));
async function registerSkill(user, name = "资料研究", identifier = "research") {
  await user.click(
    await screen.findByRole("button", { name: "导入 Skill", exact: true }),
  );
  await user.type(screen.getByLabelText("导入 Skill 名称"), name);
  await user.type(screen.getByLabelText("导入 Skill 标识"), identifier);
  await user.upload(
    screen.getByLabelText("选择 Skill 文件"),
    new File(["# Skill"], "SKILL.md", { type: "text/markdown" }),
  );
  await user.click(screen.getByRole("button", { name: "添加到 Skill 库" }));
}
async function registerService(user, name = "资料服务") {
  await user.click(
    await screen.findByRole("button", { name: "添加 MCP 服务", exact: true }),
  );
  await user.type(screen.getByLabelText("MCP 服务名称"), name);
  await user.type(
    screen.getByLabelText("MCP 服务地址"),
    "https://example.com/mcp",
  );
  await user.click(screen.getByRole("button", { name: "保存服务" }));
}

it("shows an honest pending Skill drawer without a loader or external script execution", async () => {
  const user = setup();
  await registerSkill(user);
  await user.click(card("资料研究").getByRole("button", { name: "详情" }));
  const dialog = screen.getByRole("dialog", { name: "资料研究" });
  expect(dialog).toHaveTextContent("已登记来源");
  expect(dialog).toHaveTextContent("SKILL.md");
  expect(
    within(dialog).getByRole("button", { name: "校验导入内容" }),
  ).toBeDisabled();
  await user.click(within(dialog).getByRole("button", { name: "导出 Skill" }));
  expect(
    within(dialog).getByRole("checkbox", { name: "包含指令正文" }),
  ).not.toBeChecked();
});

it("requires explicit import confirmation and keeps missing dependencies unavailable", async () => {
  const adapter = vi.fn().mockResolvedValue({
    ...sampleSkillPackage,
    dependencies: [
      {
        id: "data",
        name: "资料依赖",
        status: "missing",
        detail: "请配置数据服务",
      },
    ],
  });
  const user = setup({ skillImportAdapter: adapter });
  await registerSkill(user);
  await user.click(card("资料研究").getByRole("button", { name: "详情" }));
  await user.click(screen.getByRole("button", { name: "校验导入内容" }));
  expect(await screen.findByText("解析结果样例")).toBeInTheDocument();
  expect(screen.getByRole("dialog")).toHaveTextContent("缺少依赖");
  expect(screen.getByRole("dialog").querySelector("script")).toBeNull();
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "<script>alert('untrusted')</script>",
  );
  await user.click(screen.getByRole("button", { name: "确认导入" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("导入完成");
  await user.click(screen.getByRole("button", { name: "关闭 Skill 详情" }));
  expect(card("资料研究").getByRole("checkbox")).toBeDisabled();
  expect(card("资料研究").getByText("依赖未就绪")).toBeInTheDocument();
});

it("displays loading and safe import errors, then enables a confirmed ready package", async () => {
  const pending = deferred();
  const adapter = vi
    .fn()
    .mockReturnValueOnce(pending.promise)
    .mockImplementation(sampleSkillImport);
  const user = setup({ skillImportAdapter: adapter });
  await registerSkill(user);
  await user.click(card("资料研究").getByRole("button", { name: "详情" }));
  await user.click(screen.getByRole("button", { name: "校验导入内容" }));
  expect(screen.getByText("正在读取并校验内容…")).toBeInTheDocument();
  await act(async () =>
    pending.reject(new Error("Authorization: private-token")),
  );
  expect(screen.getByRole("alert")).not.toHaveTextContent("private-token");
  await user.click(screen.getByRole("button", { name: "重试导入" }));
  await user.click(await screen.findByRole("button", { name: "确认导入" }));
  await user.click(screen.getByRole("button", { name: "关闭 Skill 详情" }));
  await user.click(card("资料研究").getByRole("checkbox"));
  await user.click(
    card("资料研究").getByRole("button", { name: "用于当前对话" }),
  );
  expect(
    screen.getByRole("button", { name: "从当前对话移除 资料研究" }),
  ).toBeInTheDocument();
});

it("offers cancel, rename and explicit conflict replacement without overwriting before confirmation", async () => {
  const user = setup();
  await registerSkill(user);
  await registerSkill(user, "资料研究", "other-id");
  expect(screen.getByLabelText("Skill 替换预览")).toHaveTextContent("research");
  await user.click(screen.getByRole("button", { name: "取消导入" }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(card("资料研究").getByText("research")).toBeInTheDocument();
  await registerSkill(user, "资料研究", "other-id");
  await user.click(screen.getByRole("button", { name: "返回改名" }));
  await user.clear(screen.getByLabelText("导入 Skill 名称"));
  await user.type(screen.getByLabelText("导入 Skill 名称"), "独立资料");
  await user.click(screen.getByRole("button", { name: "添加到 Skill 库" }));
  expect(screen.getAllByRole("article")).toHaveLength(2);
  await registerSkill(user, "新版本", "research");
  await user.click(
    screen.getByRole("button", { name: "确认替换「资料研究」" }),
  );
  expect(screen.getAllByRole("article")).toHaveLength(2);
  await user.click(card("新版本").getByRole("button", { name: "详情" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("修订 2");
});

it("shows scoped MCP tools, unsupported schemas, per-tool restrictions and current-conversation choices", async () => {
  const user = setup(
    { mcpDirectoryLoader: sampleMcpLoader, connectionProbe: async () => {} },
    "/settings?section=mcp",
  );
  await registerService(user);
  await user.click(screen.getByRole("button", { name: "测试连接" }));
  await user.click(screen.getByRole("button", { name: "读取工具" }));
  expect(await screen.findByText("工具目录样例")).toBeInTheDocument();
  expect(screen.getByLabelText("MCP 工具详情")).toHaveTextContent("2026-11");
  await user.click(screen.getByRole("button", { name: /复合参数/ }));
  expect(screen.getByLabelText("MCP 工具详情")).toHaveTextContent("$ref");
  await user.type(screen.getByLabelText("搜索 MCP 工具"), "missing");
  expect(screen.getByText("没有匹配的工具")).toBeInTheDocument();
  await user.clear(screen.getByLabelText("搜索 MCP 工具"));
  await registerService(user, "另一个服务");
  await user.click(screen.getByRole("button", { name: "测试连接" }));
  await user.click(screen.getByRole("button", { name: "读取工具" }));
  await user.click(nav().getByRole("link", { name: "助手" }));
  await user.click(await screen.findByRole("button", { name: "对话配置" }));
  const first = await screen.findByRole("checkbox", {
    name: "选择工具 资料服务 / 检索资料",
  });
  const second = screen.getByRole("checkbox", {
    name: "选择工具 另一个服务 / 检索资料",
  });
  await user.click(first);
  expect(first).toBeChecked();
  expect(second).not.toBeChecked();
  expect(
    screen.getByRole("checkbox", { name: "选择工具 资料服务 / 复合参数" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "管理 MCP 服务" }));
  await user.click(
    await screen.findByRole("tab", { name: "授权", exact: true }),
  );
  await user.selectOptions(screen.getByLabelText("服务授权策略"), "deny");
  await user.click(nav().getByRole("link", { name: "助手" }));
  await user.click(await screen.findByRole("button", { name: "对话配置" }));
  expect(
    await screen.findByRole("checkbox", {
      name: "选择工具 资料服务 / 检索资料",
    }),
  ).toBeDisabled();
});

it("shows empty diagnostics and retains redacted historical calls without any configured service", async () => {
  const user = setup(
    { mcpCallRecords: sampleMcpCalls },
    "/settings?section=mcp",
  );
  await user.click(await screen.findByRole("button", { name: "全部调用记录" }));
  const dialog = screen.getByRole("dialog", { name: "全部 MCP 调用记录" });
  await user.click(within(dialog).getByText("检索资料"));
  expect(dialog).not.toHaveTextContent("sample-secret");
  expect(dialog).not.toHaveTextContent("trade-password");
  expect(
    within(dialog).getByRole("button", { name: /任务记录不可用/ }),
  ).toBeDisabled();
  await user.click(within(dialog).getByText("输出摘要（已脱敏）"));
  expect(dialog.querySelector("img")).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "导出记录" }));
  expect(within(dialog).getByLabelText("确认导出调用记录")).toHaveTextContent(
    "1 条记录",
  );
});

it("does not offer replacement when editing a source would collide with another Skill", async () => {
  const user = setup();
  await registerSkill(user, "资料甲", "research-a");
  await registerSkill(user, "资料乙", "research-b");
  await user.click(card("资料甲").getByRole("button", { name: "查看来源" }));
  await user.clear(screen.getByLabelText("导入 Skill 名称"));
  await user.type(screen.getByLabelText("导入 Skill 名称"), "资料乙");
  await user.click(screen.getByRole("button", { name: "保存来源" }));
  expect(screen.getByLabelText("Skill 替换预览")).toHaveTextContent("资料乙");
  expect(
    screen.queryByRole("button", { name: /确认替换/ }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "取消导入" }));
  expect(card("资料甲").getByText("research-a")).toBeInTheDocument();
  expect(card("资料乙").getByText("research-b")).toBeInTheDocument();
});
