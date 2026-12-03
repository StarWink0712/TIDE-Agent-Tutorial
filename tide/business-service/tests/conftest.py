import pytest

from tide_business.runtime.agent_worker import AgentWorker


@pytest.fixture(autouse=True)
def isolated_agent_worker(monkeypatch):
    """Business API tests don't launch another project's interpreter."""
    monkeypatch.setattr(AgentWorker, "command", lambda self: None)
