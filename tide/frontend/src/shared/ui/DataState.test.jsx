import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import DataState from "./DataState.jsx";
import { formatPrice, formatChange } from "../lib/format";

const resource = {
  packet: { data: [], updatedAt: "2026-11-30T14:55:00+08:00" },
  pending: false,
  error: null,
  failedAt: null,
};
it.each([
  [{ freshness: "waiting" }, "已连接，等待首批数据"],
  [{ session: "closed" }, "休市中"],
  [{ session: "no-updates" }, "暂无新行情"],
  [{ freshness: "stale" }, "数据已过期"],
  [{ partial: true }, "部分数据缺失"],
])(
  "distinguishes data freshness and session metadata %j",
  (metadata, label) => {
    render(
      <DataState
        resource={{ ...resource, packet: { ...resource.packet, ...metadata } }}
      >
        历史图表
      </DataState>,
    );
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("历史图表")).toBeInTheDocument();
  },
);
it("separates loading, first-load failure and empty result", () => {
  const retry = vi.fn();
  const { rerender } = render(
    <DataState
      title="行情"
      resource={{ ...resource, packet: null, pending: true, retry }}
    >
      报价
    </DataState>,
  );
  expect(screen.getByText("正在加载行情")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "正在获取…" })).toBeDisabled();
  expect(screen.queryByText("报价")).not.toBeInTheDocument();
  rerender(
    <DataState
      title="行情"
      resource={{ ...resource, packet: null, error: "FORBIDDEN", retry }}
    >
      报价
    </DataState>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("没有访问权限");
  rerender(
    <DataState title="行情" resource={resource} empty>
      报价
    </DataState>,
  );
  expect(screen.getByText("暂无行情")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
it("does not render absent numeric values as zero", () => {
  for (const value of [null, undefined, NaN, Infinity]) {
    expect(formatPrice(value)).toBe("—");
    expect(formatChange(value)).toBe("—");
  }
  expect(formatPrice(0)).toBe("0");
});

it("moves idle market status below content but keeps failures and missing data prominent", () => {
  const retry = vi.fn();
  const idle = {
    ...resource,
    retry,
    packet: { ...resource.packet, freshness: "fresh", session: "no-updates" },
  };
  const view = (state) => (
    <DataState resource={state} sessionNotice="footer">
      <section>报价与图表</section>
    </DataState>
  );
  const { container, rerender } = render(view(idle));
  const notice = screen.getByRole("status");
  expect(notice).toHaveClass("data-state-session-footer");
  expect(container.firstChild.lastChild).toBe(notice);
  fireEvent.click(screen.getByRole("button", { name: "重新获取" }));
  expect(retry).toHaveBeenCalledOnce();
  rerender(view({ ...idle, error: "DISCONNECTED" }));
  expect(container.firstChild.firstChild).toBe(screen.getByRole("alert"));
  expect(screen.getByRole("alert")).not.toHaveClass(
    "data-state-session-footer",
  );
  rerender(view({ ...idle, packet: { ...idle.packet, partial: true } }));
  expect(screen.getByRole("status")).not.toHaveClass(
    "data-state-session-footer",
  );
  expect(screen.getByRole("status")).toHaveTextContent("部分数据缺失");
});
