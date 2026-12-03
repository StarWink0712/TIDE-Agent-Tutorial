import { formatPrice } from "../../../shared/lib/format.js";
import { summarizeResearch, type ResearchSource } from "./research";

export const statisticalResearchSource: ResearchSource = {
  info: { id: "tide-statistics", label: "TqSdk 行情统计", isSample: false },
  analyze(context) {
    const stats = summarizeResearch(context);
    const number = (value: number) =>
      formatPrice(value, context.contract.decimals);
    const percentage =
      stats.changePercent === null
        ? "不可计算"
        : `${stats.changePercent > 0 ? "+" : ""}${stats.changePercent.toFixed(2)}%`;
    const range = { startTime: stats.first.time, endTime: stats.last.time };
    return {
      summary: `这 ${context.candles.length} 根${context.period}样本中，首尾收盘价从 ${number(stats.first.close)} 变为 ${number(stats.last.close)}，区间变化 ${percentage}。`,
      metrics: [
        { label: "首尾收盘变化", value: percentage },
        {
          label: "首尾持仓变化",
          value: `${stats.positionChange > 0 ? "+" : ""}${formatPrice(stats.positionChange)} 手`,
        },
      ],
      evidence: [
        {
          id: "price",
          title: "价格区间",
          detail: `样本内最低 ${number(stats.low)}，最高 ${number(stats.high)} ${context.contract.unit}。阴影覆盖本次分析的完整区间。`,
          ...range,
        },
        {
          id: "participation",
          title: "成交与持仓",
          detail: `区间成交量合计 ${formatPrice(stats.volume)} 手；持仓量从 ${formatPrice(stats.first.openInterest)} 变为 ${formatPrice(stats.last.openInterest)} 手。成交量是逐根求和，持仓量是首尾差。`,
          ...range,
        },
      ],
      missing:
        context.contract.kind === "continuous"
          ? "主连包含换月影响，不等同于单一可交易合约。尚无新闻、供需和换月调整资料，不能据此判断价格变化原因。"
          : "尚无新闻、供需和交易者方向数据，不能仅凭量价与持仓变化判断涨跌原因或多空意图。",
    };
  },
  followUp(context, question) {
    const stats = summarizeResearch(context);
    if (question === "calculation") {
      return `采用（末根收盘价 ÷ 首根收盘价 − 1）× 100%。本次使用 ${stats.first.close} 和 ${stats.last.close}，不是行情列表中相对昨结算价的涨跌幅。首根收盘价为 0 时不计算百分比。`;
    }
    if (question === "participation") {
      return `这段样本累计成交 ${formatPrice(stats.volume)} 手，首尾持仓变化 ${formatPrice(stats.positionChange)} 手。成交量代表区间交易活动，持仓量代表未平仓合约数量；这些数值不能单独识别是哪一方主动开仓。`;
    }
    return this.analyze(context).missing;
  },
};
