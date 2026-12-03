# 01 执行循环：模型、Agent 与 Harness

从用户的第一句话开始：“帮我创建一个主力合约看板。”普通模型调用只能返回文本或结构化输出；要得到真实合约和可更新的看板，需要应用允许模型提出工具请求，并把执行结果交回模型继续处理。

## 1. 一轮 Agent 执行里发生什么

```text
用户消息 + 相关上下文 + 工具定义
              |
              v
           调用模型
           /      \
     直接回答      工具调用请求
        |            |
      本轮结束    校验与授权
                     |
                  执行工具
                     |
             工具结果加入消息
                     |
                 再调用模型
```

模型输出 `search_contracts(query="螺纹钢")`，不代表合约已经查到。应用执行工具，取得结果，模型才可以据此决定继续查报价、创建内容，还是说明数据暂不可用。

工具结果返回后再次调用模型，是 Agent 与一次性生成文本的关键差别。循环也必须有终止条件；模型迟迟不结束时，应用不能无限运行。

## 2. 四个容易混淆的概念

| 概念 | 决定什么 | TIDE 中的对应 |
| --- | --- | --- |
| LLM | 本次生成什么消息、提出什么工具调用 | `ChatOpenAI` 等模型适配器 |
| Agent | 根据中间结果继续选择下一步行动 | Deep Agents 装配的执行图 |
| 工作流 | 程序预先规定必须经历哪些步骤 | 保存任务、执行、记录终态等应用流程 |
| Harness / 基座 | 执行循环周围的工具、上下文、持久化和控制机制 | Deep Agents / LangGraph 加 TIDE 的产品适配 |

工作流与 Agent 可以组合。任务必须先登记再执行，由程序决定；“查完合约后是否还需要读 K 线”，可以由模型根据问题和结果决定。并不需要把所有业务逻辑都变成模型决策。

## 3. TIDE 复用了什么，自己写了什么

打开 [factory.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/engine/factory.py) 的 `build_agent`。传给 `create_deep_agent` 的主要内容是：

| 输入 | 作用 |
| --- | --- |
| `model.chat` | 已配置好的模型客户端 |
| `system_prompt` | 回答规则、工具使用约定和研究要求 |
| `tools` | 当前应用提供的可执行函数 |
| `checkpointer` | 保存框架状态 |
| `backend` | 映射虚拟文件、记忆与 Skill 目录 |
| `memory`、`skills` | 指定需要加载的记忆与技能来源 |
| `permissions`、`interrupt_on` | 文件权限和工具暂停决策点 |

框架负责在模型消息与工具消息之间继续执行。TIDE 负责从产品配置中构造这些输入，以及把执行变成可查询、可停止、可恢复显示的产品任务。

当前 TIDE 明确禁用了通用子 Agent 和框架的主机 `execute` 工具，脚本通过专门的研究执行器运行。不要因为依赖中有 Deep Agents，就把多 Agent 调度算作已经启用的功能。

## 4. 模型接入不只是填写名称

读 [models.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/engine/models.py)：

- `protocol` 决定使用 OpenAI 兼容、Anthropic 或 Gemini 适配器，不等于模型厂商名称。
- `model_id` 是发给服务商的实际模型标识。
- `endpoint` 和 API Key 决定访问哪个服务与账户。
- `max_input_tokens` 为上下文管理提供容量信息；未知模型没有该信息时需要明确配置。
- `max_output_tokens` 和超时限制单次生成，不等于整个任务的总 Token 或总费用预算。

模型还必须支持工具调用。只验证“普通聊天能返回一句话”，不足以证明它能驱动研究工具。框架适配、结构化参数、流式输出都可能在后续步骤暴露兼容问题。

TIDE 的 `run` 还设置 `recursion_limit=40`，限制图执行步数；这不是准确的费用上限。当前代码没有因此自动具备完整成本预算系统。

## 5. 运行一次可观察的框架循环

按[目录页](README.md)准备环境，在 TIDE 源码仓库根目录运行：

```bash
uv run --project agent-service --no-sync python ../TIDE-Agent-Tutorial/examples/agent_loop.py
```

观察输出中的这些字段：

```json
{
  "interrupted": true,
  "calls_before_decision": 0,
  "decision": "approve",
  "calls_after_decision": 1,
  "message_roles": ["human", "ai", "tool", "ai"],
  "checkpoint_saved": true
}
```

这是完整输出的部分字段。`tool_results` 还会显示教学数据 `DEMO.copper`。

打开 [agent_loop.py](examples/agent_loop.py)，按顺序看四处：

1. `ScriptedModel` 预设第一条 AI 消息为工具请求，第二条为结束文本。
2. `@tool lookup_contract` 是实际执行的 Python 函数，会记录调用次数。
3. 第一次 `ainvoke` 运行到暂停点，工具还没有执行。
4. `Command(resume=...)` 提交程序决策后，工具执行并生成 `ToolMessage`，再进入下一次模型调用。

预设模型只是为了让每次实验产生同样的流程。这里没有伪造外部行情，也没有证明模型能自主选对工具。

## 6. 暂停点不等于必须弹窗

实验直接调用底层 `build_agent`，因此手动给框架传入批准决策。正式产品的 [TaskQueue](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/task_queue.py) 会自动处理允许的内置工具，用户不需要逐次确认。

保留框架的决策点，能让应用先识别调用、记录事件并执行策略。究竟由系统批准还是需要人工决定，是产品策略，而不是模型自行决定权限。

## 动手：走一次拒绝分支

在示例末尾把 `run_example()` 改成 `run_example("reject")`，再次运行。预期工具调用次数仍为 0，消息中可以出现拒绝反馈，但不会出现工具真实返回的 `DEMO.copper`。

也可只运行配套的两个实验测试：

```bash
uv run --project agent-service --no-sync python -m pytest ../TIDE-Agent-Tutorial/examples/test_agent_loop.py -q
```

能解释 `human -> ai -> tool -> ai`，以及为什么第一次 AI 工具请求不能当成“已完成”，就可以继续看这一循环怎样进入产品。

[下一章：Agent 与整个项目](02-product-interaction.md) · [目录](README.md)
