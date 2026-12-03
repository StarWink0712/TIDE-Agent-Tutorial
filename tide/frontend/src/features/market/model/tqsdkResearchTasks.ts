export interface TqSdkResearchTask {
  id: string;
  title: string;
  description: string;
  icon: string;
  group: string;
  output: "Python 脚本" | "接口说明" | "排障报告" | "CSV 数据" | "回测报告";
  subject: string;
  placeholder: string;
  references: string[];
  instruction: string;
}

export const tqsdkResearchTasks: TqSdkResearchTask[] = [
  {
    id: "market-data",
    title: "行情与 K 线",
    group: "行情与数据",
    icon: "chart",
    description: "实时报价、Tick、多周期 K 线与订阅管理",
    output: "Python 脚本",
    subject: "品种与数据",
    placeholder: "品种或合约、K 线周期、需要的报价字段",
    references: ["market-data.md", "wait-update-and-update-loop.md"],
    instruction:
      "编写行情取数脚本，订阅复用，使用 wait_update 和 is_changing 推进更新，处理数据就绪与时间单位。需要图表展示时可使用内容工作区支持的看板。",
  },
  {
    id: "contract-discovery",
    title: "合约与期权检索",
    group: "行情与数据",
    icon: "search",
    description: "品种、主力映射、期权标的与合约元信息",
    output: "Python 脚本",
    subject: "检索范围",
    placeholder: "交易所、品种、期货或期权、到期范围",
    references: ["market-data.md", "object-fields.md"],
    instruction:
      "使用合约发现与元信息接口查询，区分主连与可交易合约，期权需列出标的与可获得的合约属性。先核实接口与字段，不从列表顺序推断主力。",
  },
  {
    id: "data-download",
    title: "下载研究数据",
    group: "行情与数据",
    icon: "download",
    description: "导出历史 K 线 CSV 与数据来源记录",
    output: "CSV 数据",
    subject: "下载范围",
    placeholder: "合约、起止日期、数据周期、导出字段",
    references: ["market-data.md"],
    instruction:
      "使用 download_research_data 导出 K 线 CSV 和来源记录，明确日期、时区、周期、覆盖范围和数据权限。先查询合约目录。Tick 导出尚未接入，仅在用户要求时提供 DataDownloader 脚本，不伪称已经执行。",
  },
  {
    id: "fundamentals",
    title: "基本面研究",
    group: "行情与数据",
    icon: "book",
    description: "仓单、持仓排名、交割与现货数据的取数分析",
    output: "Python 脚本",
    subject: "研究主题",
    placeholder: "品种、日期范围、仓单或持仓排名等研究指标",
    references: ["example-map.md"],
    instruction:
      "围绕仓单、持仓排名、交割、现货价格设计研究脚本。根据官方文档核实对应接口、权限、数据单位和发布时间；技能参考不包含具体接口时说明待核实项，不编造方法或结果。",
  },
  {
    id: "strategy",
    title: "规则转策略",
    group: "策略与回测",
    icon: "sliders",
    description: "把开平仓、仓位与止损规则写成策略代码",
    output: "Python 脚本",
    subject: "策略规则",
    placeholder: "品种与周期、入场条件、离场条件、仓位和止损",
    references: [
      "order-functions-and-position-tools.md",
      "wait-update-and-update-loop.md",
      "example-map.md",
    ],
    instruction:
      "把规则转换成可读的 TqSdk 策略。核对闭合 K 线信号和未来数据，使用一致的持仓控制方式。缺失的关键策略参数先询问，不擅自决定。",
  },
  {
    id: "backtest",
    title: "策略回测",
    group: "策略与回测",
    icon: "chart",
    description: "历史数据离线回测，保存脚本、日志与绩效结果",
    output: "回测报告",
    subject: "回测要求",
    placeholder: "策略名称或规则、历史合约、起止日期、初始资金",
    references: ["simulation-and-backtest.md", "example-map.md"],
    instruction:
      "先核实策略、初始资金、历史范围、手续费、滑点和成交时点；缺少关键条件时先询问。用 download_research_data 获取真实数据，write_workspace_file 保存离线回测脚本，再用 run_research_script 执行并保存权益、成交和绩效文件。不得使用未来数据。容器不支持在线 TqApi/TqBacktest；用户明确要求 TqBacktest 时只生成代码并说明尚未执行。",
  },
  {
    id: "simulation",
    title: "模拟交易脚本",
    group: "策略与回测",
    icon: "layers",
    description: "本地模拟、快期模拟及股票模拟的程序配置",
    output: "Python 脚本",
    subject: "模拟方案",
    placeholder: "模拟账户类型、交易品种、初始资金或策略",
    references: ["account-type-matrix.md", "simulation-and-backtest.md"],
    instruction:
      "按用户指定的 TqSim、TqKq、TqSimStock 或 TqKqStock 模式编写程序，解释资金、成交和会话存续差异，不混用期货和股票下单参数。",
  },
  {
    id: "account-data",
    title: "账户与持仓",
    group: "账户与执行",
    icon: "wallet",
    description: "账户选择、资金、持仓、委托、成交与多账户读取",
    output: "Python 脚本",
    subject: "账户与查询",
    placeholder: "账户类型、需要查询的资金或交易记录、统计范围",
    references: [
      "account-type-matrix.md",
      "accounts-and-trading.md",
      "object-fields.md",
    ],
    instruction:
      "生成只读账户查询程序，区分 TqAuth 与交易账户，多账户明确 account 参数，列出资金、持仓、委托和成交的所需字段。",
  },
  {
    id: "order-tools",
    title: "下单与目标持仓",
    group: "账户与执行",
    icon: "sliders",
    description: "报撤单、TargetPosTask、调度执行与最小开仓手数",
    output: "Python 脚本",
    subject: "执行规则",
    placeholder: "账户模式、合约、目标仓位或调度规则",
    references: [
      "order-functions-and-position-tools.md",
      "accounts-and-trading.md",
    ],
    instruction:
      "编写报撤单或目标持仓控制代码，覆盖 TargetPosTask、TargetPosScheduler、Twap 中适用的能力，核对最小开仓手数、平今平昨与成交状态。不要混用同账户同合约的持仓控制方式。",
  },
  {
    id: "risk-scenario",
    title: "保证金与风险试算",
    group: "账户与执行",
    icon: "sliders",
    description: "TqScenario 情景、保证金、权益与风险度计算",
    output: "Python 脚本",
    subject: "试算条件",
    placeholder: "期货合约、持仓手数、账户权益、拟调整仓位",
    references: ["scenario-and-margin.md"],
    instruction:
      "生成 TqScenario 期货快照试算代码，显式传入权益，说明保证金来源，比较调整前后的保证金、风险度和权益变化。",
  },
  {
    id: "api-reference",
    title: "接口与字段说明",
    group: "开发与排障",
    icon: "book",
    description: "API 参数、数据对象、字段语义与官方示例",
    output: "接口说明",
    subject: "接口或字段",
    placeholder: "TqApi 方法、Quote / Position / Order 字段或具体问题",
    references: ["object-fields.md", "example-map.md"],
    instruction:
      "解释指定接口的签名、参数、返回对象、更新语义和字段含义，提供最小调用示例及官方出处。",
  },
  {
    id: "update-loop",
    title: "更新循环与异步",
    group: "开发与排障",
    icon: "layers",
    description: "wait_update、变化检测、超时与异步通知",
    output: "接口说明",
    subject: "更新问题",
    placeholder: "更新循环、is_changing、异步任务或超时场景",
    references: ["wait-update-and-update-loop.md"],
    instruction:
      "解释或修订 wait_update、is_changing 与异步通知，区分引用更新和快照，避免重复订阅、阻塞和用 sleep 等待数据。",
  },
  {
    id: "environment",
    title: "环境与安装",
    group: "开发与排障",
    icon: "settings",
    description: "Python 解释器、TqSdk 安装、依赖与认证配置",
    output: "排障报告",
    subject: "运行环境",
    placeholder: "操作系统、Python 与 TqSdk 版本、安装或导入问题",
    references: ["environment-setup.md", "example-map.md"],
    instruction:
      "提供环境检查步骤，可参考 scripts/check_environment.py，使用项目解释器核实安装与导入，保留已有可用版本，区分依赖错误与认证错误。",
  },
  {
    id: "troubleshoot",
    title: "策略问题排查",
    group: "开发与排障",
    icon: "search",
    description: "定位报错、数据未更新、信号偏差与订单状态问题",
    output: "排障报告",
    subject: "问题现象",
    placeholder: "完整错误信息、预期行为、实际行为与发生条件",
    references: [
      "error-faq.md",
      "wait-update-and-update-loop.md",
      "example-map.md",
    ],
    instruction:
      "结合用户代码与错误定位原因，给出最小修改及验证步骤。区分行情、权限、回测时间线和订单状态问题，不把超时当成成功或撤单。",
  },
];

export function buildTqSdkResearchPrompt(
  task: TqSdkResearchTask,
  subject: string,
  details: string,
) {
  return [
    `请使用 TqSdk Skill 完成「${task.title}」。`,
    `${task.subject}：${subject.trim()}`,
    details.trim() ? `补充要求或代码：\n${details.trim()}` : "",
    `按需阅读：${task.references.map((file) => `references/${file}`).join("、")}。`,
    task.instruction,
    ["data-download", "backtest"].includes(task.id)
      ? `交付${task.output}及可下载文件。通过现有工具导出数据、使用随应用安装的 Python 执行研究；工具不可用则说明具体原因。没有运行结果时不得编造，不发送交易指令。`
      : `交付${task.output}，代码可发布到内容工作区，并给出依赖和运行步骤。当前任务为分析与代码编写，不执行 Python、下载数据或发送交易指令；没有运行结果时不得编造。凭据使用环境变量或隐藏输入。`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
