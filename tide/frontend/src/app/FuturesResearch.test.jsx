import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "./App.jsx";
import { mockFuturesData } from "../mocks/futuresData";
import { mockMarketData } from "../mocks/marketDataSource";
import { ReadFailure } from "../shared/lib/readResource";
import { downloadText } from "../shared/lib/downloadText";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import { parseLiveTerm } from "../features/market/api/localLiveTerm";
vi.mock("../shared/lib/downloadText", () => ({ downloadText: vi.fn() }));
vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: () => <div role="img" aria-label="行情图表" />,
}));
function setup(path, props = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
it("queries and exports the selected contract/date range, preserves missing prices and separates account settlement", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", { name: "结算价", exact: true }),
  );
  expect(
    await screen.findByRole("img", { name: "cu2701 每日结算价曲线" }),
  ).toBeInTheDocument();
  const panel = within(screen.getByRole("region", { name: "合约结算价" }));
  expect(panel.getByText("价格缺失")).toBeInTheDocument();
  await user.clear(panel.getByLabelText("结算价开始日期"));
  await user.type(panel.getByLabelText("结算价开始日期"), "2026-11-30");
  await user.click(panel.getByRole("button", { name: "查询结算价" }));
  await waitFor(() => expect(panel.getAllByRole("row")).toHaveLength(2));
  await user.click(panel.getByRole("button", { name: "导出 JSON" }));
  const exported = JSON.parse(vi.mocked(downloadText).mock.calls.at(-1)[1]);
  expect(exported).toMatchObject({
    contract: "SHFE.cu2701",
    start: "2026-11-30",
    end: "2026-11-30",
  });
  expect(exported.rows).toHaveLength(1);
  expect(panel.getByText(/账户结算单请在账户页查看/)).toBeInTheDocument();
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  expect(
    await screen.findByRole("img", { name: "au2702 每日结算价曲线" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "cu2701 每日结算价曲线" }),
  ).not.toBeInTheDocument();
});
it("shows calendar closures and assigns Friday night to the following trading day", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", { name: "交易时段", exact: true }),
  );
  await user.click(
    screen.getByRole("button", { name: "交易日历", exact: true }),
  );
  await user.click(
    await screen.findByRole("button", {
      name: "2026-11-30 交易日",
      exact: true,
    }),
  );
  expect(screen.getByRole("region", { name: "交易日详情" })).toHaveTextContent(
    "2026/11/27 21:00",
  );
  expect(screen.getByRole("region", { name: "交易日详情" })).toHaveTextContent(
    "2026/11/28 01:00",
  );
  await user.click(
    screen.getByRole("button", { name: "2026-11-29 休市", exact: true }),
  );
  expect(screen.getByRole("region", { name: "交易日详情" })).toHaveTextContent(
    "周末休市",
  );
  await user.click(screen.getByRole("button", { name: "上月", exact: true }));
  expect(
    await screen.findByText("当前查询范围没有数据覆盖"),
  ).toBeInTheDocument();
});
it("changes ranking categories and distinguishes unpublished and closed data", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", { name: "会员排名", exact: true }),
  );
  await screen.findByRole("cell", { name: "会员 01", exact: true });
  await user.click(
    screen.getByRole("button", { name: "多头排名", exact: true }),
  );
  await screen.findByRole("cell", { name: "9,000", exact: true });
  expect(screen.getAllByRole("row")[3]).toHaveTextContent("—");
  await user.click(screen.getByRole("button", { name: "导出 JSON" }));
  expect(
    JSON.parse(vi.mocked(downloadText).mock.calls.at(-1)[1]),
  ).toMatchObject({
    kind: "ranking",
    query: { symbol: "SHFE.cu2701", day: "2026-11-30", metric: "long" },
  });
  await user.clear(screen.getByLabelText("排名交易日"));
  await user.type(screen.getByLabelText("排名交易日"), "2026-12-01");
  expect(await screen.findByText("数据尚未发布")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "导出 JSON" })).toBeDisabled();
  expect(
    screen.queryByRole("cell", { name: "会员 01", exact: true }),
  ).not.toBeInTheDocument();
  await user.clear(screen.getByLabelText("排名交易日"));
  await user.type(screen.getByLabelText("排名交易日"), "2026-11-29");
  expect(
    await screen.findByText("所选日期休市，没有当日记录"),
  ).toBeInTheDocument();
});

it("does not inject sample query results when the futures source is absent", async () => {
  const user = setup("/market/SHFE.cu2701", { futuresSource: null });
  await user.click(
    await screen.findByRole("button", { name: "结算价", exact: true }),
  );
  expect(await screen.findByText("结算价尚未连接")).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "cu2701 每日结算价曲线" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "导出 JSON" })).toBeDisabled();
});

it("keeps expired contract history readable without a trading entry", async () => {
  const user = setup("/market/SHFE.cu2701", {
    marketData: {
      ...mockMarketData,
      contracts: mockMarketData.contracts.map((item) =>
        item.id === "SHFE.cu2701"
          ? { ...item, expiryDate: "2026-11-15" }
          : item,
      ),
    },
    futuresSource: mockFuturesData,
  });
  expect(
    await screen.findByRole("button", { name: "交易此合约" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "结算价", exact: true }));
  expect(
    await screen.findByRole("img", { name: "cu2701 每日结算价曲线" }),
  ).toBeInTheDocument();
});

it("keeps a failed preset save open and does not report success or overwrite stored configuration", async () => {
  const user = setup("/assistant?task=spread");
  await user.click(
    await screen.findByRole("button", { name: "保存新观察组合" }),
  );
  await user.type(screen.getByLabelText("价差组合名称"), "存储失败检查");
  const original = localStorage.getItem(workspaceConfigKey);
  const storage = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
  await user.click(
    screen.getByRole("button", { name: "保存观察组合", exact: true }),
  );
  expect(
    within(screen.getByRole("dialog")).getByRole("alert"),
  ).toHaveTextContent("保存失败");
  expect(screen.queryByText("观察组合已保存")).not.toBeInTheDocument();
  expect(localStorage.getItem(workspaceConfigKey)).toBe(original);
  storage.mockRestore();
});
it("keeps new queries isolated from late responses and recovers from access errors", async () => {
  const pending = [];
  const source = {
    ...mockFuturesData,
    query: vi.fn(
      (query, signal) =>
        new Promise((resolve, reject) =>
          pending.push({ query, signal, resolve, reject }),
        ),
    ),
  };
  const user = setup("/market/SHFE.cu2701", { futuresSource: source });
  await user.click(
    await screen.findByRole("button", { name: "会员排名", exact: true }),
  );
  await waitFor(() => expect(pending).toHaveLength(1));
  await user.click(
    screen.getByRole("button", { name: "空头排名", exact: true }),
  );
  await waitFor(() => expect(pending).toHaveLength(2));
  expect(pending[0].signal.aborted).toBe(true);
  await act(async () => pending[1].reject(new ReadFailure("FORBIDDEN")));
  expect(screen.getByRole("alert")).toHaveTextContent("没有访问权限");
  await user.click(screen.getByRole("button", { name: "重新获取" }));
  await act(async () =>
    pending[2].resolve(
      await mockFuturesData.query(
        pending[2].query,
        new AbortController().signal,
      ),
    ),
  );
  expect(
    await screen.findByRole("cell", { name: "7,800", exact: true }),
  ).toBeInTheDocument();
  await act(async () =>
    pending[0].resolve(
      await mockFuturesData.query(
        pending[0].query,
        new AbortController().signal,
      ),
    ),
  );
  expect(
    screen.queryByRole("cell", { name: "21,000", exact: true }),
  ).not.toBeInTheDocument();
});
it("calculates and swaps the spread, saves ordered legs, reloads the preset and passes fixed samples to research", async () => {
  const user = setup("/");
  await user.click(
    await screen.findByRole("button", { name: "期货研究", exact: true }),
  );
  await user.click(await screen.findByRole("button", { name: "计算价差" }));
  const result = await screen.findByLabelText("价差计算结果");
  const initialRows = within(result).getAllByRole("row");
  await user.click(within(result).getByRole("button", { name: "导出 JSON" }));
  const exportedSpread = JSON.parse(
    vi.mocked(downloadText).mock.calls.at(-1)[1],
  );
  expect(exportedSpread).toMatchObject({
    kind: "spread",
    formula: "A - B",
    query: { a: "SHFE.cu2701", b: "SHFE.cu2702" },
  });
  expect(exportedSpread.rows).toHaveLength(initialRows.length - 1);
  const value = Number(
    within(initialRows[1])
      .getAllByRole("cell")[3]
      .textContent.replaceAll(",", ""),
  );
  await user.click(screen.getByRole("button", { name: "互换 A/B" }));
  expect(screen.queryByLabelText("价差计算结果")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "计算价差" }));
  const reversed = await screen.findByLabelText("价差计算结果");
  expect(
    Number(
      within(within(reversed).getAllByRole("row")[1])
        .getAllByRole("cell")[3]
        .textContent.replaceAll(",", ""),
    ),
  ).toBe(-value);
  await user.click(screen.getByRole("button", { name: "保存新观察组合" }));
  await user.type(screen.getByLabelText("价差组合名称"), "铜跨期观察");
  await user.click(
    screen.getByRole("button", { name: "保存观察组合", exact: true }),
  );
  const saved = JSON.parse(localStorage.getItem(workspaceConfigKey)).sections
    .market.spreads[0];
  expect(saved).toMatchObject({
    name: "铜跨期观察",
    a: "SHFE.cu2702",
    b: "SHFE.cu2701",
    period: "日K",
    count: 20,
  });
  expect(localStorage.getItem(workspaceConfigKey)).not.toContain("candles");
  await user.click(screen.getByRole("button", { name: "互换 A/B" }));
  await user.click(screen.getByRole("button", { name: "加载观察组合" }));
  expect(screen.getByLabelText("价差 A 腿")).toHaveValue(saved.a);
  await user.click(screen.getByRole("button", { name: "计算价差" }));
  await user.click(await screen.findByRole("button", { name: "研究 A 腿" }));
  expect(await screen.findByLabelText("对话草稿")).toHaveValue(
    "查看 cu2702 − cu2701 价差中的 A 腿行情",
  );
  expect(screen.queryByLabelText("跨期价差研究")).not.toBeInTheDocument();
});
it("switches term price basis without mixing timestamps and exposes missing months", async () => {
  const user = setup("/assistant?task=term");
  await screen.findByRole("img", { name: "期限结构曲线" });
  const panel = within(screen.getByRole("region", { name: "期限结构研究" }));
  expect(panel.getByText("未取得价格")).toBeInTheDocument();
  expect(panel.getByText("时点不一致")).toBeInTheDocument();
  await user.click(panel.getByRole("button", { name: "导出 JSON" }));
  const exportedTerm = JSON.parse(vi.mocked(downloadText).mock.calls.at(-1)[1]);
  expect(exportedTerm.kind).toBe("term");
  expect(
    exportedTerm.rows.some(
      (row) => row.curvePrice === null && row.exclusionReason === "时点不一致",
    ),
  ).toBe(true);
  expect(panel.getAllByRole("row")[1]).toHaveTextContent("cu2701");
  await user.selectOptions(
    panel.getByLabelText("期限结构价格口径"),
    "settlement",
  );
  await waitFor(() =>
    expect(
      panel.getByRole("columnheader", { name: "结算价", exact: true }),
    ).toBeInTheDocument(),
  );
  await user.clear(panel.getByLabelText("期限结构交易日"));
  await user.type(panel.getByLabelText("期限结构交易日"), "2026-12-01");
  expect(await screen.findByText("数据尚未发布")).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "期限结构曲线" }),
  ).not.toBeInTheDocument();
});

it("defaults to supported settlement research and keeps latest snapshots unavailable", async () => {
  const source = {
    ...mockFuturesData,
    supportedTermBases: ["settlement"],
    queryDate: "2026-11-30",
    query: vi.fn(mockFuturesData.query),
  };
  setup("/assistant?task=term", { futuresSource: source });
  await screen.findByRole("columnheader", { name: "结算价", exact: true });
  expect(screen.getByLabelText("期限结构价格口径")).toHaveValue("settlement");
  expect(screen.getByRole("option", { name: "最新价快照" })).toBeDisabled();
  expect(source.query).toHaveBeenCalledWith(
    { kind: "term", product: "SHFE.cu", basis: "settlement", at: "2026-11-30" },
    expect.any(AbortSignal),
  );
});

it("reads and refreshes a current quote observation while showing individual source times", async () => {
  let revision = 0;
  const source = {
    ...mockFuturesData,
    supportedTermBases: ["last", "settlement"],
    liveTermSnapshots: true,
    query: vi.fn(async (query) => {
      revision++;
      return parseLiveTerm(
        {
          source: "TqSdk",
          universe: "current-catalog",
          observation: "local-latest-quotes",
          product: query.product,
          basis: "last",
          captured_at: "2026-11-30T15:00:00+08:00",
          max_quote_age_seconds: 30,
          future_tolerance_seconds: 5,
          catalog_version: "v1",
          quote_unit: {
            label: "元/吨",
            source_url: "https://www.shfe.com.cn/",
            published_on: "2023-03-29",
            reviewed_on: "2026-12-02",
          },
          rows: [
            {
              symbol: "SHFE.cu2701",
              expiry: "2027-01-15",
              price: 81000 + revision,
              quote_at: "2026-11-30T14:59:59+08:00",
              state: "ready",
              error_code: null,
            },
            {
              symbol: "SHFE.cu2702",
              expiry: "2027-02-15",
              price: 81200,
              quote_at: "2026-11-30T14:59:58+08:00",
              state: "ready",
              error_code: null,
            },
            {
              symbol: "SHFE.cu2703",
              expiry: "2027-03-15",
              price: 81500,
              quote_at: "2026-11-30T14:50:00+08:00",
              state: "stale",
              error_code: null,
            },
          ],
        },
        query,
      );
    }),
  };
  const user = setup("/assistant?task=term", { futuresSource: source });
  await screen.findByRole("img", { name: "期限结构曲线" });
  expect(screen.getByRole("option", { name: "当前快照" })).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "报价更新时间" }),
  ).toBeInTheDocument();
  expect(screen.getByText("报价已过期")).toBeInTheDocument();
  expect(
    screen.getByRole("cell", { name: "81,500", exact: true }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "刷新快照" }));
  expect(
    await screen.findByRole("cell", { name: "81,002", exact: true }),
  ).toBeInTheDocument();
  expect(source.query).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole("button", { name: "导出 JSON" }));
  const exported = JSON.parse(vi.mocked(downloadText).mock.calls.at(-1)[1]);
  expect(exported.observedAt).toBe("2026-11-30T15:00:00+08:00");
  expect(exported.rows[0].price).toBe(81002);
  expect(exported.rows[2]).toMatchObject({
    price: 81500,
    curvePrice: null,
    exclusionReason: "报价已过期",
  });
  expect(source.query).toHaveBeenCalledTimes(2);
});
