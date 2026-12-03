import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { downloadText } from "../shared/lib/downloadText";

vi.mock("../shared/lib/downloadText", () => ({ downloadText: vi.fn() }));
vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period }) => (
    <div role="img" aria-label={`${contract.name} ${period}图表`} />
  ),
}));
afterEach(() => vi.mocked(downloadText).mockReset());
function setup(path = "/assistant") {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
const rail = () =>
  within(screen.getByRole("complementary", { name: "对话记录列表" }));
async function manage(user, title) {
  await user.click(
    rail().getByRole("button", { name: `管理对话 ${title}`, exact: true }),
  );
}
async function collect(user) {
  await user.click(
    await screen.findByRole("button", {
      name: "AI 分析 沪铜 cu2701",
      exact: true,
    }),
  );
  await user.click(screen.getByRole("button", { name: "生成统计分析" }));
  await user.click(
    screen.getByRole("button", { name: "收藏研究", exact: true }),
  );
  await user.click(
    screen.getByRole("button", { name: "展开研究", exact: true }),
  );
  await screen.findByRole("heading", { name: "Agent 助手" });
}
async function records(user) {
  await user.click(screen.getByRole("button", { name: /^研究记录 \d/ }));
}

it("renames, searches, archives and restores conversations without losing drafts or Skill references", async () => {
  const { user } = setup();
  await user.type(
    await screen.findByRole("textbox", { name: "对话草稿" }),
    "保留草稿\n关注库存",
  );
  await user.click(screen.getByRole("button", { name: /^能力库/ }));
  await user.click(
    screen.getByRole("button", { name: "新建 Skill", exact: true }),
  );
  await user.type(screen.getByLabelText("Skill 名称"), "复盘步骤");
  await user.type(screen.getByLabelText(/Skill 标识/), "review-steps");
  await user.type(screen.getByLabelText("用途说明"), "记录观察");
  await user.type(screen.getByLabelText(/Skill 指令/), "保留数据来源。");
  await user.click(screen.getByRole("button", { name: "保存 Skill" }));
  await user.click(screen.getByRole("button", { name: "用于当前对话" }));
  await manage(user, "保留草稿");
  await user.click(screen.getByRole("button", { name: "重命名", exact: true }));
  await user.clear(screen.getByLabelText("对话名称"));
  await user.click(screen.getByRole("button", { name: "保存名称" }));
  expect(screen.getByRole("alert")).toHaveTextContent("请输入");
  await user.type(screen.getByLabelText("对话名称"), "铜的研究");
  await user.click(screen.getByRole("button", { name: "保存名称" }));
  await user.type(screen.getByLabelText("搜索对话"), "库存");
  expect(
    rail().getByRole("button", { name: /^铜的研究\s*未发送草稿/ }),
  ).toBeInTheDocument();
  await manage(user, "铜的研究");
  await user.click(
    screen.getByRole("button", { name: "归档对话", exact: true }),
  );
  expect(
    rail().queryByRole("button", { name: /^铜的研究\s*未发送草稿/ }),
  ).not.toBeInTheDocument();
  await user.click(rail().getByRole("button", { name: "已归档", exact: true }));
  expect(
    rail().getByRole("button", { name: /^铜的研究\s*未发送草稿/ }),
  ).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "保留草稿\n关注库存",
  );
  expect(
    screen.getByRole("button", { name: "从当前对话移除 复盘步骤" }),
  ).toBeInTheDocument();
  await manage(user, "铜的研究");
  await user.click(
    screen.getByRole("button", { name: "恢复对话", exact: true }),
  );
  await user.click(rail().getByRole("button", { name: "全部", exact: true }));
  expect(
    rail().getByRole("button", { name: /^铜的研究\s*未发送草稿/ }),
  ).toBeInTheDocument();
});

it("confirms deletion of the last conversation, creates a clean draft and leaves market/trading panels usable", async () => {
  const { user } = setup();
  await user.type(
    await screen.findByRole("textbox", { name: "对话草稿" }),
    "要删除的草稿",
  );
  await manage(user, "要删除的草稿");
  await user.click(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "要删除的草稿",
  );
  await manage(user, "要删除的草稿");
  await user.click(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除对话" }));
  expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue("");
  expect(
    rail().getByRole("button", { name: /^新对话\s*空白对话/ }),
  ).toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  expect(
    await screen.findByRole("region", { name: "合约研究助手" }),
  ).toHaveTextContent("开始一个问题");
  await user.click(screen.getByRole("button", { name: "交易此合约" }));
  await screen.findByRole("heading", { name: "交易", exact: true });
  expect(
    screen.queryByRole("heading", { name: "页面未能加载" }),
  ).not.toBeInTheDocument();
});

it("keeps saved snapshots and notes when the source conversation is renamed, replaced and deleted", async () => {
  const { user } = setup("/market/SHFE.cu2701");
  await collect(user);
  const summary = screen.getByRole("region", {
    name: "统计分析结果",
  }).textContent;
  expect(screen.getByRole("button", { name: "已收藏研究" })).toBeDisabled();
  await records(user);
  await user.click(screen.getByRole("button", { name: "编辑标题与备注" }));
  await user.clear(screen.getByLabelText("研究标题"));
  await user.type(screen.getByLabelText("研究标题"), "金属观察记录");
  await user.type(
    screen.getByLabelText("用户备注", { exact: true }),
    '<script>alert("text")</script> 后续查看库存',
  );
  await user.click(screen.getByRole("button", { name: "保存记录" }));
  expect(
    screen.getByRole("region", { name: "独立用户备注" }),
  ).toHaveTextContent('<script>alert("text")</script>');
  expect(document.querySelector(".assistant-record-notes script")).toBeNull();
  await user.click(screen.getByRole("button", { name: "打开来源对话" }));
  await manage(user, "沪铜 cu2701 · 日K");
  await user.click(screen.getByRole("button", { name: "重命名" }));
  await user.clear(screen.getByLabelText("对话名称"));
  await user.type(screen.getByLabelText("对话名称"), "原对话");
  await user.click(screen.getByRole("button", { name: "保存名称" }));
  await user.click(screen.getByRole("button", { name: "调整范围，另开分析" }));
  await user.selectOptions(await screen.findByLabelText("分析周期"), "15分钟");
  await user.click(screen.getByRole("button", { name: "生成统计分析" }));
  await user.click(screen.getByRole("button", { name: "展开研究" }));
  await screen.findByRole("heading", { name: "Agent 助手" });
  await manage(user, "原对话");
  await user.click(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除对话" }));
  await records(user);
  expect(screen.getByRole("region", { name: "统计分析结果" }).textContent).toBe(
    summary,
  );
  expect(
    screen.getByRole("heading", { name: "金属观察记录" }),
  ).toBeInTheDocument();
  expect(screen.getByText("来源对话已删除")).toBeInTheDocument();
  expect(screen.getByLabelText("收藏时的分析范围")).toHaveTextContent("日K");
  expect(
    screen.getByRole("region", { name: "独立用户备注" }),
  ).toHaveTextContent("后续查看库存");
});

it("filters records, previews Markdown and JSON, and recovers from a failed export", async () => {
  const { user } = setup("/market/SHFE.cu2701");
  await collect(user);
  await records(user);
  await user.type(screen.getByLabelText("搜索研究记录"), "不匹配");
  expect(screen.getByText("没有匹配的研究记录")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "清除筛选" }));
  await user.selectOptions(
    screen.getByLabelText("合约", { exact: true }),
    "SHFE.cu2701",
  );
  fireEvent.change(screen.getByLabelText("收藏日期从"), {
    target: { value: "2030-01-01" },
  });
  fireEvent.change(screen.getByLabelText("收藏日期至"), {
    target: { value: "2020-01-01" },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("开始日期不能晚于");
  await user.click(screen.getByRole("button", { name: "重置筛选" }));
  await user.click(screen.getByRole("button", { name: "导出研究" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("不包含来源对话正文");
  expect(screen.getByLabelText("导出范围")).toHaveTextContent("cu2701");
  expect(downloadText).not.toHaveBeenCalled();
  await user.click(screen.getByText("查看导出内容"));
  expect(screen.getByRole("dialog")).toHaveTextContent("样例数据");
  await user.selectOptions(screen.getByLabelText("导出格式"), "json");
  vi.mocked(downloadText).mockImplementationOnce(() => {
    throw new Error("blocked");
  });
  await user.click(screen.getByRole("button", { name: "下载文件" }));
  expect(screen.getByRole("alert")).toHaveTextContent("导出失败");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "下载文件" }));
  const payload = JSON.parse(vi.mocked(downloadText).mock.lastCall[1]);
  expect(payload.records[0].context.contract.id).toBe("SHFE.cu2701");
  expect(payload.records[0].source.isSample).toBe(true);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("exports only selected conversations with explicitly opted-in bodies", async () => {
  const { user } = setup();
  await user.type(
    await screen.findByRole("textbox", { name: "对话草稿" }),
    "第一份正文",
  );
  await user.click(screen.getByRole("button", { name: "新对话", exact: true }));
  await user.type(
    screen.getByRole("textbox", { name: "对话草稿" }),
    "第二份正文",
  );
  await user.click(
    rail().getByRole("checkbox", { name: "选择导出 第一份正文" }),
  );
  await user.click(screen.getByRole("button", { name: "导出所选（1）" }));
  expect(
    screen.getByRole("checkbox", { name: "包含对话正文（追问与未发送草稿）" }),
  ).not.toBeChecked();
  await user.selectOptions(screen.getByLabelText("导出格式"), "json");
  await user.click(screen.getByRole("button", { name: "下载文件" }));
  let text = vi.mocked(downloadText).mock.lastCall[1];
  expect(JSON.parse(text).conversations).toHaveLength(1);
  expect(text).not.toContain("第一份正文");
  expect(text).not.toContain("第二份正文");
  await user.click(screen.getByRole("button", { name: "导出所选（1）" }));
  await user.click(
    screen.getByRole("checkbox", { name: "包含对话正文（追问与未发送草稿）" }),
  );
  await user.click(screen.getByRole("button", { name: "下载文件" }));
  text = vi.mocked(downloadText).mock.lastCall[1];
  expect(text).toContain("第一份正文");
  expect(text).not.toContain("第二份正文");
});

it("deletes a collected record without deleting its source and never persists research content", async () => {
  const { user, unmount } = setup("/market/SHFE.cu2701");
  await collect(user);
  await records(user);
  await user.click(
    screen.getByRole("button", { name: "删除记录", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect(
    screen.getByRole("article", { name: "研究记录详情" }),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "删除记录", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除记录" }));
  expect(screen.getByText("还没有收藏的研究")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "对话", exact: true }));
  expect(
    screen.getByRole("region", { name: "统计分析结果" }),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "收藏研究", exact: true }),
  );
  expect(JSON.stringify({ ...localStorage })).not.toContain("reportId");
  unmount();
  setup("/assistant?view=records");
  expect(await screen.findByText("还没有收藏的研究")).toBeInTheDocument();
});
