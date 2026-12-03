"""Text extraction using maintained PDF, Word and spreadsheet libraries."""

from io import BytesIO
from itertools import islice
from pathlib import PurePosixPath
from zipfile import BadZipFile, ZipFile

from docx import Document
from langchain_core.tools import ToolException
from openpyxl import load_workbook
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from tide_agent.tools.workspace import TEXT_EXTENSIONS

MAX_TEXT = 200_000


def extract_document(name: str, data: bytes) -> str:
    suffix = PurePosixPath(name).suffix.lower()
    try:
        if suffix in TEXT_EXTENSIONS:
            return data.decode("utf-8-sig")[:MAX_TEXT]
        if suffix in {".docx", ".xlsx"}:
            with ZipFile(BytesIO(data)) as archive:
                if sum(info.file_size for info in archive.infolist()) > 30_000_000:
                    raise ToolException("文档解压后超过 30 MB。")
        if suffix == ".pdf":
            pdf = PdfReader(BytesIO(data))
            if pdf.is_encrypted:
                raise ToolException("请先解密 PDF 后再上传。")
            text = "\n\n".join(
                f"第 {index + 1} 页\n{page.extract_text() or ''}"
                for index, page in enumerate(islice(pdf.pages, 100))
            )
        elif suffix == ".docx":
            doc = Document(BytesIO(data))
            text = "\n".join(p.text for p in doc.paragraphs)
            for table in doc.tables:
                text += "\n" + "\n".join(
                    "\t".join(cell.text for cell in row.cells) for row in table.rows
                )
        elif suffix == ".xlsx":
            book = load_workbook(BytesIO(data), read_only=True, data_only=True)
            try:
                sections = []
                for sheet in book.worksheets[:10]:
                    rows = [
                        "\t".join("" if cell is None else str(cell) for cell in row)
                        for row in sheet.iter_rows(
                            max_row=1000, max_col=30, values_only=True
                        )
                        if any(cell is not None for cell in row)
                    ]
                    sections.append(f"工作表：{sheet.title}\n" + "\n".join(rows))
                text = "\n\n".join(sections)
            finally:
                book.close()
        else:
            raise ToolException("该格式暂不能提取正文；支持文本、PDF、DOCX 和 XLSX。")
    except (UnicodeError, BadZipFile, PdfReadError, ValueError, KeyError):
        raise ToolException("无法解析该文档，请检查格式或重新导出。") from None
    return text[:MAX_TEXT]
