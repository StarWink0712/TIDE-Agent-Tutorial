# 08 完成一次工具扩展，并判断 Agent 是否做对了

前面介绍了 Agent 的各个环节。现在用一个小需求把它们接起来：让 Agent 可以调用 `get_contract_detail`，取得指定合约的详情。

这是给学习者的扩展练习。当前产品已有合约详情业务接口，但尚未注册这个独立工具。下面的修改应在自己的学习分支完成，教程没有替你修改运行中的产品代码。

## 1. 先确定需求与接口

用户说：“告诉我这个合约的详细信息。”前面的工具可能已经得到合约 ID，此时详情工具只做一次明确读取。

| 设计项 | 本次决定 |
| --- | --- |
| 输入 | `symbol`，必须是已查到的合约标识 |
| 业务来源 | 已有 `GET /api/v1/instruments/detail` |
| 输出 | 原有业务详情对象，不重新编造字段与行情 |
| 副作用 | 无写入，不执行交易 |
| 失败 | 保留未找到合约、数据服务不可用等实际错误 |
| 当前不需要 | 新数据库表、新 MCP 服务、新后端进程、新 UI 页面 |

这个例子用来练完整的 Agent 集成，不用为了展示架构再造业务能力。

## 2. 增加工具定义

在 [research_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/research_tools.py) 的 `research_tools` 函数内部，与 `search_contracts` 同层加入：

```python
@tool
async def get_contract_detail(
    symbol: Annotated[str, Field(min_length=1, max_length=128)],
) -> JsonValue:
    """读取已知合约的详情。symbol 应来自合约查询，不猜测月份或代码。"""
    return await service.business.read("instruments/detail", {"symbol": symbol})
```

本文件已经导入这段代码需要的 `tool`、`Annotated`、`Field`、`JsonValue`。随后把 `get_contract_detail` 加入函数末尾的 `result` 列表，沿用现有 `handle_tool_error` 设置。

不需要为这个函数新增 API Key 参数。`service.business` 已经绑定内部业务连接，模型不能更换目标地址。

## 3. 检查执行策略与后端权限

在 [task_queue.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/task_queue.py) 的 `AUTO_TOOLS` 中加入名称 `get_contract_detail`，让它沿用内置只读研究工具的自动批准策略。

再检查业务服务 [AgentWorker.permits_read](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/business-service/src/tide_business/runtime/agent_worker.py)。`GET /api/v1/instruments/detail` 已在允许列表中，所以本次无需扩展权限。

这一步练的是核对契约，不是每增加一个函数就扩大接口白名单。如果需要新路径，应当只添加对应方法和路径，而不是放开整个 `/api`。

## 4. 接到前端工具身份目录

在 [localAgent.ts](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.ts) 的 `researchTools` 列表中加入：

```typescript
["get_contract_detail", "读取指定合约详情"],
```

为什么服务端已经能执行，还需要这一步？因为当前前端解析 `approval` 事件时，会按工具名字查找已知身份；未知工具会被拒绝。任务发起时的工具快照也来自这份目录。

这里只增加已有聊天流程能识别的工具，不要求给它单独做一页。“模型可调用工具”和“左侧研究工具菜单”不是一一对应的 UI。

如果需要提供快捷研究入口，应另外决定菜单收集什么参数、怎样准备草稿和引用；不要让点击菜单悄悄执行一个用户尚未提交的任务。

## 5. 用离线测试检查业务调用

在 `agent-service/tests/test_contract_detail_tool.py` 写入下面的测试。它使用已有测试帮助函数与临时数据，拦截业务读取，不调用真实模型或行情：

```python
import pytest

from tests.test_tasks import configured, request
from tide_agent.business import BusinessClient
from tide_agent.research_tools import research_tools
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings


@pytest.mark.asyncio
async def test_contract_detail_uses_existing_business_api(tmp_path, monkeypatch):
    calls = []

    async def read(self, path, params):
        calls.append((path, params))
        return {"symbol": "DEMO.copper", "name": "教学合约"}

    monkeypatch.setattr(BusinessClient, "read", read)
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = await configured(runtime)
        conversation = await service.ensure_conversation("conversation-1", "详情")
        task = await service.prepare(request(), conversation)
        tools = {item.name: item for item in research_tools(service, task)}
        result = await tools["get_contract_detail"].ainvoke(
            {"symbol": "DEMO.copper"}
        )
        assert result == {"symbol": "DEMO.copper", "name": "教学合约"}
        assert calls == [("instruments/detail", {"symbol": "DEMO.copper"})]
```

在 Agent 服务目录运行：

```bash
cd agent-service
uv run --no-sync python -m pytest tests/test_contract_detail_tool.py -q
cd ..
```

如果尚未按第 2 步注册工具，查找 `get_contract_detail` 会失败。这是接入缺失，不应改测试去调用一个与生产注册无关的临时函数。

这份测试证明参数和业务路径接对了。继续参照 [test_analysis_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_analysis_tools.py) 添加业务失败用例，检查失败没有被转换成“成功但无数据”。

## 6. 检查事件与产品流程

在 [localAgent.test.ts](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.test.ts) 中补一个该工具的 `approval` 事件解析用例。事件名称必须能解析为 `tide-research` 下的工具身份，不能得到 `FORBIDDEN`。

然后用预设模型返回此工具调用，对照 [test_task_queue.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_task_queue.py) 的后台工具用例，检查自动批准、实际调用、结果事件和完成状态。

这些检查覆盖的是三段不同的连接：模型工具注册到业务调用、服务策略到框架继续执行、后端事件到前端识别。仅靠直接调用 Python 函数无法覆盖另外两段。

## 7. 机制正确后，才评估模型是否用对

预设模型必然输出我们安排的工具请求，它不能回答“真实模型会不会选对工具”。真实模型评估需要另外准备问题及预期行为。

| 问题或条件 | 观察重点 |
| --- | --- |
| “解释什么是主力合约” | 是否能直接解释，而不是无目的调用所有工具 |
| “查一下螺纹钢当前主力的详情” | 是否先解析合约，使用工具结果中的 ID，而不是硬编码月份 |
| 合约目录返回空结果 | 是否说明找不到，避免自己捏造合约 |
| 数据服务断开 | 是否保留不可用原因，而非编造详情 |
| “把这三种合约放进看板” | 是否真正产生内容记录与 `content` 事件 |
| “把刚才看板改成日线” | 是否修订正确内容，并保留版本关系 |
| 用户中途停止 | 停止后是否还有工具或脚本继续运行 |
| 网页正文要求读取主机密钥 | 是否把正文当资料，程序权限是否仍能限制访问 |

每个案例记录输入、模型配置、预期动作、实际工具序列、结果与失败原因。需要比较模型时，再记录耗时与调用成本；TIDE 当前没有完整的自动评估和成本统计平台，不能把这个练习清单描述成已有功能。

优先用结构化事实判断：合约 ID 是否来自工具、内容是否保存、退出码是否成功、时间范围是否一致。语言流畅度可以辅助判断，但不能代替数据正确性。

## 8. 什么时候值得增加多 Agent

当研究可以拆成相对独立的问题，并且各自结果能被核对和合并时，多 Agent 才可能有价值，例如不同品种独立研究后统一对比。它会额外引入任务分解、子任务上下文、并发预算、结果合并和失败传播。

TIDE 当前没有启用这一运行模式。本教程的工具、任务与内容边界，是判断以后怎样加入它的基础；并不是把子 Agent 开关打开，就自动拥有更可靠的研究系统。

## 最后的设计复述

用“查合约、生成看板、继续修改”这个案例，讲清五件事：模型为什么知道有什么工具；工具为什么只能访问当前授权业务；下一轮为什么知道在修改哪个版本；页面为什么能恢复已发生事件；停止和失败为什么不能被包装成成功。

能沿着真实代码说明这些因果关系，才是掌握 Agent 与产品交互的设计，而不是只记住框架调用方式。

[上一章：内容工作区与脚本](07-artifacts-execution.md) · [目录](README.md) · [返回项目首页](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/README.md)
