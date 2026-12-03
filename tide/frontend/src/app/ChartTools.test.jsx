import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import { mockMarketData } from "../mocks/marketDataSource";
import { marketTime } from "../shared/lib/formatTime";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({
    contract,
    period,
    model,
    mode,
    annotations,
    onDraw,
    onSelectAnnotation,
    onRangeSelected,
    viewport,
  }) => (
    <div
      role="img"
      aria-label={`${contract.name} ${period}图表`}
      data-count={model.times.length}
      data-mode={mode}
      data-viewport={viewport ? JSON.stringify(viewport) : ""}
    >
      {annotations.map((item) => (
        <button key={item.id} onClick={() => onSelectAnnotation(item.id)}>
          选中 {item.text || item.type}
        </button>
      ))}
      {["horizontal", "trend", "text"].includes(mode) && (
        <button
          onClick={() =>
            onDraw(
              mode,
              (mode === "trend"
                ? model.times.slice(0, 2)
                : model.times.slice(0, 1)
              ).map((time) => ({ time, price: contract.price })),
            )
          }
        >
          图表落点
        </button>
      )}
      {mode === "select" && (
        <button
          onClick={() =>
            onRangeSelected({
              startTime: model.times[0],
              endTime: model.times[2],
              count: 3,
            })
          }
        >
          选择前三根
        </button>
      )}
    </div>
  ),
}));
afterEach(() => vi.restoreAllMocks());
const saved = () =>
  JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.chart;
const pane = (number) =>
  within(screen.getByRole("region", { name: `图表 ${number}`, exact: true }));
function setup(path = "/market/SHFE.cu2701", props = {}) {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
}
async function layout(user, name, count = 1) {
  await user.click(
    await screen.findByRole("button", { name: `布局 · ${count} 图` }),
  );
  await user.click(screen.getByRole("button", { name, exact: true }));
  await user.click(screen.getByRole("button", { name: "完成", exact: true }));
}

it("locates nearest timestamps, refuses dates outside coverage and loads a bounded archive", async () => {
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "日期", exact: true }),
  );
  const chart = screen.getByRole("img", { name: "沪铜 日K图表" });
  fireEvent.change(screen.getByLabelText("定位日期时间"), {
    target: { value: "2026-11-20T15:00" },
  });
  await user.click(screen.getByRole("button", { name: "定位", exact: true }));
  expect(screen.getByRole("region", { name: "日期与历史" })).toHaveTextContent(
    "最近有效样本：2026/11/20 14:55",
  );
  const viewport = chart.dataset.viewport;
  fireEvent.change(screen.getByLabelText("定位日期时间"), {
    target: { value: "2020-01-01T12:00" },
  });
  await user.click(screen.getByRole("button", { name: "定位", exact: true }));
  expect(screen.getByText(/目标时间超出/)).toBeInTheDocument();
  expect(chart.dataset.viewport).toBe(viewport);
  await user.click(screen.getByRole("button", { name: "加载更早数据" }));
  expect(chart).toHaveAttribute("data-count", "135");
  await user.click(screen.getByRole("button", { name: "加载更早数据" }));
  expect(chart).toHaveAttribute("data-count", "180");
  expect(screen.getByRole("button", { name: "无更早数据" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "回到最新" }));
  expect(screen.getByText(/已回到最新/)).toBeInTheDocument();
});

it("switches calendar periods, locates dates inside a candle and restores the trading chart period", async () => {
  const { user, unmount } = setup();
  await user.click(
    await screen.findByRole("button", { name: "月K", exact: true }),
  );
  expect(screen.getByRole("img", { name: "沪铜 月K图表" })).toHaveAttribute(
    "data-count",
    "6",
  );
  await user.click(screen.getByRole("button", { name: "日期", exact: true }));
  fireEvent.change(screen.getByLabelText("定位日期时间"), {
    target: { value: "2026-11-20T15:00" },
  });
  await user.click(screen.getByRole("button", { name: "定位", exact: true }));
  expect(screen.getByRole("region", { name: "日期与历史" })).toHaveTextContent(
    "2026/11/01 00:00",
  );
  expect(screen.queryByText(/目标时间超出/)).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "加载更早数据" }));
  expect(screen.getByRole("button", { name: "无更早数据" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "年K", exact: true }));
  expect(screen.getByRole("img", { name: "沪铜 年K图表" })).toHaveAttribute(
    "data-count",
    "1",
  );
  expect(saved().period).toBe("年K");
  unmount();
  setup("/trade/SHFE.cu2701");
  expect(
    await screen.findByRole("button", { name: "年K", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("img", { name: "沪铜 年K图表" })).toBeInTheDocument();
});

it("keeps calendar periods independent in multiple panes and snapshots monthly research", async () => {
  const { user, unmount } = setup();
  await layout(user, "双图");
  await user.click(pane(1).getByRole("button", { name: "年K", exact: true }));
  await user.click(pane(2).getByRole("button", { name: "月K", exact: true }));
  expect(
    pane(1).getByRole("img", { name: "沪铜 年K图表" }),
  ).toBeInTheDocument();
  await user.click(pane(2).getByRole("button", { name: "分析本图" }));
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("月K");
  await user.click(screen.getByRole("button", { name: "生成统计分析" }));
  await user.click(pane(2).getByRole("button", { name: "年K", exact: true }));
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("月K");
  unmount();
  setup();
  expect(
    await screen.findByRole("region", { name: "图表 2", exact: true }),
  ).toBeInTheDocument();
  expect(
    pane(1).getByRole("img", { name: "沪铜 年K图表" }),
  ).toBeInTheDocument();
  expect(
    pane(2).getByRole("img", { name: "沪铜 年K图表" }),
  ).toBeInTheDocument();
});

it("keeps history requests scoped to the original contract and renders a retryable failure", async () => {
  let finish;
  const historyLoader = vi
    .fn()
    .mockRejectedValueOnce(new Error("failed"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const { user } = setup(undefined, { historyLoader });
  await user.click(
    await screen.findByRole("button", { name: "日期", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "加载更早数据" }));
  expect(await screen.findByText(/历史加载失败/)).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "沪铜 日K图表" })).toHaveAttribute(
    "data-count",
    "90",
  );
  await user.click(screen.getByRole("button", { name: "重试加载历史" }));
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  await act(async () => finish({ candles: [], hasMore: false }));
  expect(screen.getByRole("img", { name: "沪金 日K图表" })).toHaveAttribute(
    "data-count",
    "90",
  );
  expect(historyLoader.mock.calls[1][3].aborted).toBe(true);
});

it("opens a separate history range snapshot and returns to the original live window", async () => {
  const historyRangeLoader = vi.fn(async (_symbol, _period, query) => ({
    ...query,
    packet: {
      data: mockMarketData
        .getCandles(mockMarketData.contracts[0], "日K")
        .slice(0, 3),
      updatedAt: null,
    },
  }));
  const { user } = setup(undefined, { historyRangeLoader });
  await user.click(
    await screen.findByRole("button", { name: "日期", exact: true }),
  );
  expect(historyRangeLoader).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("区间开始时间"), {
    target: { value: "2026-01-01T00:00" },
  });
  fireEvent.change(screen.getByLabelText("区间结束时间"), {
    target: { value: "2026-12-01T00:00" },
  });
  await user.click(screen.getByRole("button", { name: "查询区间" }));
  expect(screen.getByRole("img", { name: "沪铜 日K图表" })).toHaveAttribute(
    "data-count",
    "3",
  );
  expect(screen.getByRole("button", { name: "指定区间" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "返回实时" }));
  expect(screen.getByRole("img", { name: "沪铜 日K图表" })).toHaveAttribute(
    "data-count",
    "90",
  );
  expect(historyRangeLoader).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "月K", exact: true }));
  await user.click(screen.getByRole("button", { name: "日期", exact: true }));
  expect(screen.getByLabelText("区间开始时间")).toHaveAttribute(
    "type",
    "month",
  );
  fireEvent.change(screen.getByLabelText("区间开始时间"), {
    target: { value: "2026-06" },
  });
  fireEvent.change(screen.getByLabelText("区间结束时间"), {
    target: { value: "2026-12" },
  });
  await user.click(screen.getByRole("button", { name: "查询区间" }));
  expect(historyRangeLoader.mock.calls[1]).toEqual([
    "SHFE.cu2701",
    "月K",
    {
      start: Date.parse("2026-06-01T00:00:00+08:00"),
      end: Date.parse("2026-12-01T00:00:00+08:00"),
    },
    expect.any(AbortSignal),
  ]);
  await user.click(screen.getByRole("button", { name: "年K", exact: true }));
  await user.click(screen.getByRole("button", { name: "日期", exact: true }));
  expect(screen.getByLabelText("区间开始时间")).toHaveAttribute(
    "type",
    "number",
  );
  fireEvent.change(screen.getByLabelText("区间开始时间"), {
    target: { value: "2025" },
  });
  fireEvent.change(screen.getByLabelText("区间结束时间"), {
    target: { value: "2027" },
  });
  await user.click(screen.getByRole("button", { name: "查询区间" }));
  expect(historyRangeLoader.mock.calls[2][2]).toEqual({
    start: Date.parse("2025-01-01T00:00:00+08:00"),
    end: Date.parse("2027-01-01T00:00:00+08:00"),
  });
});

it("keeps empty range results empty and cancels history when changing contracts", async () => {
  let finish;
  const historyRangeLoader = vi
    .fn()
    .mockResolvedValueOnce({
      start: Date.parse("2026-01-01T00:00:00+08:00"),
      end: Date.parse("2026-12-01T00:00:00+08:00"),
      packet: { data: [], updatedAt: null },
    })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const { user } = setup(undefined, { historyRangeLoader });
  await user.click(
    await screen.findByRole("button", { name: "日期", exact: true }),
  );
  fireEvent.change(screen.getByLabelText("区间开始时间"), {
    target: { value: "2026-01-01T00:00" },
  });
  fireEvent.change(screen.getByLabelText("区间结束时间"), {
    target: { value: "2026-12-01T00:00" },
  });
  await user.click(screen.getByRole("button", { name: "查询区间" }));
  expect(
    screen.getByText("该区间没有返回可绘制的行情数据。"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "沪铜 日K图表" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "查询区间" }));
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  expect(historyRangeLoader.mock.calls[1][3].aborted).toBe(true);
  await act(async () =>
    finish({ start: 1, end: 2, packet: { data: [], updatedAt: null } }),
  );
  expect(screen.getByRole("img", { name: "沪金 日K图表" })).toHaveAttribute(
    "data-count",
    "90",
  );
});

it("persists annotations by symbol and period, shares with trading, and supports edit/delete/undo", async () => {
  const { user, unmount } = setup();
  await user.click(
    await screen.findByRole("button", { name: "画线", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "水平线", exact: true }));
  await user.click(screen.getByRole("button", { name: "图表落点" }));
  expect(saved().annotations).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "编辑标注" }));
  await user.type(screen.getByLabelText("标注文字"), "观察位");
  await user.click(screen.getByRole("button", { name: "保存标注" }));
  expect(
    screen.getByRole("button", { name: "选中 观察位" }),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "删除标注", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除标注" }));
  expect(saved().annotations).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "撤销", exact: true }));
  expect(saved().annotations[0].text).toBe("观察位");
  await user.click(screen.getByRole("button", { name: "15分钟", exact: true }));
  expect(
    screen.queryByRole("button", { name: "选中 观察位" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "日K", exact: true }));
  await user.click(screen.getByRole("button", { name: "交易此合约" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: /布局/ }),
    ).not.toBeInTheDocument(),
  );
  expect(
    await screen.findByRole("button", { name: "选中 观察位" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /布局/ }),
  ).not.toBeInTheDocument();
  unmount();
  setup();
  expect(
    await screen.findByRole("button", { name: "选中 观察位" }),
  ).toBeInTheDocument();
});

it("cancels text drafts, makes drawing and selection exclusive, and preserves state on failed saves", async () => {
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "画线", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "文字", exact: true }));
  await user.click(screen.getByRole("button", { name: "图表落点" }));
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
  await user.click(
    screen.getByRole("button", { name: "选区提问", exact: true }),
  );
  expect(screen.getByRole("img", { name: "沪铜 日K图表" })).toHaveAttribute(
    "data-mode",
    "select",
  );
  await user.keyboard("{Escape}");
  expect(screen.getByRole("img", { name: "沪铜 日K图表" })).toHaveAttribute(
    "data-mode",
    "pan",
  );
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await user.click(screen.getByRole("button", { name: "水平线", exact: true }));
  await user.click(screen.getByRole("button", { name: "图表落点" }));
  expect(screen.getByText(/标注未保存/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "选中 horizontal" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "撤销", exact: true }),
  ).toBeDisabled();
});

it("keeps panes independent, links symbols optionally and researches the active pane without overwriting previous results", async () => {
  const { user, unmount } = setup();
  await layout(user, "双图");
  await user.selectOptions(
    pane(2).getByLabelText("图表 2 合约"),
    "SHFE.au2702",
  );
  await user.click(
    pane(2).getByRole("button", { name: "15分钟", exact: true }),
  );
  expect(
    pane(1).getByRole("img", { name: "沪铜 日K图表" }),
  ).toBeInTheDocument();
  expect(
    pane(2).getByRole("img", { name: "沪金 15分钟图表" }),
  ).toBeInTheDocument();
  await user.click(pane(2).getByRole("button", { name: "分析本图" }));
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("au2702");
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("15分钟");
  await user.click(screen.getByRole("button", { name: "生成统计分析" }));
  await user.click(
    pane(1).getByRole("button", { name: "图表 1", exact: true }),
  );
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("au2702");
  await user.click(screen.getByRole("button", { name: "布局 · 2 图" }));
  await user.click(screen.getByRole("checkbox", { name: "联动合约" }));
  await user.click(screen.getByRole("button", { name: "完成", exact: true }));
  expect(
    pane(2).getByRole("img", { name: "沪铜 15分钟图表" }),
  ).toBeInTheDocument();
  await layout(user, "四图", 2);
  expect(saved().layout.count).toBe(4);
  unmount();
  setup();
  expect(
    await screen.findByRole("region", { name: "图表 4", exact: true }),
  ).toBeInTheDocument();
});

it("keeps multi-chart research in the side panel and preserves it while collapsed", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "隐藏盘口" }));
  await layout(user, "四图");
  const workspace = screen.getByRole("region", { name: "多图分析工作区" });
  const sidebar = screen.getByRole("complementary", { name: "看盘研究面板" });
  expect(workspace).toContainElement(sidebar);
  expect(
    within(sidebar).getByRole("region", { name: "合约研究助手" }),
  ).toBeInTheDocument();
  await user.selectOptions(
    pane(4).getByLabelText("图表 4 合约"),
    "SHFE.au2702",
  );
  await user.click(pane(4).getByRole("button", { name: "分析本图" }));
  expect(within(sidebar).getByLabelText("本次分析范围")).toHaveTextContent(
    "au2702",
  );
  await user.click(
    within(sidebar).getByRole("button", { name: "生成统计分析" }),
  );
  const report = within(sidebar).getByRole("region", {
    name: "统计分析结果",
  }).textContent;
  await user.click(
    within(sidebar).getByRole("button", { name: "收起研究助手" }),
  );
  expect(
    screen.queryByRole("complementary", { name: "看盘研究面板" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "图表 4", exact: true }),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "研究面板", exact: true }),
  );
  expect(
    within(
      screen.getByRole("complementary", { name: "看盘研究面板" }),
    ).getByRole("region", { name: "统计分析结果" }).textContent,
  ).toBe(report);
});

it("hides the order book independently and can collapse the watchlist column", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "收起研究助手" }));
  const workspace = screen.getByRole("region", { name: "行情分析工作区" });
  expect(screen.getByRole("region", { name: "盘口快照" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "隐藏盘口" }));
  expect(
    screen.queryByRole("region", { name: "盘口快照" }),
  ).not.toBeInTheDocument();
  expect(workspace).not.toHaveClass("with-research");
  await user.click(screen.getByRole("button", { name: "盘口", exact: true }));
  expect(screen.getByRole("region", { name: "盘口快照" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "自选", exact: true }));
  expect(workspace).toHaveClass("without-watchlist");
  expect(
    screen.queryByRole("region", { name: "盘口快照" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "自选", exact: true }));
  expect(workspace).not.toHaveClass("without-watchlist");
  expect(screen.getByRole("region", { name: "盘口快照" })).toBeInTheDocument();
});

it("filters watchlist categories through a compact selector", async () => {
  const { user } = setup();
  await user.selectOptions(
    await screen.findByLabelText("自选品种分类"),
    "金属",
  );
  const list = document.querySelector(".watchlist-items");
  expect(list).toHaveTextContent("沪铜");
  expect(list).not.toHaveTextContent("豆粕");
  await user.selectOptions(screen.getByLabelText("自选品种分类"), "全部");
  expect(list).toHaveTextContent("豆粕");
});

it("persists sidebar widths and visibility across remounts", async () => {
  const { user, unmount } = setup();
  const resize = await screen.findByRole("separator", {
    name: "调整自选栏宽度",
  });
  resize.focus();
  await user.keyboard("{ArrowRight}");
  expect(resize).toHaveAttribute("aria-valuenow", "222");
  await user.click(screen.getByRole("button", { name: "隐藏盘口" }));
  await user.click(screen.getByRole("button", { name: "自选", exact: true }));
  unmount();
  setup();
  await screen.findByRole("button", { name: "自选", exact: true });
  expect(
    screen.queryByRole("separator", { name: "调整自选栏宽度" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "自选", exact: true }));
  expect(
    screen.getByRole("separator", { name: "调整自选栏宽度" }),
  ).toHaveAttribute("aria-valuenow", "222");
  expect(
    screen.queryByRole("region", { name: "盘口快照" }),
  ).not.toBeInTheDocument();
});

it("keeps rankings collapsed by default and persists their expansion", async () => {
  const { user, unmount } = setup("/");
  expect(
    screen.queryByRole("region", { name: "主力合约排行" }),
  ).not.toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: "行情排行" }));
  expect(
    screen.getByRole("region", { name: "主力合约排行" }),
  ).toBeInTheDocument();
  unmount();
  setup("/");
  expect(
    await screen.findByRole("region", { name: "主力合约排行" }),
  ).toBeInTheDocument();
});

it("links actual timestamps across periods, leaves unmatched ranges empty, and stops propagation when unlinked", async () => {
  const { user } = setup();
  await layout(user, "双图");
  await user.click(
    pane(2).getByRole("button", { name: "15分钟", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "布局 · 2 图" }));
  await user.click(screen.getByRole("checkbox", { name: "联动时间位置" }));
  await user.click(screen.getByRole("button", { name: "完成", exact: true }));
  await user.click(pane(1).getByRole("button", { name: "日期", exact: true }));
  fireEvent.change(pane(1).getByLabelText("定位日期时间"), {
    target: { value: "2026-10-01T14:55" },
  });
  await user.click(pane(1).getByRole("button", { name: "定位", exact: true }));
  expect(pane(2).getByText("该时间范围暂无数据")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "布局 · 2 图" }));
  await user.click(screen.getByRole("checkbox", { name: "联动时间位置" }));
  await user.click(screen.getByRole("button", { name: "完成", exact: true }));
  await user.click(pane(1).getByRole("button", { name: "回到最新" }));
  expect(pane(2).getByText("该时间范围暂无数据")).toBeInTheDocument();
  await user.click(pane(2).getByRole("button", { name: "日期", exact: true }));
  await user.click(pane(2).getByRole("button", { name: "回到最新" }));
  expect(
    pane(2).getByRole("img", { name: "沪铜 15分钟图表" }),
  ).toBeInTheDocument();
});

it("carries loaded historical samples into range research rather than re-reading the latest snapshot", async () => {
  const contract = mockMarketData.contracts[0];
  const candles = mockMarketData.getCandles(contract, "日K");
  const earlier = candles
    .slice(0, 3)
    .map((candle) => ({ ...candle, time: candle.time - 100 * 86400000 }));
  const { user } = setup(undefined, {
    historyLoader: async () => ({ candles: earlier, hasMore: false }),
  });
  await user.click(
    await screen.findByRole("button", { name: "日期", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "加载更早数据" }));
  await user.click(
    screen.getByRole("button", { name: "选区提问", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "选择前三根" }));
  await user.click(screen.getByRole("button", { name: "带选区分析" }));
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent(
    marketTime(earlier[0].time),
  );
  expect(screen.getByRole("button", { name: "生成统计分析" })).toBeEnabled();
});
