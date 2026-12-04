<div align="center">

# TIDE

[界面预览](#界面预览) · [快速开始](#快速开始) · [配置](#配置) · [技术栈](#技术栈)

</div>

TIDE 是一个在本地运行的期货行情与 Agent 研究项目。登录快期账号即可接入行情，交易部分计划支持模拟交易，以及绑定实盘账户后的实盘交易。它把合约检索、实时行情、K 线和技术指标，与 AI 对话、研究工具、Skill 和记忆管理放在同一个工作区。你可以一边看盘一边提问，让 Agent 调用数据、执行 Python 分析，并把看板、报告和代码展示在对话旁边。

![TIDE Agent 助手：示例对话与右侧行情看板](assets/screenshots/agent-workspace.jpg)

## 功能

| 行情与图表 | AI 与研究 |
| --- | --- |
| 全局快速跳转、合约检索、自选分组、实时报价与盘口 | 多厂商模型、流式对话、任务排队与停止 |
| 分钟到年线、技术指标、画线与多图布局 | 自选摘要、合约对比、跨期价差与期限结构 |
| 价格提醒、历史区间与数据导出 | 多选合约建看板、带入提问草稿，查看报告和代码 |
| 浅色 / 深色主题、可调整的工作区 | Skill 导入、长期记忆、联网与文件工具 |

按 `⌘K`（Windows / Linux 为 `Ctrl+K`）搜索合约、研究工具或页面。行情表中勾选合约后，可直接建看板或点击“问助手”生成提问草稿，由你确认发送。对话采用圆角消息框，执行记录在运行时展开、完成后折叠，右侧保留看板与报告。

## 界面预览

以下截图来自开发预览，使用样例行情与任务。

### 合约看盘

紧凑行情条、合约摘要、K 线、自选和盘口放在同一工作区；研究面板可独立展开，支持浅色与深色主题。

![TIDE 深色合约看盘：K 线、技术指标、自选和盘口](assets/screenshots/contract-chart.jpg)

### 行情工作台

按交易所、品种和合约类型筛选行情，查看涨跌分布；勾选合约后，可对比分析、创建看板或带入助手提问。

![TIDE 浅色行情工作台：合约筛选、报价与自选](assets/screenshots/market-overview.jpg)

### 研究工具

左侧搜索和选择研究工具，右侧查看自选摘要、合约对比或价差结果；也可以在对话中通过 `/` 选择研究能力。

![TIDE 研究工具：自选摘要和研究任务目录](assets/screenshots/research-tools.jpg)

## 快速开始

准备 [uv](https://docs.astral.sh/uv/getting-started/installation/) 和 [Node.js 24 LTS](https://nodejs.org/)（24.15.0 或更高的 24.x 版本），在项目根目录执行：

```bash
uv run --no-project --python 3.12 scripts/setup.py
uv run --project business-service --no-sync tide start
```

启动后自动打开浏览器，地址为 `http://127.0.0.1:8765`。

## 配置

| 配置位置 | 填写内容 |
| --- | --- |
| 设置 → 数据连接 | 快期账户，用于连接行情服务 |
| 设置 → 模型服务 | 模型厂商、接口地址、模型 ID 和 API Key |
| 设置 → 通用工具 | 联网搜索、网页阅读和 Python 执行选项 |

Python 和常用分析库由安装脚本自动配置，在通用工具中启用即可。

## 技术栈

| 模块 | 技术栈 |
| --- | --- |
| [前端](frontend/README.md) | React · TypeScript · Vite · ECharts · Streamdown |
| [业务后端](business-service/README.md) | Python · FastAPI · TqSdk · SQLite |
| [Agent 服务](agent-service/README.md) | Deep Agents · LangGraph · FastAPI · SQLite |

### 技术架构

业务后端与 Agent 分别运行在独立进程和 Python 环境中，由 `tide start` 统一启动。浏览器只访问业务后端提供的本地入口；Agent 通过业务 API 取得行情，不直接读写业务数据库。

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"sans-serif","fontSize":"14px","lineColor":"#8B9BA4","textColor":"#293F49","edgeLabelBackground":"#FFFFFF","clusterBkg":"#F7F9FA","clusterBorder":"#D8E1E6"},"flowchart":{"curve":"basis","nodeSpacing":24,"rankSpacing":40}}}%%
flowchart TB
    WEB["Web 前端 · React / TypeScript"]

    subgraph BUSINESS["业务后端 · FastAPI"]
        ENTRY["统一 Web 入口<br/>静态页面 · 本地会话 · Agent 请求转发"]
        BIZ["业务模块<br/>合约 · 行情 · 历史 · 指标研究<br/>工作区配置 · 价格提醒"]
        SDK["TqSdk 适配层<br/>快期认证 · 行情订阅 · 数据快照"]
        BDB[("business.db<br/>自选 · 图表配置 · 提醒")]
        ENTRY --> BIZ --> SDK
        BIZ -->|"保存配置与提醒"| BDB
    end

    subgraph AGENT["Agent 服务 · FastAPI"]
        TASK["对话与任务管理<br/>排队 · 停止 · 事件流 · 历史记录"]
        CORE["Deep Agents / LangGraph<br/>Agent 执行基座"]
        CONTEXT["上下文管理<br/>消息历史 · 压缩 · 检查点"]
        MEMORY["长期记忆管理<br/>偏好保存 · 读取 · 编辑与清除"]
        SKILL["Skill 管理<br/>创建与导入 · 版本 · 按需加载"]
        TOOLS["工具管理<br/>注册 · 启停 · 参数校验<br/>权限与调用记录"]
        CONTENT["研究内容管理<br/>看板 · 报告 · 代码 · 版本"]
        ADB[("agent.db<br/>对话 · 任务 · 检查点<br/>模型与工具配置 · 内容版本")]
        FILES[("本地文件<br/>长期记忆 · Skill 包<br/>对话文件 · 研究产物")]

        TASK --> CORE
        CORE --> CONTEXT & MEMORY & SKILL & TOOLS & CONTENT
        TASK & CONTEXT & CONTENT --> ADB
        MEMORY & SKILL --> FILES
    end

    PY["本机 Python 执行器<br/>分析计算 · 超时与取消 · 结果收集"]
    GENERAL["通用工具<br/>联网搜索 · 网页阅读<br/>文件解析 · 计算"]
    DATA["外部行情服务"]
    MODEL["模型厂商 API"]
    KEYS[("系统凭证库<br/>快期凭证 · API Key")]
    MCP["外部 MCP 工具<br/>后续接入"]

    WEB <-->|"HTTP / WebSocket / SSE"| ENTRY
    ENTRY <-->|"内部请求 / 结果事件流"| TASK
    TOOLS -->|"业务研究 API"| BIZ
    TOOLS --> GENERAL & PY
    PY --> FILES
    MCP -.-> TOOLS
    SDK <--> DATA
    CORE <-->|"模型适配层"| MODEL
    SDK & TASK --> KEYS

    classDef business fill:#EBF1F5,stroke:#9BB0BF,color:#294557,stroke-width:1px;
    classDef agent fill:#EAF3EF,stroke:#99B7AA,color:#2B4D40,stroke-width:1px;
    classDef core fill:#355E50,stroke:#355E50,color:#FFFFFF,stroke-width:1px;
    classDef storage fill:#F3F4F4,stroke:#B4BFC3,color:#4A5D65,stroke-width:1px;
    classDef external fill:#FAFBFB,stroke:#BAC5CB,color:#50616A,stroke-width:1px;
    class WEB,ENTRY,BIZ,SDK business;
    class TASK,CONTEXT,MEMORY,SKILL,TOOLS,CONTENT,PY,GENERAL agent;
    class CORE core;
    class BDB,ADB,FILES,KEYS storage;
    class DATA,MODEL,MCP external;
    style BUSINESS fill:#F7FAFC,stroke:#CBD8E1,color:#294557
    style AGENT fill:#F6FAF8,stroke:#CDDDD4,color:#2B4D40
```

### 核心技术点

**实时行情与前端数据流。**普通查询和配置使用 HTTP，行情通过 WebSocket 推送，Agent 回复通过 SSE 逐步返回。TqSdk 实例由专属工作线程持有，将原地更新的数据转换成明确的快照，再交给接口和前端。前端按业务模块组织，通过数据适配层连接服务，ECharts 负责图表，Streamdown 负责流式 Markdown 展示。

**Agent 基座与模型适配。**Deep Agents / LangGraph 提供模型与工具交替执行的循环、上下文压缩和检查点。TIDE 在其上实现模型配置、业务工具、任务管理和界面事件转换，而不是重新编写一套 Agent 框架。模型适配层支持 OpenAI 兼容、Anthropic 和 Gemini 协议，将厂商差异与业务逻辑分开。

**工具与 Skill 的分工。**工具是可执行的接口，负责查询行情、读取网页、解析文件或运行分析；Skill 是任务说明及配套资料，指导 Agent 如何组合工具完成研究。工具参数通过类型契约校验，启停状态和调用结果由应用管理；Skill 保留完整目录与版本，按当前任务的选择加载。增加研究能力时，可以先实现业务 API，再包装为 Agent 工具，并用 Skill 描述使用方法。

**上下文、检查点与长期记忆。**消息历史用于理解当前对话，上下文压缩用于控制模型输入长度，检查点用于保存执行状态。长期记忆另存为可查看、编辑的 `AGENTS.md` 文件，保存用户要求记住的偏好。它们解决的是不同问题：保存聊天记录，并不等于已经设计好跨对话记忆。

**任务队列与流式状态。**同一对话的任务串行执行，不同对话可以独立运行。队列持久化到 SQLite，提交时固定模型、Skill 和研究上下文；任务 ID 用于避免重复提交，事件序号用于断线续读。停止和失败会暂停后续队列，重启后保留记录并标记中断任务，不自动重放。前端需要区分发送中、执行中、停止中和终态，而不是只显示一个加载动画。

**研究内容与 Python 执行。**看板、报告和代码采用结构化内容契约，保存独立版本，由右侧内容面板渲染。Python 研究在本机子进程运行，读取当前对话文件的临时副本，执行后收集日志与结果文件，并处理超时、取消和进程清理。这里既涉及模型工具调用，也涉及普通后端的进程管理和文件生命周期。

**本地存储与可维护性。**`business.db` 保存业务配置与提醒，`agent.db` 保存对话、任务、检查点和内容版本，文件目录保存 Skill、记忆及研究产物，凭证交给系统凭证库。业务数据库使用 Alembic 管理迁移，依赖由各模块锁文件固定。测试按接口、状态转换和工具行为分层，便于在扩展功能时检查受影响的部分。

### 学习与复现

这个项目可以作为 Agent 初学者的学习项目，也适合逐步复现、扩展为自己的实习作品。建议按下面的顺序完成，每一步都保留可运行的结果：

1. **数据接口与页面。**先实现一个合约查询接口和行情页面，理解 FastAPI 路由、数据契约及 React 状态更新。
2. **实时行情与图表。**接入 TqSdk 和 WebSocket，完成订阅、取消订阅、断线后的数据同步与图表更新。
3. **基础 Agent。**接入一个模型，通过 SSE 显示回复，再使用 Deep Agents 加入一个业务查询工具。
4. **Skill、记忆与任务。**逐步加入 Skill 加载、检查点、长期记忆、任务排队和停止，验证刷新、失败及重启时的行为。
5. **研究内容与脚本。**让 Agent 创建看板或报告，再接入 Python 执行和结果下载，完成一次从提问到展示研究结果的流程。

复现后可以选择一个方向做自己的扩展，例如新增数据源、设计研究工具、改进图表交互，或增加机器学习实验管理。整理项目时，用具体用例和测试结果说明自己的实现；面试时可以沿着一次请求，讲清数据从哪里来、模型如何调用工具、状态如何保存，以及失败后如何处理。

## 致谢

[TqSdk](https://github.com/shinnytech/tqsdk-python) · [Deep Agents](https://github.com/langchain-ai/deepagents) · [LangGraph](https://github.com/langchain-ai/langgraph) · [ECharts](https://github.com/apache/echarts) · [Streamdown](https://github.com/vercel/streamdown)
