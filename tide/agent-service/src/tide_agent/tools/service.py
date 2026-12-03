"""Tool availability and preferences shared by execution and settings."""

from pathlib import Path

from tide_agent.errors import AgentError
from tide_agent.providers import ModelProviders
from tide_agent.storage import AgentStore
from tide_agent.tools.contracts import ToolGroup, ToolPreferences, ToolSettings
from tide_agent.tools.web import WebTools
from tide_agent.tools.workspace import ConversationFiles


class GeneralTools:
    def __init__(
        self, store: AgentStore, providers: ModelProviders, data: Path
    ) -> None:
        self.store = store
        self.data = data
        self.web = WebTools(providers)

    def files(self, conversation_id: str) -> ConversationFiles:
        return ConversationFiles(self.data, conversation_id)

    async def require(self, group: str) -> ToolPreferences:
        # 每次真正执行时读配置，设置页刚停用的工具不能靠旧的界面状态继续执行。
        # 注册给模型看、用户启用、凭证可用是三件事，settings() 分别展示它们。
        preferences = await self.store.tool_preferences()
        enabled = {
            "web": preferences.web_enabled,
            "files": preferences.files_enabled,
            "documents": preferences.files_enabled and preferences.documents_enabled,
            "calculation": preferences.calculation_enabled,
            "python": preferences.python_enabled,
        }
        if not enabled[group]:
            raise AgentError(
                "FORBIDDEN", "该工具已停用，请在设置的通用工具中启用。", 403
            )
        return preferences

    async def settings(self) -> ToolSettings:
        p = await self.store.tool_preferences()
        groups = [
            ToolGroup(
                id="web",
                title="联网检索",
                description="搜索公开信息、读取网页并引用来源。",
                tools=["web_search", "read_webpage"],
                enabled=p.web_enabled,
                status="disabled",
            ),
            ToolGroup(
                id="files",
                title="对话文件",
                description="上传、读取、搜索和生成当前对话的文件。",
                tools=[
                    "list_workspace_files",
                    "read_workspace_file",
                    "write_workspace_file",
                    "search_workspace_files",
                    "download_research_data",
                ],
                enabled=p.files_enabled,
                status="ready" if p.files_enabled else "disabled",
            ),
            ToolGroup(
                id="documents",
                title="文档阅读",
                description="提取 PDF、Word、Excel、CSV 和文本正文。",
                tools=["read_document"],
                enabled=p.documents_enabled,
                status="ready"
                if p.documents_enabled and p.files_enabled
                else "disabled",
            ),
            ToolGroup(
                id="calculation",
                title="计算与时间",
                description="数学表达式计算、当前日期与时区查询。",
                tools=["calculate", "current_time"],
                enabled=p.calculation_enabled,
                status="ready" if p.calculation_enabled else "disabled",
            ),
            ToolGroup(
                id="python",
                title="Python 研究执行",
                description="使用随应用安装的 Python 执行研究脚本，保存日志、数据和图表文件。",
                tools=["run_python", "run_research_script"],
                enabled=p.python_enabled,
                status="ready" if p.python_enabled else "disabled",
            ),
        ]
        if p.web_enabled:
            try:
                await self.web.credential(p)
                groups[0].status = "ready"
                groups[0].detail = "已配置；实际可用额度以服务响应为准"
            except AgentError as error:
                groups[0].status = "unconfigured"
                groups[0].detail = error.message
        return ToolSettings(preferences=p, groups=groups)

    async def save(self, preferences: ToolPreferences) -> ToolSettings:
        if preferences.web_enabled:
            await self.web.credential(preferences)
        await self.store.save_tool_preferences(preferences)
        return await self.settings()
