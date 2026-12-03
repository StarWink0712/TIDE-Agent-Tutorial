# 07 Agent 产物如何进入内容工作区

研究结束后，用户要的可能是一个可更新看板、一份可继续修改的报告，或一个执行后生成的数据文件。把所有结果都作为聊天 Markdown 输出，无法保留这些对象的身份与后续操作。

## 1. 三种输出通道

| 通道 | 适合放什么 | 后续怎样使用 |
| --- | --- | --- |
| 聊天正文 | 解释、结论、来源链接 | 作为对话历史阅读 |
| 版本化内容 | 看板配置、报告、代码预览 | 打开标签、引用具体版本、继续修订 |
| 对话文件 | CSV、脚本、图片、日志 | 下载、读取或作为后续执行输入 |

报告可以作为版本化文档，研究 CSV 可以作为文件，两者并不冲突。关键是让工具返回稳定标识和保存结果，而不是要求用户从聊天里重新复制内容。

## 2. 为什么先选择结构化看板

[content_schemas.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/content_schemas.py) 用 `kind` 区分 `watchboard`、`document`、`code`。看板定义合约、报价列和周期，前端用已实现组件渲染。

这比让模型直接输出任意可执行网页更容易保持布局、数据接口和权限一致。代价是只能表达当前 schema 与组件支持的布局；新增图表种类时，需要扩展契约和渲染器。

模型输出 JSON 只是起点，服务端还要校验数量、字段枚举、重复合约，以及合约是否存在。模型不能用一段“请执行这个 HTML”的正文绕开内容类型。

## 3. 从 publish_content 追到右侧面板

按下面顺序打开代码：

1. [research_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/research_tools.py)：`publish_content` 校验新建/修订参数，并检查看板合约。
2. [TaskService.publish_content](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tasks.py)：保存后发出 `content` 事件。
3. [AgentStore.save_content](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/storage.py)：检查所属对话、操作标识和 revision，保存不可变版本。
4. [localAgent.ts](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/api/localAgent.ts)：把后端事件解析成前端内容契约。
5. [AgentTasksContext.tsx](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/model/AgentTasksContext.tsx)：合并内容，更新当前对话标签与引用。
6. [ContentPane.tsx](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/frontend/src/features/assistant/components/ContentPane.tsx)：选择对应渲染器；看板组件通过应用装配复用业务数据源。

这里没有“模型直接调用 React 组件”。模型调用的是服务端工具，前端消费结构化结果，再按自己的代码更新界面。

## 4. 用户说“把刚才的看板改成日线”时

需要先确定“刚才的看板”是哪一个内容对象。任务请求带上内容 ID/revision，服务端取得当时版本；工具也可以通过 `read_content` 读取最新版本。

修改时提交 `content_id` 和 `expected_revision`。如果用户在另一个窗口先改过内容，旧版本写入会冲突，不能无条件覆盖。

工具调用的操作标识由任务 ID 和框架调用 ID 组合，同一操作再次保存时能复用已保存结果。它与 revision 作用不同：前者避免同一操作重复产生版本，后者防止不同操作覆盖彼此。

还要注意现有实现的边界：内容保存与事件写入是顺序操作，不是同一个跨存储事务。任务取消时应用尽量完成这段发布，但不能因此声称断电时两步绝对原子；重新读取历史内容是另一条恢复显示的路径。

## 5. 代码生成与代码执行要明确分开

`kind="code"` 是代码预览。`write_workspace_file` 是保存文件。`run_research_script` 才是执行。三者是不同操作，不应因模型生成一段 Python 就直接运行。

TIDE 的研究流程是：

```text
download_research_data
  -> CSV 与来源 JSON
write_workspace_file
  -> 当前对话中的研究脚本
run_research_script
  -> 临时输入副本 + 独立 Python 进程
  -> 状态、stdout/stderr、输出文件
publish_content
  -> 根据实际执行结果整理可阅读报告
```

`INPUT_DIR`、`OUTPUT_DIR` 是执行器注入的路径对象。脚本读取输入副本，结果写入输出目录；研究工具保存脚本、日志和结果，便于之后核查“这张图怎样算出来”。

阅读 [script_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/script_tools.py)、[python_runner.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tools/python_runner.py) 和 [research_runner.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/src/tide_agent/tools/research_runner.py)。看超时、取消与进程树清理，不要只看 `exec` 那一行。

## 6. 执行边界必须对应真实机制

当前研究脚本是本机用户权限的子进程，没有系统级文件或网络隔离。环境变量筛选、临时输入副本、输出容量检查和超时分别解决具体问题，不能把它们合称为安全沙箱。

Python 默认停用，用户启用后才执行。输出应以退出码和保存文件为准：非零退出、超时、取消和进程中断都不是“成功但没有结果”。研究目录中已存在半份文件，也不意味着这次分析已经完成。

## 练习：把一句回答拆成可验证动作

针对“已为你生成报告和收益曲线”，列出至少需要检查的三个事实：脚本是否成功结束，图表文件是否保存，报告内容是否真正发布。再决定每个事实由哪个事件或存储结果证明。

用 [test_contents.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_contents.py) 的内容修订测试，以及 [test_script_tools.py](https://github.com/StarWink0712/TIDE/blob/9938f90e9c0f04424b39b696d28b11fff745558c/agent-service/tests/test_script_tools.py) 的失败/取消用例对照。不能只断言最终文本里出现“成功”二字。

[下一章：扩展与评估](08-extension-evaluation.md) · [上一章](06-tasks-events.md) · [目录](README.md)
