from sqlalchemy import Integer, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class PreferencesBase(DeclarativeBase):
    pass


class WorkspaceRow(PreferencesBase):
    __tablename__ = "preferences_workspace"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False)
    document_json: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[str | None] = mapped_column(Text)
    migration_source: Mapped[str | None] = mapped_column(Text)
