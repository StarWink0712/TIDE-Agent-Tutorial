from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr


class CredentialsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=256)
    password: SecretStr = Field(min_length=1, max_length=1024)
    remember: bool = False


class ConnectionSnapshot(BaseModel):
    model_config = ConfigDict(frozen=True)

    status: Literal[
        "disconnected", "connecting", "connected", "disconnecting", "failed"
    ] = "disconnected"
    error_code: str | None = None
    message: str | None = None
    updated_at: datetime | None = None


class DataConnectionStatus(BaseModel):
    username: str
    configured: bool
    credential_storage: Literal["none", "session", "keyring"]
    connection: ConnectionSnapshot
    sdk_version: str | None
    catalog_count: int
