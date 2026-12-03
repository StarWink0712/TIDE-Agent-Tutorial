# 05 Skill、MCP 和能力入口怎样配合

“导入一个官方 Skill 后，Agent 就拥有它描述的全部能力了吗？”要回答这个问题，必须把说明、执行接口和连接协议分开。

## 1. 四种对象解决四种问题

| 对象 | 主要内容 | 会自动赋予执行能力吗？ |
| --- | --- | --- |
| 系统提示 / 指令文档 | 身份、约定、输出要求 | 不会 |
| Skill | 某类任务的方法、步骤、引用资料和可能附带的脚本 | 不会；执行仍需要工具与环境 |
| Tool | 可调用函数、参数契约、实现 | 注册并通过权限检查后才能执行 |
| MCP Server | 通过协议提供工具及相关资源 | 还需要客户端连接、发现、装配和授权 |

TqSdk Skill 可以教模型怎么使用 API、怎么写脚本。没有行情权限、SDK 环境或可执行工具时，模型仍不能实际取得相应数据。

## 2. Skill 的运行链路

```text
导入 ZIP / 创建 Skill
  -> 校验包、保存完整目录与元信息
  -> 启用并由用户选入当前对话
  -> 发起任务固定 ID/revision
  -> 执行时检查选择有效
  -> 挂载到 /skills/<id>/
  -> Deep Agents 加载技能说明
  -> 模型结合已有工具完成任务
```

依次看 [SkillLibrary](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/skills.py)、[TaskService.prepare/run](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tasks.py) 和 [build_agent](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/engine/factory.py)。

保留完整目录是为了让 `SKILL.md` 的相对引用仍然有效。只把首页文字复制进数据库，会丢掉参考资料和脚本之间的关系。任务保存版本，是为了避免任务排队后技能被替换，实际执行与用户选中内容不一致。

当前构造 `ResearchInput` 时会刷新技能元信息并提供所选技能标识，防止同一框架对话继续沿用旧选择。技能目录的模型写入被拒绝，不让研究过程顺便改写安装好的能力定义。

## 3. 为什么 Skill 不应该承包所有权限

技能文字可以建议“运行一个脚本”或“查询某个地址”，但不能决定应用必须开放主机 Shell、任意文件或交易执行。

框架可见技能、已注册工具、工具启用设置、业务接口授权，仍是不同环节。第三方文件中的指令作为任务资料处理，不能修改这些程序权限。

提示词能提醒模型遵守约定；路径限制、启用检查和接口白名单才是程序实际执行的限制。做可导入能力库时，要同时设计内容加载与执行边界。

## 4. 输入框里的 `/` 和 `@` 是产品交互

读 [TaskComposer.jsx](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/components/TaskComposer.jsx) 的 `choices` 与 `selectReference`：

- 选择 Skill 会把 ID 加入对话的技能选择，供下一次提交使用。
- 选择研究入口会导航到相应研究工具界面，不等于已经发送问题或执行工具。
- `@` 可以选择界面中的指令文档，但生产适配器目前会拒绝带此类文档的任务，尚未完成运行接入。

因此，`/` 不是模型供应商的一项原生能力。应用负责解析菜单、修改会话状态，再把有效选择转为框架输入。不能只完成按钮和卡片，就把能力标记成运行就绪。

## 5. MCP：框架适配和产品接入是两层工作

当前依赖中有 `langchain-mcp-adapters`，[test_engine.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_engine.py) 也用内存 MCP Server 验证过工具适配、中断和恢复。这证明基座能接 MCP 工具。

但生产路径还没有完整实现外部 MCP 的连接生命周期和工具装配，[localAgent.validateSnapshot](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.ts) 会拒绝外部 MCP 选择。设置界面里存在配置，并不代表远端工具已经进入 `build_agent(tools=...)`。

如果之后接入，至少要让下面的运行链路成立：

```text
连接配置与凭证
  -> 创建受管理的 MCP 会话
  -> 发现工具及 schema
  -> 形成带服务身份与版本的工具目录
  -> 选择并授权本轮工具
  -> 适配成框架工具并注册
  -> 执行、取消、错误转换与会话关闭
```

这段是扩展设计，不是当前产品已有实现。需要处理服务断开、工具名称冲突、目录更新导致旧授权失效等问题。不能只拿工具名判断权限，否则两个服务器提供同名函数时可能混淆身份。

## 6. 工具、Skill 还是工作流

| 新需求 | 优先放在哪里 |
| --- | --- |
| 查一个已知业务接口 | Tool |
| 告诉 Agent 如何组织量价研究和报告 | Skill |
| 接入另一个系统现成的工具服务 | MCP 连接与工具适配 |
| 必须按固定顺序校验、提交、记录的一组操作 | 程序工作流 |
| 用户长期偏好，例如默认看日线 | 记忆 |

一个功能可以同时用到几种对象。例如 Skill 教研究方法，Tool 查数据，工作流记录执行，记忆影响默认展示周期。

## 练习：拆一个研究能力

把“生成每日自选摘要”拆成三列：研究方法、可执行操作、产品交互。分别写清 Skill 需要说明什么、Tool 需要查询什么、前端需要收集哪些参数。

然后故意设一个条件：行情未连接。正确设计应该保留任务与失败原因，不能让 Skill 中的示例行情替代真实结果，也不能把“已经导入 Skill”当作数据可用证明。

[下一章：任务、事件与队列](06-tasks-events.md) · [上一章](04-context-memory.md) · [目录](README.md)
