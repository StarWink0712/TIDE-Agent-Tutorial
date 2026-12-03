# 06 把 Agent 循环变成可控制的产品任务

模型与工具循环运行在框架里，用户却需要发送、停止、排队、刷新和看历史。框架执行状态与产品任务状态必须连接起来，但不能混成一个布尔值。

## 1. 两套状态分别回答什么

| 状态 | 回答的问题 |
| --- | --- |
| 框架消息、检查点、中断 | 模型看到了什么，工具执行到哪里，下次从哪里继续？ |
| 产品任务、事件、队列 | 用户哪一次请求在运行，页面显示什么，下一条是否可以开始？ |

源码中的 `thread_id` 属于框架对话执行，不是系统线程；`conversation_id` 是产品对话；任务 `id` 标识其中的一次请求。一次对话可以产生多个任务，不能把这些标识合成一个。

## 2. 为什么先保存任务再开始调用模型

[TaskService.start](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tasks.py) 先检查任务 ID、同对话活动任务、模型和 Skill 版本，然后保存任务与对话状态，再启动异步执行。

这样客户端没收到 POST 响应时，可以用原任务 ID 查询，而不是立刻再创建一次模型调用。[localAgent.start](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.ts) 对部分网络或服务端不明确失败就采用这一方式。

相同 ID 加相同请求可以复用已有任务；相同 ID 加不同内容会冲突。这解决提交去重，不意味着任意外部工具在所有崩溃场景都能做到“恰好执行一次”。有副作用的工具仍需要自己的操作标识或查询确认方式。

## 3. 状态机与工具中断

```text
queued -> running -> completed
             |
             +-> awaiting_approval -> running
             +-> failed
             +-> stopped
```

这是主要状态路径。框架产生工具中断后，`run` 提取调用名称、参数和调用 ID，保存为 `pending`，产生 `approval` 事件。服务端队列逻辑对已允许的内置工具提交决策，再用 `Command(resume=...)` 继续图执行。

第 01 章实验手动传入的决策，在这里由产品策略完成。这样即使浏览器关闭，允许的后台研究也能继续，不依赖前端轮询到弹窗后再“代为点击”。

## 4. 为什么需要自己的事件协议

框架的消息流面向执行引擎，前端需要稳定的任务事件。TIDE 把它转换为 `started`、`text`、`approval`、`call-result`、`content`、`completed` 等，并附带任务 ID、事件 ID 和序号。

```text
graph.astream(messages / updates)
  -> TaskService.run 转为产品事件
  -> emit 写入事件存储
  -> SSE 发送
  -> localAgent.parseAgentEvent
  -> reduceTaskEvent
  -> 聊天、工具状态、内容标签更新
```

这种适配使 UI 不必理解框架所有内部节点。升级框架时主要检查服务端事件转换，而不是让每个页面跟着变化。中间推理内容也不等于应当全部展示给用户的聊天正文。

## 5. 刷新页面为什么不应重新研究

前端已经处理到事件 8 时，重新订阅 `/tasks/<id>/events?after=8`。服务从后续已保存事件继续发送；框架不会因为读取事件而重新调用模型。

当前接口通过 `after` 参数续读，不是只看浏览器的 `Last-Event-ID` 头。前端适配器检查任务 ID 和连续序号，状态归并还检查重复事件与终态，避免重复文本或把已结束任务改回运行中。

刷新时从 `/history` 恢复对话、任务和内容，对仍活动的任务再接事件流。这里的核心是“恢复显示”和“继续后台执行”分开处理，而不是用一个新的 `start` 替代两者。

## 6. 排队、停止与调整方向

排队消息保存在服务端对话状态，入队时固定输入；出队时复查配置。`TaskQueue.advance` 用 [dispatch_task](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/storage.py) 在同一事务中移出队首并插入任务，避免消息丢失或重复调度。

停止后要等后台取消与终态保存，不是仅关闭前端流。失败和停止会暂停后续队列，防止错误原因尚未解决就继续消耗请求。

“立即调整”先保存新要求，再停止旧任务并优先运行新要求；当前不是把文本注入一个仍在生成中的模型请求。调整后的任务可以利用已提交的历史，但不能假装所有被中断的工具副作用都已经回滚。

## 7. 重启时采取保守恢复策略

当前启动逻辑将遗留的 `queued`、`running` 任务标记为失败，而不从头自动重放。待审批状态有自己的恢复路径；具体执行策略不能只凭“有 checkpoint”推断。

这样做的原因是：进程消失时，某个文件写入或外部动作可能已经发生，但结果尚未记录。盲目重放可能造成重复副作用。后续如果设计自动恢复，需要逐类工具定义能否重放、怎样核对执行结果，而不是给所有失败加重试。

当前是单机、单 Agent 服务的任务管理，没有消息队列集群，也没有承诺跨机器调度。先理解已有状态约束，再判断是否真的需要分布式组件。

## 实验：观察去重与恢复

在 Agent 服务目录只运行一个相关用例：

```bash
cd agent-service
uv run --no-sync python -m pytest tests/test_tasks.py::test_stream_replay_idempotency_and_continued_conversation -q
cd ..
```

对照 [test_tasks.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_tasks.py)：重复提交没有增加模型调用；回放事件没有重新研究；新问题包含已保存上下文；重新打开运行环境仍能找到历史任务。

再读 [test_task_queue.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_task_queue.py) 的事务回滚用例，画出“数据库写入失败”时任务和队列各应停在哪个状态。这就是队列设计的验收条件。

[下一章：内容工作区与脚本](07-artifacts-execution.md) · [上一章](05-skills-mcp.md) · [目录](README.md)
