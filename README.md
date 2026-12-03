# Agent 核心设计：从模型调用到完整产品

这套教程以 TIDE 为例，学习如何设计一个能使用业务数据、调用工具、保存状态并操作内容工作区的 Agent。学习对象是 Agent 的执行机制和产品集成，读者需要能阅读 Python 函数、类型注解和基本异步代码；涉及前端时只追踪数据流，不讲 React 入门。

全文围绕一组连续需求展开：

> 帮我创建一个看板，跟踪螺纹钢、铁矿石和焦炭主力合约。接着比较它们最近一段时间的表现，把结论保存为报告。之后把看板改成日线，并记住我的周期偏好。

这不是一次模型 API 调用就能完成的事。模型需要识别合约、获得数据、选择工具、处理失败、发布结构化内容，并在下一轮找到先前的结果。应用还要处理用户切换页面、刷新、停止任务和修改配置。

## 章节与问题

| 章节 | 核心设计问题 | 学习产物 |
| --- | --- | --- |
| [01 执行循环与基座](01-agent-runtime.md) | LLM、Agent、工作流、Harness 各负责什么？复用框架后还要设计什么？ | 运行一个真实的工具调用循环，观察消息和中断 |
| [02 Agent 与整个项目](02-product-interaction.md) | 从点击发送到业务查询，再到右侧出现看板，中间经过了什么？ | 一份前端、Agent、业务服务的完整调用时序 |
| [03 工具与业务边界](03-tool-design.md) | 工具应该多大？哪些参数交给模型，哪些由程序固定？ | 能设计有明确语义、权限和错误契约的工具 |
| [04 上下文与记忆](04-context-memory.md) | 当前页面、历史对话、内容版本、压缩和长期偏好怎样组合？ | 一张上下文来源与生命周期表 |
| [05 Skill 与 MCP](05-skills-mcp.md) | Skill、Tool、MCP 和指令文件如何配合？为什么导入不等于可执行？ | 一份能力加载与授权流程 |
| [06 任务、事件与队列](06-tasks-events.md) | 页面关闭后谁继续工作？怎样停止、续读、排队和恢复？ | 能解释并验证任务状态与框架状态的差别 |
| [07 内容工作区与脚本](07-artifacts-execution.md) | Agent 如何创建可交互产物？生成代码与执行代码怎样分开？ | 一条从工具结果到前端内容，再到脚本文件的流程 |
| [08 扩展与评估](08-extension-evaluation.md) | 增加一个工具为什么不只写一个函数？怎样证明接入和回答都正确？ | 完成一个跨前后端的工具扩展练习和评估清单 |

每章先讲设计决策及其代价，再对应到真实代码和可观察行为。后端框架、数据库只在解释 Agent 的这些问题时出现；不从 CRUD、建表或 Web 框架安装开始展开。

## 如何阅读

第一次按 01 到 08 阅读。先理解模型与工具循环，再看这一循环如何接入产品。想查某个具体问题时，可以直接看 04 的记忆、06 的排队或 07 的内容面板。

本仓库独立保存教程和实验，TIDE 产品源码仍在公开仓库。源码链接固定到首次公开提交 `9938f90`；文中的“练习”“扩展设计”是让读者自己完成的内容，不代表产品已经实现。外部 MCP、任意指令文件接入和多 Agent 调度会在相关章节说明现状。

## 准备框架实验

先在同一个父目录下取得产品源码与本私有教程仓库。已有这两个目录时无需重复克隆：

```bash
git clone https://github.com/StarWink0712/TIDE.git
git clone https://github.com/StarWink0712/TIDE-Agent-Tutorial.git
cd TIDE
```

对新克隆的 TIDE 切换到教程对应版本：

```bash
git switch --detach 9938f90e9c0f04424b39b696d28b11fff745558c
```

目录布局为同级的 `TIDE/` 和 `TIDE-Agent-Tutorial/`。后续章节所说的源码仓库根目录均指 `TIDE/`，不是教程目录；扩展练习请在 TIDE 中新建自己的学习分支。

在 TIDE 源码仓库根目录安装依赖并运行实验：

```bash
uv sync --project agent-service --locked --python 3.12
uv run --project agent-service --no-sync python ../TIDE-Agent-Tutorial/examples/agent_loop.py
```

实验使用 TIDE 自己的 `build_agent`、框架工具调用和 SQLite 检查点；模型由预设消息替代，数据和数据库位于临时目录。它不启动网页，不读取真实账号，也不调用付费模型。安装依赖需要联网，实验本身不需要 API Key。

输出和逐步解释见第 01 章。实验的目的在于观察机制，不把预设回答当成模型能力评估。

## 参考课程与文档

| 资料 | 适合参考什么 |
| --- | --- |
| [Deep Agents Quickstart](https://docs.langchain.com/oss/python/deepagents/quickstart) | 从工具、模型、提示词到框架装配和一次执行 |
| [LangChain Context Engineering](https://docs.langchain.com/oss/python/langchain/context-engineering) | 区分模型输入、工具执行环境和生命周期处理 |
| [Deep Research From Scratch](https://github.com/langchain-ai/deep_research_from_scratch) | 按澄清问题、研究循环、MCP、研究组织等 Agent 能力递进，而不是按 Web 目录授课 |
| [Open Deep Research](https://github.com/langchain-ai/open_deep_research) | 研究流程、上下文处理以及研究结果的评估方法 |

本教程借鉴这些资料的概念拆分，代码以 TIDE 锁定的框架版本为准。引用资料支持的能力，不一定都在 TIDE 当前运行配置中开启。

[开始第 01 章](01-agent-runtime.md) · [返回项目首页](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/README.md)
