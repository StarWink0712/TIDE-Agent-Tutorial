"""Validated process settings; model credentials are not startup settings."""

from pydantic import BaseModel, ConfigDict, Field


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    port: int = Field(default=8766, ge=1024, le=65535)
    business_port: int | None = Field(default=None, ge=1024, le=65535)

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self.port}"
