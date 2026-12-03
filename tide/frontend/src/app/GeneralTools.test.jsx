import { expect, it, vi } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { parseToolSettings } from "../features/assistant/api/generalTools";

const initial = {
  preferences: {
    revision: 0,
    web_enabled: false,
    web_provider_id: null,
    search_engine: "search_std",
    files_enabled: true,
    documents_enabled: true,
    calculation_enabled: true,
    python_enabled: false,
  },
  groups: [
    {
      id: "files",
      title: "对话文件",
      description: "读取和搜索对话文件",
      tools: ["list_workspace_files"],
      enabled: true,
      status: "ready",
      detail: "",
    },
    {
      id: "python",
      title: "Python 分析",
      description: "隔离计算",
      tools: ["run_python"],
      enabled: false,
      status: "disabled",
      detail: "",
    },
  ],
};
function setup(path) {
  const services = {
    readSettings: vi.fn().mockResolvedValue(initial),
    saveSettings: vi.fn(async (preferences) => ({
      ...initial,
      preferences: { ...preferences, revision: 1 },
    })),
    listFiles: vi.fn().mockResolvedValue([]),
    uploadFile: vi.fn(async (_id, file) => ({
      name: file.name,
      size: file.size,
      updated_at: "2026-12-02T09:00:00Z",
    })),
    downloadFile: vi.fn().mockResolvedValue(undefined),
  };
  render(
    <MemoryRouter initialEntries={[path]}>
      <App
        taskAdapter={{
          info: {
            id: "tools-test",
            label: "Agent",
            isSample: false,
            readOnlyAnalysis: true,
          },
          toolServices: services,
        }}
      />
    </MemoryRouter>,
  );
  return { services, user: userEvent.setup() };
}
it("saves general tool preferences through the settings page", async () => {
  const { user, services } = setup("/settings?section=tools");
  const toggle = await screen.findByRole("checkbox", { name: "启用对话文件" });
  expect(toggle).toBeChecked();
  await user.click(toggle);
  await user.click(screen.getByRole("button", { name: "保存工具配置" }));
  await screen.findByText("已保存");
  expect(services.saveSettings).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 0, files_enabled: false }),
  );
  expect(() =>
    parseToolSettings({
      ...initial,
      preferences: { ...initial.preferences, python_enabled: "yes" },
    }),
  ).toThrow();
});
it("uploads and downloads files from the active conversation without modifying its draft", async () => {
  const { user, services } = setup("/assistant");
  const input = await screen.findByRole("textbox", { name: "对话草稿" });
  await user.type(input, "分析文件中的价格");
  await user.click(
    screen.getByRole("button", { name: "对话文件", exact: true }),
  );
  const dialog = within(screen.getByRole("dialog", { name: "对话文件" }));
  await waitFor(() =>
    expect(dialog.getByRole("button", { name: "上传文件" })).toBeEnabled(),
  );
  await user.upload(
    dialog.getByLabelText("上传对话文件"),
    new File(["price\n42"], "sample.csv", { type: "text/csv" }),
  );
  await dialog.findByText("sample.csv");
  const conversationId = services.uploadFile.mock.calls[0][0];
  await user.click(dialog.getByRole("button", { name: "下载 sample.csv" }));
  expect(services.downloadFile).toHaveBeenCalledWith(
    conversationId,
    "sample.csv",
  );
  await user.click(dialog.getByRole("button", { name: "关闭对话框" }));
  expect(input).toHaveValue("分析文件中的价格");
});
