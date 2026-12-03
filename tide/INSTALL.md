# 安装 TIDE

## 环境

面向 Windows 和 macOS 的本地单用户使用。需要 [uv](https://docs.astral.sh/uv/getting-started/installation/)；uv 自动准备 Python 3.12。发行包不需要 Node.js 或独立数据库服务，首次安装需要联网。

## 发行包安装

解压发行包，在 `install.py` 所在目录打开 PowerShell 或终端：

```bash
uv run --no-project --python 3.12 install.py
tide start
```

目录应包含 `release.json`、两个 `.whl`、`business-constraints.txt` 和 `agent-constraints.txt`。请保持这些文件来自同一版本。安装器先安装 Agent，再安装包含 TqSdk 的业务服务，两者使用独立环境。

如果提示找不到 `tide`：

```bash
uv tool update-shell
```

重新打开终端后执行 `tide start`。程序会打开浏览器，终端按 Ctrl+C 停止；再次打开运行中的程序用 `tide open`。看到“请通过本地启动入口打开”时也运行 `tide open`，不要保存带一次性令牌的地址为书签。

## 首次使用

在设置中分别配置快期数据账户和模型 API Key。行情权限来自快期账户，模型 Key 不提供行情权限。联网搜索和网页阅读使用单独选择的工具服务配置，费用由服务厂商收取。

勾选本机保存后，凭证写入系统凭证库：macOS 钥匙串或 Windows 凭证管理器；不会随安装包、聊天导出或源码分享。未配置模型时，已连接的行情功能仍可使用。

## 研究脚本

Python、NumPy、pandas、Matplotlib 和 openpyxl 随应用安装，无需额外配置运行环境。在设置的通用工具中启用“Python 研究执行”即可。

短计算限时 30 秒，研究脚本最长 120 秒；停止任务会停止相关进程。脚本通过 `INPUT_DIR` 读取对话文件副本，通过 `OUTPUT_DIR` 保存结果，这两个变量均为 `pathlib.Path`。日志、CSV、PNG 等结果可从对话文件下载。

脚本以当前用户权限在本机运行。应用限制执行时间和结果文件大小，不提供系统级沙箱。

## 本地数据

| 系统 | 默认数据目录 |
| --- | --- |
| macOS | `~/Library/Application Support/TIDE/` |
| Windows | `%LOCALAPPDATA%\TIDE\` |

配置、缓存和日志目录由操作系统约定决定。运行 `tide setup` 可以查看实际数据和配置路径。

也可指定独立目录：

```bash
tide start --data-dir ./tide-data
tide open --data-dir ./tide-data
```

后续打开、备份和恢复都要使用同一个 `--data-dir`。不要把这个数据目录提交到 GitHub。服务默认占用 8765 和 8766；需要改变时使用 `tide start --port 8875`，Agent 使用后一个端口。

## 升级与备份

先停止 TIDE，再在新版发行包目录执行安装命令，最后运行 `tide start`。用户数据不保存在安装目录中，升级不会覆盖账号配置和历史记录。

```bash
tide backup
tide restore --backup "备份文件路径" --confirm-replace
```

恢复前必须停止服务。上述命令仅处理业务数据库，不包含 Agent 对话、Skill、内容文件、数据账户配置或系统凭证。完整迁移需在停止服务后另行备份数据及配置目录，密钥在新电脑上重新配置。

当前安装验收在 macOS 完成；仓库提供 Windows/macOS 安装检查工作流，Windows 结果以实际运行记录为准。
