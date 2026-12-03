import { expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { workspaceDefaults } from "./workspaceConfig";
import { ConfigConflict } from "../shared/lib/configStore";

it("waits for durable confirmation and keeps the reset dialog open on a stale revision", async () => {
  const initial = {
    schemaVersion: 1,
    sections: workspaceDefaults(["SHFE.cu2701"]),
  };
  let reject;
  const adapter = {
    load: vi.fn().mockResolvedValue({ revision: 1, document: initial }),
    save: vi.fn(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    ),
  };
  render(
    <MemoryRouter initialEntries={["/settings?section=workspace"]}>
      <App workspaceAdapter={adapter} />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  const panel = await screen.findByRole("region", { name: "工作区与备份" });
  await screen.findByText("自选与使用偏好保存在本机数据库。");
  await user.click(
    within(panel).getAllByRole("button", { name: "恢复默认", exact: true })[1],
  );
  const dialog = within(screen.getByRole("dialog", { name: "恢复默认设置" }));
  await user.click(dialog.getByRole("button", { name: "确认恢复" }));
  expect(dialog.getByRole("button", { name: "确认恢复" })).toBeDisabled();
  expect(screen.queryByText("已恢复默认设置")).not.toBeInTheDocument();
  await act(async () => reject(new ConfigConflict("conflict")));
  expect(
    screen.getByRole("dialog", { name: "恢复默认设置" }),
  ).toBeInTheDocument();
  expect(dialog.getByRole("alert")).toHaveTextContent("重新读取");
  await user.click(dialog.getByRole("button", { name: "取消", exact: true }));
  await user.click(
    within(panel).getByRole("button", { name: "重新读取工作区" }),
  );
  expect(adapter.load).toHaveBeenCalledTimes(2);
  adapter.save.mockImplementation(async (sections, revision) => ({
    revision: revision + 1,
    document: { schemaVersion: 1, sections },
  }));
  await user.click(
    within(panel).getAllByRole("button", { name: "恢复默认", exact: true })[1],
  );
  await user.click(screen.getByRole("button", { name: "确认恢复" }));
  expect(await screen.findByText("已恢复默认设置")).toBeInTheDocument();
});
