"""Conversation-scoped uploaded and generated files, never arbitrary host paths."""

import base64
import binascii
import hashlib
import shutil
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from uuid import uuid4

from tide_agent.errors import AgentError
from tide_agent.tools.contracts import FileUpload, WorkspaceFile

MAX_FILE_BYTES = 5_000_000
TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".py", ".yaml", ".yml"}
EXTENSIONS = TEXT_EXTENSIONS | {".pdf", ".docx", ".xlsx", ".png"}


class ConversationFiles:
    # 学习入口：第 07 章。这是实体“对话文件夹”，存上传资料、CSV、脚本与运行结果。
    # conversation_id 的摘要用于稳定目录名，不是文件内容加密。
    # path() 统一检查相对路径和链接，文件工具的读写不能跳出当前对话目录。
    def __init__(self, data: Path, conversation_id: str) -> None:
        self.root = (
            data
            / "agent-workspaces"
            / hashlib.sha256(conversation_id.encode()).hexdigest()
        )

    def path(self, name: str) -> Path:
        # name 来自用户/模型，不能直接拼接后打开；../ 和符号链接都可能绕过普通拼接。
        relative = PurePosixPath(name)
        if (
            not name
            or len(name) > 160
            or "\\" in name
            or "\x00" in name
            or relative.is_absolute()
            or any(len(part.encode()) > 255 for part in relative.parts)
            or any(
                part in {"..", "."} or part.startswith(".") for part in relative.parts
            )
            or relative.suffix.lower() not in EXTENSIONS
        ):
            raise AgentError("VALIDATION_ERROR", "文件路径或格式不受支持。", 422)
        path = self.root.joinpath(*relative.parts)
        if not path.resolve().is_relative_to(self.root.resolve()):
            raise AgentError("FORBIDDEN", "文件超出当前对话工作区。", 403)
        if self.root.is_symlink() or any(
            parent.is_symlink()
            for parent in (path, *path.parents)
            if parent != self.root.parent
        ):
            raise AgentError("FORBIDDEN", "不允许通过链接访问文件。", 403)
        return path

    def list(self) -> list[WorkspaceFile]:
        if not self.root.exists():
            return []
        result = []
        for path in sorted(self.root.rglob("*")):
            if (
                path.is_file()
                and not path.is_symlink()
                and path.suffix.lower() in EXTENSIONS
            ):
                self.path(path.relative_to(self.root).as_posix())
                result.append(self.describe(path))
        return result

    def describe(self, path: Path) -> WorkspaceFile:
        stat = path.stat()
        return WorkspaceFile(
            name=path.relative_to(self.root).as_posix(),
            size=stat.st_size,
            updated_at=datetime.fromtimestamp(stat.st_mtime, UTC).isoformat(),
        )

    def read(self, name: str) -> bytes:
        path = self.path(name)
        if not path.is_file():
            raise AgentError("NOT_FOUND", "当前对话中没有该文件。", 404)
        if path.stat().st_size > MAX_FILE_BYTES:
            raise AgentError("VALIDATION_ERROR", "文件超过 5 MB。", 413)
        return path.read_bytes()

    def write(
        self, name: str, data: bytes, *, overwrite: bool = False
    ) -> WorkspaceFile:
        path = self.path(name)
        if path.exists() and not overwrite:
            raise AgentError("CONFLICT", "同名文件已存在，请修改文件名。", 409)
        if len(data) > MAX_FILE_BYTES:
            raise AgentError("VALIDATION_ERROR", "文件超过 5 MB。", 413)
        files = self.list()
        replaced = next((item.size for item in files if item.name == name), 0)
        if (not path.exists() and len(files) >= 100) or sum(
            item.size for item in files
        ) - replaced + len(data) > 30_000_000:
            raise AgentError(
                "VALIDATION_ERROR", "当前对话文件最多 100 个、合计 30 MB。", 413
            )
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = path.with_name(f".{uuid4().hex}.tmp")
        try:
            with temporary.open("xb") as stream:
                temporary.chmod(0o600)
                stream.write(data)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        return self.describe(path)

    def upload(self, body: FileUpload) -> WorkspaceFile:
        try:
            data = base64.b64decode(body.data, validate=True)
        except (ValueError, binascii.Error):
            raise AgentError("VALIDATION_ERROR", "文件编码无效。", 422) from None
        return self.write(body.name, data)

    def remove_all(self) -> None:
        if self.root.is_symlink():
            raise AgentError("FORBIDDEN", "工作区目录无效。", 403)
        if self.root.exists():
            shutil.rmtree(self.root)
