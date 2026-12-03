import socket

import pytest
from langsmith import tracing_context


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    def reject_network(*args, **kwargs):
        raise AssertionError("Agent foundation tests must not connect to the network")

    monkeypatch.setattr(socket.socket, "connect", reject_network)
    with tracing_context(enabled=False):
        yield
