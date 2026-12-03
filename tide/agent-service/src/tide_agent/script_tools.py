"""Research data exports and persisted offline script runs."""

# 学习入口：第 07 章。把研究拆成“取数据 -> 写脚本 -> 执行 -> 留存结果”。
# download_research_data 调业务服务取得真实历史数据；write_workspace_file 在通用工具里；
# run_research_script 调本地 Python 执行器，然后把源码、日志和结果归档到当前对话。
# 这样读者能检查用过什么数据、执行过什么代码，而不是只有模型一句“算好了”。

import asyncio
import csv
import io
import json
from pathlib import PurePosixPath
from typing import Annotated
from uuid import uuid4

from langchain_core.tools import BaseTool, ToolException, tool
from pydantic import AwareDatetime, Field, JsonValue

from tide_agent.analysis_tools import Period, Symbol
from tide_agent.business import BusinessClient
from tide_agent.errors import AgentError
from tide_agent.schemas import now
from tide_agent.tools.registry import tool_errors
from tide_agent.tools.research_runner import execute_research
from tide_agent.tools.service import GeneralTools
from tide_agent.tools.workspace import ConversationFiles

BAR_COLUMNS = [
    "time",
    "time_ns",
    "trading_day",
    "open",
    "high",
    "low",
    "close",
    "volume",
    "open_interest",
    "closed",
    "source_count",
]


def recover_script_runs(files: ConversationFiles) -> None:
    # 服务重启后只修正未结束记录，不自动重跑脚本，避免重复副作用。
    for file in files.list():
        path = PurePosixPath(file.name)
        if (
            len(path.parts) != 3
            or path.parts[0] != "runs"
            or path.name != "status.json"
        ):
            continue
        try:
            record = json.loads(files.read(file.name))
        except (json.JSONDecodeError, UnicodeError):
            continue
        if isinstance(record, dict) and record.get("status") == "running":
            record.update(
                status="interrupted", ended_at=now(), error="服务已重启，执行中断。"
            )
            files.write(
                file.name,
                json.dumps(record, ensure_ascii=False).encode(),
                overwrite=True,
            )


def script_tools(
    business: BusinessClient, general: GeneralTools, conversation_id: str, task_id: str
) -> list[BaseTool]:
    files = general.files(conversation_id)

    @tool
    @tool_errors
    async def download_research_data(
        symbol: Symbol,
        period: Period = "1d",
        limit: Annotated[int, Field(ge=1, le=1000)] = 500,
        start: AwareDatetime | None = None,
        end: AwareDatetime | None = None,
    ) -> JsonValue:
        """导出真实K线CSV和来源JSON到当前对话文件，可下载或供离线研究脚本读取。
        默认最近limit根。指定区间必须同时提供带时区的start/end，按业务历史权限与周期边界查询。
        CSV保留缺值，不填0。返回行数、覆盖状态和文件名；空结果不生成假数据。
        """
        await general.require("files")
        if (start is None) != (end is None):
            raise ToolException("start 和 end 必须同时提供。")
        if start is not None and end is not None:
            if end <= start:
                raise ToolException("结束时间必须晚于开始时间。")
            result = await business.query(
                "history/range",
                {
                    "symbol": symbol,
                    "period": period,
                    "start": start.isoformat(),
                    "end": end.isoformat(),
                },
            )
        else:
            result = await business.read(
                "history/bars", {"symbol": symbol, "period": period, "limit": limit}
            )
        if not isinstance(result, dict):
            raise ToolException("行情数据格式无效。")
        rows = result.get("items")
        if not isinstance(rows, list):
            raise ToolException("行情数据格式无效。")
        if not rows:
            raise ToolException("该范围没有可导出的行情数据。")
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=BAR_COLUMNS, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            if not isinstance(row, dict):
                raise ToolException("行情样本格式无效。")
            writer.writerow(row)
        prefix = f"datasets/{uuid4().hex}"
        data_name, metadata_name = f"{prefix}.csv", f"{prefix}.json"
        # CSV 供 pandas 读取；旁边的 JSON 保留来源、覆盖范围等解释信息。
        # 缺失字段沿用原值，不补成 0，否则统计结果会把“未知”当成真实价格或成交量。
        metadata: dict[str, JsonValue] = {
            key: value for key, value in result.items() if key != "items"
        }
        metadata.update(
            {
                "rows": len(rows),
                "csv": data_name,
                "exported_at": now(),
                "start": start.isoformat() if start else None,
                "end": end.isoformat() if end else None,
            }
        )
        files.write(data_name, output.getvalue().encode())
        files.write(metadata_name, json.dumps(metadata, ensure_ascii=False).encode())
        return {**metadata, "metadata": metadata_name}

    @tool
    @tool_errors
    async def run_research_script(
        script: Annotated[str, Field(min_length=1, max_length=160)],
        timeout_seconds: Annotated[int, Field(ge=1, le=120)] = 60,
    ) -> JsonValue:
        """执行当前对话已保存的.py研究脚本，保存源码、状态、stdout/stderr和输出文件。
        先用write_workspace_file保存脚本，数据可由download_research_data获得。
        使用本机随应用安装的Python，支持numpy/pandas/matplotlib/openpyxl。
        INPUT_DIR和OUTPUT_DIR是注入的pathlib.Path；输入为对话文件的临时副本，结果写到OUTPUT_DIR。
        输出最多20个普通CSV/JSON/Markdown/PNG等文件，每个5MB合计20MB。最长120秒，可停止任务取消。
        用于已导出数据的指标分析和历史策略回测；不读取主机凭证、不修改其他文件或执行交易。
        结果以exit_code及保存文件为准，非零退出不能称为成功。回测需明确手续费、滑点和撮合假设。
        """
        await general.require("files")
        await general.require("python")
        if PurePosixPath(script).suffix != ".py":
            raise ToolException("请选择当前对话中的 Python 脚本。")
        source = files.read(script)
        if len(source) > 50_000:
            raise ToolException("研究脚本最多50KB。")
        try:
            code = source.decode("utf-8-sig")
        except UnicodeError:
            raise ToolException("脚本必须使用 UTF-8 编码。") from None
        id = uuid4().hex
        prefix = f"runs/{id}"
        existing = files.list()
        if (
            len(existing) > 96
            or sum(item.size for item in existing) + len(source) + 100_000 > 30_000_000
        ):
            raise ToolException("对话文件空间不足，请新建对话后执行研究。")
        status: dict[str, JsonValue] = {
            "id": id,
            "task_id": task_id,
            "script": script,
            "started_at": now(),
            "status": "running",
            "artifacts": [],
        }
        # 执行前保存源码和 running 状态。即使随后失败，也能定位这一轮用的脚本。
        # 每轮有自己的 runs/<id>/，后续改写原脚本不会覆盖已执行的源码副本。
        files.write(f"{prefix}/script.py", source)
        files.write(f"{prefix}/status.json", json.dumps(status).encode())
        try:
            result, artifacts = await execute_research(
                code, files.root, timeout_seconds
            )
            status.update(exit_code=result["exit_code"], truncated=result["truncated"])
            status["status"] = "completed" if result["exit_code"] == 0 else "failed"
            files.write(f"{prefix}/stdout.txt", str(result["stdout"]).encode())
            files.write(f"{prefix}/stderr.txt", str(result["stderr"]).encode())
            saved: list[JsonValue] = []
            status["artifacts"] = saved
            existing = files.list()
            if (
                len(existing) + len(artifacts) > 100
                or sum(item.size for item in existing)
                + sum(len(data) for data in artifacts.values())
                + 20_000
                > 30_000_000
            ):
                raise ToolException("输出超过当前对话剩余容量，源码和日志已保存。")
            for name, data in artifacts.items():
                saved.append(
                    files.write(f"{prefix}/outputs/{name}", data).model_dump(
                        mode="json"
                    )
                )
        except asyncio.CancelledError:
            status["status"] = "stopped"
            raise
        except (ToolException, AgentError) as error:
            status["status"] = "failed"
            status["error"] = (
                error.message if isinstance(error, AgentError) else str(error)
            )
            raise
        except Exception as error:
            status["status"] = "failed"
            status["error"] = type(error).__name__
            raise
        finally:
            # 成功、报错、用户取消都会经过这里；非零退出码保留为 failed。
            status["ended_at"] = now()
            files.write(
                f"{prefix}/status.json",
                json.dumps(status, ensure_ascii=False).encode(),
                overwrite=True,
            )
        return {
            **status,
            "stdout": str(result["stdout"])[:6000],
            "stderr": str(result["stderr"])[:6000],
            "record": f"{prefix}/status.json",
            "source": f"{prefix}/script.py",
            "stdout_file": f"{prefix}/stdout.txt",
            "stderr_file": f"{prefix}/stderr.txt",
        }

    tools = [download_research_data, run_research_script]
    for item in tools:
        item.handle_tool_error = True
    return tools
