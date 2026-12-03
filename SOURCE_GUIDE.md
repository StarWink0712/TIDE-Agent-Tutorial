# 源码阅读导航

先运行 [最小实验](examples/agent_loop.py)，看一次 `human -> ai -> tool -> ai`。再按下面的请求路线读，不用从目录第一行一直读到最后。

`tide/` 是完整源码。学习注释以 `#` 或 `//` 写在相关代码旁，解释调用关系、设计原因和状态变化；原有工具 docstring、系统提示词和业务逻辑保持不变。教程以导入时的版本为准，不自动跟随公开项目更新。

## 先认清三个角色

| 部分 | 负责什么 | 不在这里做什么 |
| --- | --- | --- |
| Web 前端 | 收集问题和上下文，展示回答、工具过程、内容与队列 | 不持有服务间令牌，不在页面中运行模型循环 |
| 业务服务 | 本地网页入口、行情连接、历史数据、确定性的研究计算、Agent 网关 | 不重新实现一套 LLM 工具调用循环 |
| Agent 服务 | 配置模型、装配 Deep Agents、提供工具、管理任务、记忆与产物 | 不为每个研究工具各自创建 TqSdk 会话 |

这里的 Agent 服务是一个独立本地进程。它内部的“后台任务”是异步协程，不是每问一个问题再起一套服务。

## 路线一：创建看板，接着改成日线

以“跟踪螺纹钢、铁矿石和焦炭主力，创建自选看板”为例。下面是一条可行的工具调用路线，模型不一定每次都按相同次序调用工具。

```mermaid
sequenceDiagram
    participant UI as 前端
    participant Web as 业务网关
    participant Task as TaskService
    participant Graph as Deep Agents
    participant Tool as 研究工具
    participant Biz as 业务研究 API
    participant DB as 本地存储
    UI->>Web: 问题 + 模型/Skill/内容版本引用
    Web->>Task: POST /tasks
    Task->>DB: 保存任务
    Task-->>UI: 返回任务标识
    UI->>Web: 订阅任务事件
    Task->>Graph: 历史起点 + 本轮问题 + 工具
    Graph->>Tool: search_contracts
    Tool->>Biz: 查询合约目录
    Biz-->>Graph: 经工具返回合约数据
    Graph->>Tool: publish_content
    Tool->>Task: 保存看板
    Task->>DB: 追加内容版本，保存事件
    Task-->>UI: content / text / completed
    UI->>UI: 打开右侧看板
    UI->>Web: 改成日线 + 内容 id/revision
    Web->>Task: 新一轮任务
    Task->>Graph: 上轮检查点 + 引用版本 + 新问题
```

### 1. 点击发送时固定本轮输入

读 [TaskComposer.jsx](tide/frontend/src/features/assistant/components/TaskComposer.jsx) 的 `send`，再读 [AgentTasksContext.tsx](tide/frontend/src/features/assistant/model/AgentTasksContext.tsx) 的 `preparedSnapshot` 和 `start`。

输入框把问题、所选模型、Skill、行情范围和引用内容组合成快照。快照用深拷贝固定下来；用户随后在输入框输入别的话，不会改变已提交的任务。当前对话忙时走队列，空闲时直接发送。

跨功能装配在 [AgentTaskWorkspace.tsx](tide/frontend/src/app/AgentTaskWorkspace.tsx)：行情加载器、模型配置和研究入口在这里接给助手。先理解输入从哪里来，不必逐个研究 React 组件。

### 2. 请求如何到达 Agent

读 [localAgent.ts](tide/frontend/src/features/assistant/api/localAgent.ts) 的 `taskRequest`、`start`，接着看业务侧 [api/agent.py](tide/business-service/src/tide_business/api/agent.py) 的 `forward`。

浏览器请求 `/api/v1/agent/tasks`，业务网关转发到 Agent 的 `/api/v1/tasks`，并附上自己持有的服务令牌。网关不是任意 URL 代理，只允许列出的接口。

Agent 接口在 [api/conversations.py](tide/agent-service/src/tide_agent/api/conversations.py) 的 `start_task`。它只把校验后的请求交给应用服务，真正的任务逻辑在下一步。

### 3. 接受任务不等于完成回答

读 [tasks.py](tide/agent-service/src/tide_agent/tasks.py) 的 `start -> prepare -> run`。

`start` 检查相同任务是否已经提交、当前对话是否忙；`prepare` 校验模型和 Skill 版本、引用内容是否存在；保存记录后才启动执行协程。接口先返回任务标识，回答稍后通过事件流送出。

同一个任务标识带着相同请求重试，会得到原任务；带着不同问题则冲突。配合前端“POST 失败后按原 id 查询”，避免因网络不确定而重复研究。

### 4. 模型循环交给谁

读 [engine/models.py](tide/agent-service/src/tide_agent/engine/models.py) 的 `create_model`，再读 [engine/factory.py](tide/agent-service/src/tide_agent/engine/factory.py) 的 `build_agent`，回到 `TaskService.run` 的 `graph.astream`。

模型适配器把协议、端点、模型标识和密钥装成客户端。`build_agent` 把客户端、工具、检查点、记忆和 Skill 接到 Deep Agents。框架负责模型与工具之间的循环；TIDE 负责把运行过程转换成产品可保存、可展示的任务事件。

遇到工具中断，`run` 保存待处理调用。当前常用工具由 [task_queue.py](tide/agent-service/src/tide_agent/task_queue.py) 的 `advance` 按清单自动批准，再用 `Command(resume=...)` 恢复。不是重新把原问题发送一遍。

### 5. 模型如何查到真实行情

读 [research_tools.py](tide/agent-service/src/tide_agent/research_tools.py) 的 `search_contracts`、`get_quotes` 和 `get_bars`，再读 [business.py](tide/agent-service/src/tide_agent/business.py)。

模型只填写合约、周期等业务参数。工具闭包持有对话与服务对象，HTTP 目标和令牌由程序固定。业务端 [AgentWorker.permits_read](tide/business-service/src/tide_business/runtime/agent_worker.py) 再检查允许的方法和路径。

继续沿业务路由看 [instruments/router.py](tide/business-service/src/tide_business/modules/instruments/router.py)、[market/router.py](tide/business-service/src/tide_business/modules/market/router.py) 和 [history/router.py](tide/business-service/src/tide_business/modules/history/router.py)。最终的数据连接由 [TqSdk worker](tide/business-service/src/tide_business/adapters/tqsdk/worker.py) 管理，页面和 Agent 共用它发布的快照。

复杂统计从 [analysis_tools.py](tide/agent-service/src/tide_agent/analysis_tools.py) 进入已有业务接口。例如合约比较由 [compare_windows](tide/business-service/src/tide_business/modules/analytics/service.py) 对齐共同时间样本后计算。模型解释结果，业务代码确定计算口径。

### 6. 看板为什么能出现在右侧

读 `research_tools.py` 的 `publish_content`，接着看 [content_schemas.py](tide/agent-service/src/tide_agent/content_schemas.py)、`TaskService.publish_content` 和 [AgentStore.save_content](tide/agent-service/src/tide_agent/storage.py)。

模型返回的是受类型约束的看板定义，包含合约、列和周期。工具核对合约，存储层保存版本，再发送 `content` 事件。保存内容和保存事件是先后提交，不是一个跨步骤事务。

前端的后半段是：`localAgent.parseAgentEvent -> reduceTaskEvent -> AgentTasksContext.updateTask -> ContentPane`。其中 [tasks.ts](tide/frontend/src/features/assistant/model/tasks.ts) 合并有序事件，[ContentPane.tsx](tide/frontend/src/features/assistant/components/ContentPane.tsx) 按内容类型选择渲染器。报价由已有行情组件加载，模型不需要把每个价格写进看板定义。

### 7. “改成日线”如何找到原看板

前端下一次发送带上内容 id 和 revision，服务端读取指定版本，与新问题一起传给框架。工具修改时携带 `expected_revision`，存储层确认没有被别的编辑更新后追加新版本。

这里有两个不同检查：revision 防止覆盖他人的较新修改；`task id + tool call id` 防止同一次发布重复保存。前者处理并发编辑，后者处理重复执行请求。

对应测试是 [test_contents.py](tide/agent-service/tests/test_contents.py) 的 `test_agent_creates_board_and_revises_referenced_version`。跟着看创建前后、修订前后的内容记录和事件，不只看模型最后说了什么。

## 路线二：历史、记忆、Skill 分别放在哪里

| 对象 | 保存/读取位置 | 应当怎样理解 |
| --- | --- | --- |
| 当前问题与行情范围 | `StartTask`、前端发送快照 | 只描述本轮提交时的输入 |
| 历史消息与执行位置 | LangGraph SQLite checkpointer | 模型下一轮接着聊、中断后继续执行所需的状态 |
| 对话、任务、事件 | `AgentStore` 的 `tide_*` 表 | 页面列表、运行状态、流式回放和队列 |
| 长期偏好 | 数据目录下 `agent-memories/AGENTS.md` | 跨对话读取的可编辑 Markdown，不是向量检索 |
| Skill | `SkillLibrary` 元数据及完整技能目录 | 教模型如何完成任务，所选目录挂载给框架 |
| 看板、报告、代码内容 | `tide_contents` 中的版本列表 | 右侧工作区的可引用、可修订内容 |
| 上传文件、研究数据、运行日志 | `agent-workspaces/<对话目录>/` | 可下载实体文件，与虚拟草稿分开 |
| 模型 API Key | 内存或系统凭证库 | 不写进任务 JSON 或教程源码 |

推荐顺序：

1. [schemas.py](tide/agent-service/src/tide_agent/schemas.py)：区分对话、任务、框架线程、检查点、事件序号。
2. [runtime/lifecycle.py](tide/agent-service/src/tide_agent/runtime/lifecycle.py)：谁打开数据库，谁初始化任务，退出时谁清理。
3. [storage.py](tide/agent-service/src/tide_agent/storage.py)：产品记录与框架记录如何分工。
4. [engine/memory.py](tide/agent-service/src/tide_agent/engine/memory.py) 与 [api/memory.py](tide/agent-service/src/tide_agent/api/memory.py)：模型读取和用户编辑怎样指向同一份记忆。
5. [skills.py](tide/agent-service/src/tide_agent/skills.py)：导入、启用、选入本轮、挂载是不同步骤。
6. [providers.py](tide/agent-service/src/tide_agent/providers.py)：配置版本、凭证保存与模型连接检查。

外部 MCP 与任意指令文档的产品执行链路尚未接通；前端 `validateSnapshot` 会拒绝对应选择。基座的 MCP 测试可作为后续扩展参考，不能把测试中的接入当成已上线的产品能力。

## 路线三：研究脚本怎样成为可检查的结果

顺序是 `download_research_data -> write_workspace_file -> run_research_script`。

1. [script_tools.py](tide/agent-service/src/tide_agent/script_tools.py) 从业务 API 导出 CSV 与来源 JSON，保留缺失值与查询范围。
2. [tools/registry.py](tide/agent-service/src/tide_agent/tools/registry.py) 提供文件写入工具；[workspace.py](tide/agent-service/src/tide_agent/tools/workspace.py) 限定实体文件的所属对话与路径。
3. `run_research_script` 读取保存的 `.py`，先记录源码和运行状态，再调用执行器。
4. [python_runner.py](tide/agent-service/src/tide_agent/tools/python_runner.py) 创建临时输入副本和输出目录，注入 `INPUT_DIR` / `OUTPUT_DIR`，启动本机 Python 子进程。
5. [research_runner.py](tide/agent-service/src/tide_agent/tools/research_runner.py) 收集允许的结果文件；`script_tools.py` 保存退出码、日志和结果，最后把文件路径交回模型。

这套执行器限制时间、并发和结果体积，取消时清理子进程。它没有操作系统级沙箱，代码仍以当前用户权限运行。阅读时把“可追踪、可停止”和“权限隔离”分开。

短计算走 `run_python`；需要保留完整研究记录时走 `run_research_script`。把代码显示在右侧的 `publish_content(kind="code")` 不会执行代码。

## 路线四：页面关闭、停止和重启

先读 [task_queue.py](tide/agent-service/src/tide_agent/task_queue.py) 的 `enqueue -> advance`，再看 `TaskService.stop / initialize / events`，最后看前端 [useRemoteTaskQueue.ts](tide/frontend/src/features/assistant/model/useRemoteTaskQueue.ts)。

| 操作 | 实际发生什么 |
| --- | --- |
| 关闭浏览器订阅 | 不再接收增量，Agent 服务内的任务仍可执行 |
| 刷新页面 | 先读取历史，再从已处理的事件序号续订 |
| 点击停止 | 请求服务端取消执行协程，保存 stopped，暂停后续队列 |
| 执行中继续发送 | 固定新问题快照并持久化排队，出队时接上最新成功历史 |
| 调整方向 | 保存优先任务，再停止当前任务；不是改写已发出的模型 HTTP 请求 |
| 服务重启 | 恢复记录，把遗留运行任务标记失败，不盲目重跑未完成操作 |
| 删除对话 | 删除产品记录、框架历史、对话文件；跨对话长期记忆单独管理 |

特别看 `AgentStore.dispatch_task`：移出队列和加入任务历史一起提交。这里的事务解决的是出队一致性；服务运行在单个进程，不能据此推导出分布式调度能力。

## 用测试反查设计

不用先跑全量测试。选一个问题，读对应的 Arrange（准备输入）、Act（执行操作）、Assert（观察结果），必要时只运行该用例。

| 要验证的问题 | 入口 |
| --- | --- |
| 模型请求工具以后，谁真正执行？ | [examples/test_agent_loop.py](examples/test_agent_loop.py) |
| 如何观察上下文压缩、跨线程记忆与框架 MCP 接入？ | [test_engine.py](tide/agent-service/tests/test_engine.py) |
| 重复发送、续聊、重启后历史还在吗？ | [test_tasks.py](tide/agent-service/tests/test_tasks.py) |
| 没有浏览器时，工具和队列能否继续？ | [test_task_queue.py](tide/agent-service/tests/test_task_queue.py) |
| 看板是否真正保存，修改是否生成版本？ | [test_contents.py](tide/agent-service/tests/test_contents.py) |
| 脚本失败或取消后，状态与结果是否真实？ | [test_script_tools.py](tide/agent-service/tests/test_script_tools.py) |

从本仓库根目录运行离线框架实验的两个测试：

```bash
uv sync --project tide/agent-service --locked --python 3.12
uv run --project tide/agent-service --no-sync python -m pytest examples/test_agent_loop.py -q
```

原有 Agent 测试按该项目的配置运行。例如只验证看板创建与修订：

```bash
cd tide/agent-service
uv run --no-sync python -m pytest tests/test_contents.py::test_agent_creates_board_and_revises_referenced_version -q
cd ../..
```

读完后做 [第 08 章](08-extension-evaluation.md) 的 `get_contract_detail` 练习。它会要求你同时改工具注册、自动批准、前端工具身份和测试，正好检查是否理解整条接入路径。

[返回教程目录](README.md)
