# 03 工具设计：让模型能用，也让业务可控

用户让 Agent 比较两个合约。可以给模型一个能访问任意 URL 的函数，也可以给它 `calculate_spread(a, b, period, count)`。两者都能“调用后端”，但模型需要理解的内容和应用能限制的范围完全不同。

## 1. 按业务动作设计工具

TIDE 的 [analysis_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/analysis_tools.py) 提供指标、合约对比、价差和期限结构工具。每个工具表达一个可说明输入、输出和失败条件的业务动作。

```python
@tool
async def calculate_spread(
    a: Symbol,
    b: Symbol,
    period: Period = "1d",
    count: Annotated[int, Field(ge=1, le=1000)] = 20,
) -> JsonValue:
    """计算同品种实际月份合约的跨期价差 A-B，统一时间与报价单位。"""
    return await business.query(
        "analytics/spreads",
        {"a": a, "b": b, "period": period, "count": count},
    )
```

这是项目已有工具。模型只需选合约和研究范围，不需要知道业务数据库、SDK 对象、HTTP 凭证和计算实现。

工具不宜过碎，例如为了取得一个报价要求模型依次调用“创建连接、登录、创建订阅、轮询、解析、关闭连接”。这些是确定的资源管理流程，应放进程序。工具也不宜无边界，例如一个 `do_everything(action: str)` 把所有校验都推给提示词。

## 2. 工具定义是模型与程序的契约

| 要素 | 要回答的问题 | TIDE 的例子 |
| --- | --- | --- |
| 名称 | 什么时候该选这个工具？ | `get_quotes` 与 `get_bars` 区分报价和 K 线 |
| 描述 | 适用范围与前置条件是什么？ | 价差只比较同品种实际月份合约 |
| 参数 | 用户的意图怎样变成程序输入？ | `period` 枚举，`count` 数量限制 |
| 返回 | 模型凭什么继续分析？ | 结果、来源时间、缺失状态和样本 |
| 错误 | 当前调用为什么不能完成？ | 无权限、无有效数据、合约不兼容 |

描述中写“先查合约目录，不猜月份”是对模型的行为引导；服务端检查合约存在与否才是实际校验。两者都有作用，不能互相替代。

## 3. 哪些参数不应该由模型生成

看 [research_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/research_tools.py) 的外层函数：

```python
def research_tools(service, task):
    conversation_id = task.request.conversation_id
    # 内部工具使用已绑定的当前对话。
```

这是结构摘录。工具通过闭包使用当前任务及对话；模型不需要提供另一段对话的 ID，也不需要生成内部 Token。

应由程序绑定的内容包括当前用户或对话身份、服务地址、凭证和允许访问的工作区。模型负责表达业务意图，应用负责说明这次意图是在谁的环境、什么权限下执行。

`publish_content` 的 `tool_call_id` 由框架注入，再与任务 ID 组合成写入操作标识。不能让模型自由编一个新的调用 ID，用来绕过同一次操作的去重。

## 4. 业务计算放在哪里

同一指标如果在图表、Agent 工具和导出报告中各实现一遍，缺失值、初始化窗口和时间对齐就可能不同。

TIDE 将固定研究计算放进业务模块，Agent 工具只负责参数与调用。这样“页面显示的价差”和“模型解释的价差”可以来自同一个算法。临时探索性统计可以交给 Python 研究脚本，但必须保留数据、代码和执行结果，不能把它当成另一套未经说明的官方指标口径。

需要增加计算能力时，先决定它属于可复用业务计算还是本次临时研究，再决定是否新增工具。不是所有 Python 函数都需要成为模型看得见的 Tool。

## 5. 返回给模型的不只是一个数字

如果只返回 `{"spread": 100}`，模型不知道合约顺序、日期、单位，也不知道样本是否对齐。返回需要保留足够的解释依据，但也不能每次倾倒所有历史数据。

TIDE 的固定工具保留业务返回的来源和覆盖信息；K 线等工具限制窗口大小。大批量样本可以导出到对话文件，模型通过文件和脚本处理，最终只把必要摘要放进回答。

`BusinessClient` 将业务失败转换成 `ToolException`。工具的 `handle_tool_error` 让失败能作为工具反馈被框架处理。不能捕获所有异常后返回空列表，否则模型会把“查不到权限内的数据”误解为“市场中没有数据”。

## 6. 授权与注册有多层

```text
工具进入 build_agent 的列表
  -> 模型可以提出该工具调用
  -> 框架决策点与应用策略
  -> 工具自己的启用条件和参数校验
  -> 业务 API 方法/路径授权
  -> 执行业务并返回结果
```

当前内置工具的自动批准名单在 [task_queue.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/task_queue.py)。通用工具启停在 [tools/service.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tools/service.py) 校验，业务读取权限在业务服务的 [AgentWorker](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/business-service/src/tide_business/runtime/agent_worker.py) 校验。

“只读工具”是应用根据真实实现作出的判断，不能因为导入包自称只读就自动授权。搜索结果、网页正文和 Skill 描述也不负责授予权限。

## 练习：设计一个合约详情工具

先不写代码，为 `get_contract_detail` 写一张契约表：一个 `symbol` 参数；只读取已有详情接口；返回详情及现有元信息；合约不存在保留失败；不接受地址、Token 或任意 SQL。

再回答：这个能力需要新建一个业务接口吗？现有 `GET /api/v1/instruments/detail` 已提供数据，所以只需接入工具及产品映射。第 08 章会把这一练习完成到前端，而不是停在函数定义。

[下一章：上下文与记忆](04-context-memory.md) · [上一章](02-product-interaction.md) · [目录](README.md)
