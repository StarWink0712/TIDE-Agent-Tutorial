import { expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";
import { selectionFromBrush } from "../features/charts/model/selection";
import { deferred } from "../mocks/connectionScenarios";
import { alignMarketSeries } from "../features/market/model/seriesAnalysis";
import { ReadFailure } from "../shared/lib/readResource";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ model, selecting, onRangeSelected }) => (
    <div role="img" aria-label="测试行情图">
      {selecting && (
        <button
          onClick={() =>
            onRangeSelected(selectionFromBrush(model.times, [10, 30]))
          }
        >
          模拟拖选区间
        </button>
      )}
    </div>
  ),
}));
function setup(path = "/") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const quotes = () => within(screen.getByRole("region", { name: "市场报价表" }));

it("uses the digest query state rather than waiting for a quote subscription", async () => {
  const pending = deferred();
  const analysisLoader = vi.fn(() => pending.promise);
  render(
    <MemoryRouter initialEntries={["/assistant?task=digest"]}>
      <App
        marketInitial={{
          data: mockMarketData,
          updatedAt: null,
          freshness: "waiting",
          partial: true,
        }}
        analysisLoader={analysisLoader}
      />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "生成摘要" }));
  expect(screen.getByRole("button", { name: "读取中" })).toBeDisabled();
  const [contracts, period, count] = analysisLoader.mock.calls[0];
  await act(async () =>
    pending.resolve(
      alignMarketSeries(mockMarketData, contracts, period, count),
    ),
  );
  expect(await screen.findByLabelText("自选摘要结果")).toHaveTextContent(
    "共同 20 根日K",
  );
  const research = within(screen.getByRole("region", { name: "行情研究工具" }));
  expect(research.queryByText("已连接，等待首批数据")).not.toBeInTheDocument();
  expect(research.queryByText("部分数据缺失")).not.toBeInTheDocument();
  analysisLoader.mockRejectedValueOnce(new Error("研究查询失败"));
  await user.click(screen.getByRole("button", { name: "刷新摘要" }));
  expect(await research.findByRole("alert")).toHaveTextContent("研究查询失败");
});

it("keeps catalog loading and connection errors visible in research tools", async () => {
  const catalog = deferred();
  render(
    <MemoryRouter initialEntries={["/assistant?task=digest"]}>
      <App marketInitial={null} marketLoader={() => catalog.promise} />
    </MemoryRouter>,
  );
  const research = within(
    await screen.findByRole("region", { name: "行情研究工具" }),
  );
  expect(research.getByRole("status")).toHaveTextContent("正在加载");
  expect(
    research.queryByRole("button", { name: "生成摘要" }),
  ).not.toBeInTheDocument();
  await act(async () => catalog.reject(new ReadFailure("AUTH_REQUIRED")));
  expect(await research.findByRole("alert")).toHaveTextContent("认证失败");
  expect(
    research.getByRole("button", { name: "连接设置" }),
  ).toBeInTheDocument();
});

it("previews editable natural-language conditions before applying, and rejects unsupported input", async () => {
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "智能筛选" }));
  const input = await screen.findByRole("textbox", { name: "描述筛选条件" });
  const before = quotes().getAllByRole("row").length;
  await user.type(input, "自选里今天上涨且持仓增加的合约");
  await user.click(screen.getByRole("button", { name: "解析条件" }));
  expect(quotes().getAllByRole("row")).toHaveLength(before);
  await user.selectOptions(
    screen.getByRole("combobox", { name: "持仓方向" }),
    "any",
  );
  await user.click(screen.getByRole("button", { name: "应用到报价表" }));
  const expected = mockMarketData.contracts.filter(
    (item) =>
      item.isMain &&
      mockMarketData.initialFavorites.includes(item.id) &&
      item.change > 0,
  );
  expect(quotes().getAllByRole("row")).toHaveLength(expected.length + 1);
  expect(
    screen.queryByRole("textbox", { name: "描述筛选条件" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "智能筛选" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(screen.getByRole("button", { name: "智能筛选" })).toHaveFocus();
  expect(screen.getByLabelText("已应用量价条件")).toHaveTextContent("报价上涨");
  await user.click(screen.getByRole("button", { name: "智能筛选" }));
  await user.type(
    screen.getByRole("textbox", { name: "描述筛选条件" }),
    "不要上涨的合约",
  );
  await user.click(screen.getByRole("button", { name: "解析条件" }));
  expect(screen.getByRole("alert")).toHaveTextContent("无法完整识别");
  expect(
    screen.queryByRole("button", { name: "应用到报价表" }),
  ).not.toBeInTheDocument();
  expect(quotes().getAllByRole("row")).toHaveLength(expected.length + 1);
  await user.click(screen.getByRole("button", { name: "重置筛选" }));
  expect(quotes().getAllByRole("row")).toHaveLength(before);
});

it("keeps comparison selection across filters, limits it to four and opens the aligned result", async () => {
  const user = setup();
  await user.click(
    await screen.findByRole("checkbox", { name: "加入对比 沪铜 cu2701" }),
  );
  expect(screen.getByRole("button", { name: "对比分析" })).toBeDisabled();
  await user.click(
    screen.getByRole("checkbox", { name: "加入对比 沪金 au2702" }),
  );
  await user.click(
    screen.getByRole("checkbox", { name: "加入对比 原油 sc2701" }),
  );
  await user.click(
    screen.getByRole("checkbox", { name: "加入对比 螺纹钢 rb2701" }),
  );
  expect(
    screen.getByRole("checkbox", { name: "加入对比 豆粕 m2701" }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole("button", { name: "主力连续", exact: true }),
  );
  expect(screen.getByLabelText("已选对比合约")).toHaveTextContent("cu2701");
  await user.click(screen.getByRole("button", { name: "对比分析" }));
  const dialog = within(screen.getByRole("dialog", { name: "多合约对比" }));
  await user.selectOptions(
    dialog.getByRole("combobox", { name: "对比样本范围" }),
    "60",
  );
  await user.click(dialog.getByRole("button", { name: "生成对比" }));
  expect(dialog.getByLabelText("合约对比结果")).toHaveTextContent(
    "共同 60 根样本",
  );
  expect(dialog.getAllByRole("row")).toHaveLength(5);
  await user.click(
    dialog.getByRole("button", { name: "研究对比合约 沪铜 cu2701" }),
  );
  expect(await screen.findByLabelText("本次分析范围")).toHaveTextContent(
    "60 根样本",
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("updates the watchlist digest baseline and invalidates it when favorites change", async () => {
  const user = setup();
  await user.click(
    await screen.findByRole("button", { name: "自选摘要", exact: true }),
  );
  await user.click(await screen.findByRole("button", { name: "生成摘要" }));
  expect(screen.getByLabelText("自选摘要结果")).toHaveTextContent(
    "共同 20 根日K",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "摘要时间范围" }),
    "5",
  );
  expect(screen.queryByLabelText("自选摘要结果")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "生成摘要" }));
  expect(screen.getByLabelText("自选摘要结果")).toHaveTextContent(
    "共同 5 根日K",
  );
  await user.click(screen.getByRole("button", { name: "关闭自选摘要" }));
  await user.click(
    screen.getByRole("button", { name: "取消关注 沪铜 cu2701", exact: true }),
  );
  await user.click(
    screen.getByRole("button", { name: "自选摘要", exact: true }),
  );
  expect(screen.queryByLabelText("自选摘要结果")).not.toBeInTheDocument();
  expect(
    screen.getByText("自选列表已变化，请重新生成摘要。"),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "生成摘要" }));
  await user.click(screen.getAllByRole("button", { name: /^研究自选变化/ })[0]);
  expect(await screen.findByLabelText("本次分析范围")).toHaveTextContent(
    "5 根样本",
  );
});

it("keeps the workbench compact and transfers the existing digest to the assistant", async () => {
  const user = setup();
  await screen.findByRole("button", { name: "智能筛选" });
  expect(
    screen.queryByRole("textbox", { name: "描述筛选条件" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "生成摘要" }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "自选摘要", exact: true }),
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "摘要时间范围" }),
    "5",
  );
  await user.click(screen.getByRole("button", { name: "生成摘要" }));
  const result = screen.getByLabelText("自选摘要结果").textContent;
  await user.click(screen.getByRole("button", { name: "关闭自选摘要" }));
  await user.click(
    screen.getByRole("button", { name: "自选摘要", exact: true }),
  );
  expect(screen.getByLabelText("自选摘要结果").textContent).toBe(result);
  await user.click(screen.getByRole("button", { name: "在助手中继续研究" }));
  await screen.findByRole("region", { name: "行情研究工具" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("自选摘要结果").textContent).toBe(result);
  await user.click(screen.getAllByRole("button", { name: /^研究自选变化/ })[0]);
  expect(
    await screen.findByRole("region", { name: "对话内容" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("5 根样本");
  expect(
    screen.queryByRole("region", { name: "行情研究工具" }),
  ).not.toBeInTheDocument();
});

it("applies a filter from the assistant to the workbench with removable condition chips", async () => {
  const user = setup("/assistant");
  await user.click(
    await screen.findByRole("button", { name: "筛选合约", exact: true }),
  );
  await user.type(
    await screen.findByRole("textbox", { name: "描述筛选条件" }),
    "自选里今天上涨且持仓增加的合约",
  );
  await user.click(screen.getByRole("button", { name: "解析条件" }));
  await user.click(screen.getByRole("button", { name: "应用到报价表" }));
  await screen.findByRole("region", { name: "市场报价表" });
  expect(quotes().getAllByRole("row")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "移除条件 日增仓 > 0" }));
  expect(screen.getByLabelText("已应用量价条件")).toHaveTextContent("报价上涨");
  expect(quotes().getAllByRole("row")).toHaveLength(6);
  await user.click(screen.getByRole("button", { name: "清除量价条件" }));
  expect(screen.queryByLabelText("已应用量价条件")).not.toBeInTheDocument();
  expect(quotes().getAllByRole("row")).toHaveLength(9);
});

it("compares contracts inside the assistant and shares selection with the quote table", async () => {
  const user = setup("/assistant?task=compare");
  const search = await screen.findByRole("textbox", { name: "搜索对比合约" });
  await user.type(search, "cu2701");
  await user.click(screen.getByRole("checkbox", { name: "对比 沪铜 cu2701" }));
  await user.clear(search);
  await user.type(search, "au2702");
  await user.click(screen.getByRole("checkbox", { name: "对比 沪金 au2702" }));
  await user.click(screen.getByRole("button", { name: "生成对比" }));
  expect(screen.getByLabelText("合约对比结果")).toHaveTextContent(
    "共同 20 根样本",
  );
  await user.click(screen.getByRole("button", { name: "返回工作台" }));
  expect(
    await screen.findByRole("checkbox", { name: "加入对比 沪铜 cu2701" }),
  ).toBeChecked();
  expect(
    screen.getByRole("checkbox", { name: "加入对比 沪金 au2702" }),
  ).toBeChecked();
});

it("passes an arbitrary chart selection and question into a fixed research snapshot", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", { name: "选区提问", exact: true }),
  );
  expect(screen.getByRole("button", { name: "带选区分析" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "模拟拖选区间" }));
  expect(
    screen.getByRole("region", { name: "图表选区提问" }),
  ).toHaveTextContent("21 根样本");
  await user.type(
    screen.getByRole("textbox", { name: "选区问题" }),
    "这段成交与持仓有什么变化？",
  );
  await user.click(screen.getByRole("button", { name: "带选区分析" }));
  expect(screen.getByLabelText("本次分析范围")).toHaveTextContent("21 根样本");
  expect(screen.getByText("这段成交与持仓有什么变化？")).toBeInTheDocument();
  expect(
    screen.queryByRole("combobox", { name: "分析样本范围" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "生成统计分析" }));
  await user.click(screen.getByRole("button", { name: "展开研究" }));
  expect(await screen.findByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "这段成交与持仓有什么变化？",
  );
});

it("clears a pending chart selection when its contract or period changes", async () => {
  const user = setup("/market/SHFE.cu2701");
  await user.click(
    await screen.findByRole("button", { name: "选区提问", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "模拟拖选区间" }));
  await user.click(screen.getByRole("button", { name: "15分钟", exact: true }));
  expect(
    screen.queryByRole("region", { name: "图表选区提问" }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "选区提问", exact: true }),
  );
  expect(screen.getByRole("button", { name: "带选区分析" })).toBeDisabled();
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  expect(
    screen.queryByRole("region", { name: "图表选区提问" }),
  ).not.toBeInTheDocument();
});
