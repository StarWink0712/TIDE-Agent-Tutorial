# TIDE 业务服务

Python/FastAPI 本地入口，负责前端文件、浏览器会话、TqSdk 行情、历史研究、提醒、工作区配置与 Agent 请求转发。用户安装和启动见 [项目 README](../README.md)。

## 开发

从项目根目录执行：

```bash
uv sync --project business-service --locked --extra market
uv run --project business-service --no-sync tide start --data-dir business-service/.local-data --dev
```

前端热更新使用 `frontend/` 的 Vite 开发服务。正式静态页面需运行 `uv run --no-project --python 3.12 business-service/scripts/build_frontend.py` 构建；完整安装包使用 `scripts/build_release.py`。

Python 包采用 `src/tide_business/` 布局：`api` 处理公共 HTTP 入口，`modules` 按业务划分，`adapters` 对接 TqSdk 与存储，`runtime` 管理进程和本地配置，`migrations` 保存 Alembic 迁移。

TqSdk 对象由专属工作单元持有，接口返回类型明确的快照。Agent 通过独立进程运行，不向此环境安装模型框架依赖；源码安装查找相邻 `agent-service/.venv`，发行包通过 `uv tool dir` 定位 Agent 的独立环境，也可用配置项 `agent_python` 指定解释器。

## 检查

在本目录执行，pytest 路径按改动范围选择：

```bash
uv run --no-sync ruff check src tests scripts
uv run --no-sync mypy
uv run --no-sync pytest tests/test_release.py
```

测试使用临时数据，不读取真实凭证。外部行情测试带 `live` 标记，默认不执行。接口以认证后的 `/openapi.json` 为准；`/healthz` 不需要认证。
