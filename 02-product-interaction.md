# 02 Agent 怎样与整个项目交互

现在把上一章的执行循环放进真实产品。用户在助手中输入“创建三个品种的主力看板”，然后等待右侧出现内容。这个过程涉及两条方向相反的调用：页面请求 Agent，Agent 再请求业务服务。

## 1. 先划分决定权

| 参与者 | 可以决定什么 | 不负责什么 |
| --- | --- | --- |
| 前端 | 当前对话、问题草稿、附带行情、选择的模型与 Skill、内容标签 | 不直接拿 API Key 调模型，不决定工具已执行成功 |
| Agent 服务 | 组装模型输入、执行研究、调用工具、保存任务和内容 | 不另建一套行情算法或 SDK 会话 |
| 业务服务 | 合约目录、行情、统一研究计算、本地应用入口 | 不理解模型的自由文本来猜测业务指令 |
| 模型 | 基于已提供信息选择工具、解释结果 | 不拥有数据库连接、内部凭证或前端组件引用 |

Agent 不需要“知道整个项目的所有源码”才能与产品交互。它需要的是适合任务的上下文与工具；工具背后的普通程序负责连接已有业务。

## 2. 创建看板的调用时序

下面是一次合理执行路径，模型可能因问题和中间结果选择不同调用顺序：

```mermaid
sequenceDiagram
    participant UI as 前端
    participant B as 业务服务
    participant A as Agent 服务
    participant L as 模型
    UI->>B: 提交问题、模型/Skill 版本、上下文引用
    B->>A: 转发任务请求
    A-->>UI: 经业务入口返回任务记录
    UI->>B: 订阅该任务的 SSE
    B->>A: 转发事件流请求
    A->>L: 问题、上下文和工具定义
    L-->>A: search_contracts 调用
    A->>B: 查询实际合约目录
    B-->>A: 连续合约及当前月份映射
    A->>L: 工具结果
    L-->>A: publish_content 调用
    A->>A: 校验并保存看板版本
    A-->>UI: 经业务入口推送 content 事件
    UI->>B: 为可见看板订阅行情
    B-->>UI: 报价与图表数据
    A->>L: 内容保存结果
    L-->>A: 完成说明
    A-->>UI: text / completed 事件
```

注意看板出现后的行情更新：走已有业务数据源，不要求模型每秒重写看板。Agent 生成的是需要跟踪哪些合约、显示哪些列的配置，数据更新仍由业务服务和前端完成。

## 3. 发送时，页面需要固定哪些信息

读 [AgentTasksContext.tsx](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/model/AgentTasksContext.tsx) 中的 `preparedSnapshot`。它在发送时取得问题、模型版本、所选 Skill、行情范围和所引用内容，而不是让后台执行时再去读随时变化的当前页面。

再看 [localAgent.ts](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.ts) 的 `taskRequest`，真正发给服务端的主要字段是：

| 字段 | 来源与含义 |
| --- | --- |
| `id`、`conversation_id` | 一次任务及其所属对话 |
| `question` | 本轮问题 |
| `provider_id`、`model_revision` | 选中的模型配置及版本，不包含 API Key |
| `skills` | Skill ID 和 revision |
| `content` | 内容 ID 和版本引用，不让浏览器冒充已保存正文 |
| `context_text` | 页面附带行情快照的序列化文本 |

“我现在点了另一个合约”不会改变上一条已提交任务的研究对象。用户想改方向，应提交新的要求或停止后续接任务。

这里还有一个实际边界：`context_text` 是客户端提供的数据，服务端把它当作用户附带快照，不是重新验证过的交易所记录。需要当前、可核对的行情时，Agent 应调用业务工具读取。

## 4. 为什么绕业务入口，而不让浏览器直连两个服务

浏览器调用 `/api/v1/agent/tasks`，业务服务的 [api/agent.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/business-service/src/tide_business/api/agent.py) 再转发到 Agent 的 `/api/v1/tasks`。

这个薄网关统一浏览器同源访问，并管理应用自己启动的 Agent 进程凭证。它只允许已列出的路由，不是把任意用户 URL 转发出去的代理。SSE 也透传，不等回答完整生成后再一次性返回。

反方向，Agent 使用 [BusinessClient](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/business.py) 请求业务接口。业务侧用方法和路径白名单限制内部访问。两个方向的路由表用途不同：一个服务浏览器操作 Agent，一个限定 Agent 能读取哪些业务能力。

## 5. 工具结果、回答和产品产物是三种输出

- 合约目录 JSON 是给模型继续推理的工具结果。
- “已经创建看板”是给用户阅读的自然语言回答。
- 结构化 `ContentItem` 是前端可以保存、打开、修改的产品产物。

不能从“已经创建”几个字判断看板是否存在。`publish_content` 保存成功后发送独立的 `content` 事件，前端才据此更新内容工作区。

前端的路径是：`parseAgentEvent` 解析事件，`reduceTaskEvent` 更新任务，`AgentTasksContext` 合并内容并打开标签，最后由 [ContentPane](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/components/ContentPane.tsx) 渲染对应类型。普通回答继续由 Markdown 渲染器显示。

## 6. 三个故障定位练习

| 现象 | 先查哪一段，不先重写提示词 |
| --- | --- |
| 模型说完成，但右侧没内容 | 是否调用了 `publish_content`；保存是否成功；有无 `content` 事件 |
| 后台查到合约，但页面提示未知工具 | 前端工具目录是否识别该名字，事件适配是否接受 |
| 看板存在但没有行情 | 合约 ID、订阅状态和业务数据源；不是先检查模型输出速度 |

拿现有 [test_contents.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_contents.py) 的 `test_agent_creates_board_and_revises_referenced_version` 对照第一种情况。它观察工具创建及修订内容，不只检查最终文本。

学完后，在上面的时序图中标出两处“数据已经持久化”和两处“只是网络传递”。这些位置决定了刷新后能恢复什么，以及哪个响应不能被当作成功证明。

[下一章：工具与业务边界](03-tool-design.md) · [上一章](01-agent-runtime.md) · [目录](README.md)
