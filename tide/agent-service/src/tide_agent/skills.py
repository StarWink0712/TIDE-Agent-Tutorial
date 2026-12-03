"""Explicit Skill package installation; packages are data, never executed."""

import asyncio
import io
import json
import re
import shutil
import stat
import zipfile
from pathlib import Path, PurePosixPath
from typing import Literal
from uuid import uuid4

import httpx
import yaml
from pydantic import Field

from tide_agent.errors import AgentError
from tide_agent.schemas import Contract, Identifier, SkillSelection, SkillSnapshot, now
from tide_agent.storage import AgentStore

OFFICIAL_URL = "https://doc.shinnytech.com/tqsdk/latest/ai_editor/skills/tqsdk-trading-and-data.zip"


class SkillFile(Contract):
    path: str
    bytes: int


class SkillInput(Contract):
    name: str = Field(min_length=1, max_length=80)
    identifier: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=64)
    description: str = Field(min_length=1, max_length=1024)
    instructions: str = Field(min_length=1, max_length=12000)
    enabled: bool
    expected_revision: int = Field(ge=0)


class SkillView(Contract):
    id: Identifier
    name: str
    identifier: str
    description: str
    instructions: str
    enabled: bool
    revision: int
    version: str
    source: Literal["created", "package", "official"]
    source_url: str = ""
    files: list[SkillFile]

    def snapshot(self) -> SkillSnapshot:
        return SkillSnapshot(
            id=self.id,
            name=self.name,
            identifier=self.identifier,
            revision=self.revision,
            version=self.version,
        )


class SkillRecord(SkillView):
    root: str


class SkillLibrary:
    # 学习入口：第 05 章。SQLite 记录技能目录和版本，文件系统保留整个技能包。
    # 用户选中的技能由 tasks.py 挂载给框架，未选择的不会自动塞进每轮上下文。
    # Skill 教模型“怎么做”，它不凭空增加业务 API，也不等于安装了一个 MCP 服务。
    def __init__(self, store: AgentStore, data: Path) -> None:
        self.store = store
        self.directory = data / "agent-skills"
        self.lock = asyncio.Lock()

    async def list_skills(self) -> list[SkillRecord]:
        async with self.store.connection.execute(
            "SELECT body FROM tide_skills ORDER BY rowid"
        ) as cursor:
            return [
                SkillRecord.model_validate_json(row[0])
                for row in await cursor.fetchall()
            ]

    async def get(self, id: str) -> SkillRecord:
        item = next((item for item in await self.list_skills() if item.id == id), None)
        if item is None:
            raise AgentError("NOT_FOUND", "Skill 不存在。", 404)
        return item

    async def selected(self, selections: list[SkillSelection]) -> list[SkillRecord]:
        # 任务提交和恢复都会检查版本，防止排队期间停用/修改的技能继续按旧引用运行。
        result = []
        for selection in selections:
            item = await self.get(selection.id)
            if not item.enabled or item.revision != selection.revision:
                raise AgentError("CONFLICT", "Skill 已停用或更新，请重新选择。", 409)
            result.append(item)
        return result

    async def persist(self, record: SkillRecord) -> SkillRecord:
        async with self.store.lock:
            await self.store.connection.execute(
                "INSERT OR REPLACE INTO tide_skills VALUES (?, ?)",
                (record.id, record.model_dump_json()),
            )
            await self.store.connection.commit()
        return record

    async def save(self, id: str, body: SkillInput) -> SkillRecord:
        async with self.lock:
            items = await self.list_skills()
            old = next((item for item in items if item.id == id), None)
            if body.expected_revision != (old.revision if old else 0):
                raise AgentError("CONFLICT", "Skill 已更新，请重新读取。", 409)
            if any(
                item.id != id and item.identifier == body.identifier for item in items
            ):
                raise AgentError("CONFLICT", "Skill 标识已存在。", 409)
            if old and old.source != "created":
                if (
                    body.identifier,
                    body.instructions,
                    body.description,
                    body.name,
                ) != (old.identifier, old.instructions, old.description, old.name):
                    raise AgentError(
                        "FORBIDDEN", "外部技能包的正文通过重新导入更新。", 409
                    )
                return await self.persist(
                    old.model_copy(
                        update={"enabled": body.enabled, "revision": old.revision + 1}
                    )
                )
            text = f"---\nname: {body.identifier}\ndescription: {json.dumps(body.description, ensure_ascii=False)}\n---\n\n{body.instructions}\n"
            root = str(uuid4())
            directory = self.directory / root / body.identifier
            directory.mkdir(parents=True, mode=0o700)
            (directory / "SKILL.md").write_text(text, encoding="utf-8")
            record = SkillRecord(
                id=id,
                name=body.name,
                identifier=body.identifier,
                description=body.description,
                instructions=body.instructions,
                enabled=body.enabled,
                revision=body.expected_revision + 1,
                version=now(),
                source="created",
                root=root,
                files=[SkillFile(path="SKILL.md", bytes=len(text.encode()))],
            )
            try:
                return await self.persist(record)
            except BaseException:
                shutil.rmtree(self.directory / root)
                raise

    async def install_official(self) -> SkillRecord:
        existing = next(
            (item for item in await self.list_skills() if item.source == "official"),
            None,
        )
        if existing:
            return existing
        try:
            async with (
                httpx.AsyncClient(timeout=30) as client,
                client.stream("GET", OFFICIAL_URL) as response,
            ):
                response.raise_for_status()
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > 2_000_000:
                        raise AgentError("VALIDATION_ERROR", "技能包超过 2 MB。", 413)
        except httpx.HTTPError:
            raise AgentError("UNAVAILABLE", "无法下载官方技能包。") from None
        return await self.install_zip(bytes(data), official=True)

    async def install_zip(self, data: bytes, official: bool = False) -> SkillRecord:
        # 外部压缩包是实际信任边界：检查路径穿越、链接、体积与元信息后才写文件。
        # 保留 scripts/references 等配套内容，但导入过程不执行其中的脚本。
        # 导入结果默认停用；后续启用和选入对话是不同步骤。
        files: dict[str, bytes] = {}
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = [entry for entry in archive.infolist() if not entry.is_dir()]
                if len(entries) > 128 or sum(e.file_size for e in entries) > 8_000_000:
                    raise ValueError("技能包文件过多或过大。")
                roots = [
                    PurePosixPath(entry.filename).parent
                    for entry in entries
                    if PurePosixPath(entry.filename).name == "SKILL.md"
                ]
                if len(roots) != 1:
                    raise ValueError("技能包须包含一个 SKILL.md。")
                for entry in entries:
                    path = PurePosixPath(entry.filename)
                    if (
                        path.is_absolute()
                        or ".." in path.parts
                        or "\\" in entry.filename
                        or ":" in entry.filename
                        or any(ord(c) < 32 for c in entry.filename)
                        or stat.S_ISLNK(entry.external_attr >> 16)
                    ):
                        raise ValueError("技能包包含不安全的路径。")
                    relative = str(path.relative_to(roots[0]))
                    if relative in files or entry.file_size > 500_000:
                        raise ValueError("技能包包含重复或过大的文件。")
                    files[relative] = archive.read(entry)
            instructions = files["SKILL.md"].decode("utf-8")
            if len(instructions) > 12000:
                raise ValueError("SKILL.md 超过 12,000 字。")
            match = re.match(r"\A---\s*\n(.*?)\n---(?:\n|$)", instructions, re.DOTALL)
            metadata = yaml.safe_load(match[1]) if match else None
            if not isinstance(metadata, dict):
                raise ValueError("SKILL.md 缺少 YAML 元信息。")
            identifier = metadata.get("name")
            description = metadata.get("description")
            if (
                not isinstance(identifier, str)
                or len(identifier) > 64
                or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", identifier)
            ):
                raise ValueError("Skill name 必须是小写字母、数字和连字符。")
            if not isinstance(description, str) or not 1 <= len(description) <= 1024:
                raise ValueError("Skill description 须为 1–1024 字。")
        except (
            ValueError,
            KeyError,
            UnicodeError,
            zipfile.BadZipFile,
            yaml.YAMLError,
            RuntimeError,
        ):
            raise AgentError(
                "VALIDATION_ERROR", "技能包无效，请检查 SKILL.md、文件大小及路径。", 422
            ) from None
        async with self.lock:
            if any(item.identifier == identifier for item in await self.list_skills()):
                raise AgentError("CONFLICT", "同名 Skill 已存在。", 409)
            root = str(uuid4())
            directory = self.directory / root / identifier
            try:
                for relative_name, content in files.items():
                    destination = directory / relative_name
                    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    destination.write_bytes(content)
                return await self.persist(
                    SkillRecord(
                        id=str(uuid4()),
                        name=identifier,
                        identifier=identifier,
                        description=description,
                        instructions=instructions,
                        enabled=False,
                        revision=1,
                        version=now(),
                        source="official" if official else "package",
                        source_url=OFFICIAL_URL if official else "",
                        root=root,
                        files=[
                            SkillFile(path=path, bytes=len(content))
                            for path, content in files.items()
                        ],
                    )
                )
            except BaseException:
                shutil.rmtree(self.directory / root, ignore_errors=True)
                raise

    async def delete(self, id: str) -> None:
        async with self.lock:
            item = await self.get(id)
            async with self.store.lock:
                await self.store.connection.execute(
                    "DELETE FROM tide_skills WHERE id=?", (id,)
                )
                await self.store.connection.commit()
            shutil.rmtree(self.directory / item.root)
