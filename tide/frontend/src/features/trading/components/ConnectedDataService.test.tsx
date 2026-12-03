import { act, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import DataConnection from "./DataConnection.jsx";
import { DataServiceProvider } from "../../settings/model/DataServiceContext";
import type { DataServiceStatus } from "../../settings/api/dataService";

const saved: DataServiceStatus = {
  username: "saved-user",
  configured: true,
  credentialStorage: "keyring",
  phase: "disconnected",
  errorCode: null,
  message: null,
  updatedAt: null,
  sdkVersion: "3.10.6",
  catalogCount: 0,
};

it("waits for stored account metadata before enabling the form and keeps passwords empty", async () => {
  let finish!: (value: DataServiceStatus) => void;
  const adapter = {
    status: vi.fn(
      () =>
        new Promise<DataServiceStatus>((resolve) => {
          finish = resolve;
        }),
    ),
    save: vi.fn().mockResolvedValue(saved),
    connect: vi.fn().mockResolvedValue({ ...saved, phase: "connecting" }),
    disconnect: vi.fn().mockResolvedValue(saved),
  };
  render(
    <DataServiceProvider adapter={adapter}>
      <DataConnection />
    </DataServiceProvider>,
  );
  expect(screen.getByLabelText("快期账户")).toBeDisabled();
  expect(screen.getByLabelText("快期密码")).toBeDisabled();
  await act(async () => finish(saved));
  expect(screen.getByLabelText("快期账户")).toHaveValue("saved-user");
  expect(screen.getByLabelText("快期密码")).toHaveValue("");
  expect(screen.getByLabelText("保存到系统凭证库")).toBeChecked();
  expect(screen.getByRole("button", { name: "连接数据服务" })).toBeEnabled();
});

it("recovers a failed initial status read through the visible refresh action", async () => {
  const adapter = {
    status: vi
      .fn()
      .mockRejectedValueOnce(new Error("无法读取状态"))
      .mockResolvedValue(saved),
    save: vi.fn().mockResolvedValue(saved),
    connect: vi.fn().mockResolvedValue(saved),
    disconnect: vi.fn().mockResolvedValue(saved),
  };
  const user = userEvent.setup();
  render(
    <DataServiceProvider adapter={adapter}>
      <DataConnection />
    </DataServiceProvider>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("无法读取状态");
  expect(screen.getByLabelText("快期账户")).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "刷新状态" }));
  expect(await screen.findByDisplayValue("saved-user")).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(adapter.status).toHaveBeenCalledTimes(2);
});
