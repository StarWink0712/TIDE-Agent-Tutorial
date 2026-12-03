# TIDE Agent 服务

独立 Python/FastAPI 服务，采用 Deep Agents / LangGraph。提供模型适配、流式对话、任务队列、本地历史、版本化内容、Skill、记忆及通用工具。普通使用由 `tide start` 统一启动，见 [项目 README](../README.md)。

## 开发

在本目录执行：

```bash
uv sync --locked
uv run --no-sync tide-agent start --data-dir .local-data --port 8766
```

独立启动用于调试；通过业务启动器运行时会自动传递共享的数据目录与业务端口。不要把 Agent 依赖装入业务环境，也不要直接读写 `business.db`。

`src/tide_agent/engine/` 装配框架和模型，`tasks.py` 管理任务与队列，`research_tools.py` 和 `business.py` 调用业务 API，`storage.py` 管理应用 SQLite 数据，`runtime/` 管理进程与生命周期。

模型配置与任务保存在 `agent.db`；长期记忆在 `agent-memories/`，技能在 `agent-skills/`，对话文件在 `agent-workspaces/`。API Key 使用系统凭证库或本次运行内存，不写入 SQLite。服务只监听本机，浏览器通过业务入口 `/api/v1/agent/*` 访问。

## 工具

内置工具包含业务研究、内容读写、联网搜索、网页阅读、文档提取、计算和时间。Python 与分析库随 Agent 环境安装，在通用工具中启用后运行，详见 [安装说明](../INSTALL.md#研究脚本)。执行使用独立子进程和临时输入副本，输出经文件类型及容量检查后保存。

## 检查

```bash
uv run --no-sync ruff check src tests
uv run --no-sync mypy
uv run --no-sync pytest tests/test_models.py
```

pytest 路径按实际改动选择。测试使用临时目录和离线模型，不调用付费模型，也不使用真实账号。
