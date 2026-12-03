export const watchboardResearchTask = {
  id: "watchboard",
  title: "自选看板",
  description: "组合报价与走势，跟踪主力或固定月份",
  icon: "grid",
};
export const marketResearchTasks = [
  {
    id: "filter",
    title: "筛选合约",
    description: "描述量价条件，确认后应用到工作台",
    icon: "sliders",
  },
  {
    id: "digest",
    title: "自选摘要",
    description: "查看关注合约在同一区间内的变化",
    icon: "star",
  },
  {
    id: "compare",
    title: "合约对比",
    description: "选择 2 至 4 个合约，对齐时间后比较",
    icon: "chart",
  },
  {
    id: "spread",
    title: "跨期价差",
    description: "同品种月份合约的 A − B 价差",
    icon: "chart",
  },
  {
    id: "term",
    title: "期限结构",
    description: "在同一时点比较不同到期月份",
    icon: "layers",
  },
];
import { tqsdkResearchTasks } from "./tqsdkResearchTasks";

export const researchTaskGroups = [
  "行情与数据",
  "策略与回测",
  "账户与执行",
  "开发与排障",
];
export const allResearchTasks = [
  ...[watchboardResearchTask, ...marketResearchTasks].map((task) => ({
    ...task,
    group: "行情与数据",
  })),
  ...tqsdkResearchTasks,
];
