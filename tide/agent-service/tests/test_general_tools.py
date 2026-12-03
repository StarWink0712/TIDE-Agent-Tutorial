import base64
from io import BytesIO

import httpx
import pytest
from docx import Document
from langchain_core.messages import AIMessage
from langchain_core.tools import ToolException
from openpyxl import Workbook
from pydantic import HttpUrl
from pypdf import PdfWriter

from tests.test_engine import binding
from tests.test_tasks import configured, request
from tide_agent.app import create_app
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.schemas import Decision
from tide_agent.tools.calculation import calculate
from tide_agent.tools.contracts import FileUpload, ToolPreferences
from tide_agent.tools.documents import extract_document
from tide_agent.tools.registry import general_tools
from tide_agent.tools.web import WebTools, public_url
from tide_agent.tools.workspace import ConversationFiles


def test_calculation_is_bounded_and_never_evaluates_python():
    assert calculate("(102 - 100) / 100 * 100") == 2
    assert calculate("sqrt(9) + abs(-2)") == 5
    for value in [
        "__import__('os').system('id')",
        "().__class__",
        "True",
        "1/0",
        "10**10000",
        "[0]*100000000",
    ]:
        with pytest.raises(ToolException):
            calculate(value)


def test_files_are_scoped_and_preserve_existing_data(tmp_path):
    files = ConversationFiles(tmp_path, "first")
    saved = files.upload(
        FileUpload(name="sample.csv", data=base64.b64encode(b"price\n42").decode())
    )
    assert saved.size == 8
    assert files.read("sample.csv") == b"price\n42"
    with pytest.raises(AgentError, match="同名"):
        files.write("sample.csv", b"replacement")
    assert ConversationFiles(tmp_path, "second").list() == []
    assert ConversationFiles(tmp_path, "对话" * 50).write("note.txt", b"ok").size == 2
    for name in [
        "../../secret.txt",
        "/etc/passwd.txt",
        "a\\b.txt",
        ".secret.txt",
        "bad.html",
    ]:
        with pytest.raises(AgentError):
            files.read(name)
    outside = tmp_path / "outside.txt"
    outside.write_text("private")
    (files.root / "link.txt").symlink_to(outside)
    with pytest.raises(AgentError):
        files.read("link.txt")
    files.remove_all()
    assert outside.read_text() == "private"


def test_documents_extract_text_tables_and_workbooks():
    doc = Document()
    doc.add_paragraph("研究正文")
    table = doc.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "价格"
    table.cell(0, 1).text = "42"
    buffer = BytesIO()
    doc.save(buffer)
    assert "价格\t42" in extract_document("report.docx", buffer.getvalue())
    book = Workbook()
    book.active.append(["symbol", "price"])
    book.active.append(["cu2701", 42])
    buffer = BytesIO()
    book.save(buffer)
    assert "cu2701\t42" in extract_document("data.xlsx", buffer.getvalue())
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    buffer = BytesIO()
    writer.write(buffer)
    assert "第 1 页" in extract_document("empty.pdf", buffer.getvalue())
    assert extract_document("data.csv", b"price\n42") == "price\n42"


async def test_preferences_persist_and_disable_execution(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = runtime.tasks.general
        saved = await service.save(ToolPreferences(calculation_enabled=False))
        assert saved.preferences.revision == 1
        tools = {item.name: item for item in general_tools(service, "c1")}
        result = await tools["calculate"].ainvoke({"expression": "1+2"})
        assert "已停用" in result
        with pytest.raises(AgentError, match="已变化"):
            await service.save(ToolPreferences())
        with pytest.raises(AgentError, match="选择智谱凭证"):
            await service.save(ToolPreferences(revision=1, web_enabled=True))
    async with runtime.open():
        assert not (
            await runtime.tasks.general.settings()
        ).preferences.calculation_enabled


async def test_agent_calculation_and_workspace_tools_use_framework_events(tmp_path):
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {"name": "calculate", "id": "calc", "args": {"expression": "12*3"}}
            ],
        ),
        AIMessage(content="结果是36"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        task = await service.start(request())
        await service.running[task.request.id]
        assert task.pending[0].name == "calculate"
        await service.decide(
            task.request.id, Decision(call_id="calc", decision="approve")
        )
        await service.running[task.request.id]
        assert task.status == "completed"
        assert any(
            event.type == "call-result" and "36" in event.data["output"]
            for event in task.events
        )
        tools = {
            item.name: item for item in general_tools(service.general, "conversation-1")
        }
        await tools["write_workspace_file"].ainvoke(
            {"name": "note.md", "text": "研究结论：42"}
        )
        assert (await tools["search_workspace_files"].ainvoke({"query": "结论"}))[0][
            "name"
        ] == "note.md"
        assert (
            "42" in (await tools["read_document"].ainvoke({"name": "note.md"}))["text"]
        )
        await service.delete_conversation("conversation-1")
        assert service.general.files("conversation-1").list() == []


async def test_tool_settings_and_upload_api(tmp_path):
    app = create_app(AgentPaths.resolve(tmp_path))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://127.0.0.1:8766",
            headers={"Authorization": f"Bearer {app.state.runtime.token}"},
        ) as client:
            settings = await client.get("/api/v1/tools")
            assert settings.status_code == 200
            assert len(settings.json()["groups"]) == 5
            body = {
                "name": "notes.md",
                "data": base64.b64encode("研究资料".encode()).decode(),
            }
            upload = await client.post("/api/v1/conversations/c1/files", json=body)
            assert upload.status_code == 200
            assert (
                await client.get(
                    "/api/v1/conversations/c1/files/content",
                    params={"name": "notes.md"},
                )
            ).json() == body
            assert (
                await client.get(
                    "/api/v1/conversations/c2/files/content",
                    params={"name": "notes.md"},
                )
            ).status_code == 404
            assert (
                await client.post("/api/v1/conversations/c1/files", json=body)
            ).status_code == 409
            assert (
                await client.get(
                    "/api/v1/conversations/c1/files/content",
                    params={"name": "../notes.md"},
                )
            ).status_code == 422


async def test_web_queries_use_official_provider_and_return_sources(
    tmp_path, monkeypatch
):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = await configured(runtime)
        provider = await service.providers.get("deepseek")
        provider.config = provider.config.model_copy(
            update={"endpoint": HttpUrl("https://open.bigmodel.cn/api/paas/v4")}
        )
        await service.store.save_provider(provider)
        settings = ToolPreferences(web_enabled=True, web_provider_id="deepseek")
        captured = []

        def respond(request):
            captured.append(request)
            if request.url.path.endswith("web_search"):
                return httpx.Response(
                    200,
                    json={
                        "search_result": [
                            {
                                "title": "公告",
                                "link": "https://example.com/news",
                                "content": "消息正文",
                                "publish_date": "2026-12-02",
                            }
                        ]
                    },
                )
            return httpx.Response(
                200,
                json={
                    "reader_result": {
                        "title": "公告",
                        "url": "https://example.com/news",
                        "content": "完整正文",
                    }
                },
            )

        client = httpx.AsyncClient
        monkeypatch.setattr(
            httpx,
            "AsyncClient",
            lambda **kwargs: client(transport=httpx.MockTransport(respond), **kwargs),
        )
        web = WebTools(service.providers)
        result = await web.search("交易所公告", 5, "oneWeek", settings)
        assert result[0]["published_at"] == "2026-12-02"
        assert (await web.read(result[0]["url"], 0, settings))["text"] == "完整正文"
        assert all(item.url.host == "open.bigmodel.cn" for item in captured)
        assert "authorization" in captured[0].headers
        for url in [
            "file:///etc/passwd",
            "http://127.0.0.1/a",
            "http://10.0.0.1",
            "https://user:pass@example.com",
            "http://machine.local",
        ]:
            with pytest.raises(ToolException):
                public_url(url)
