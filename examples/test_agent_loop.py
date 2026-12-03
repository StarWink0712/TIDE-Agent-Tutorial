"""Check the two decision paths without contacting a model provider."""

import asyncio
import socket
from unittest.mock import patch

from agent_loop import run_example


def test_approved_tool_returns_to_model_and_saves_checkpoint() -> None:
    # 禁用真实 socket，保证这个机制实验不依赖外网或付费模型。
    # 看调用次数与消息角色，比只断言回答中有“完成”更能证明链路真的走通。
    with patch.object(socket.socket, "connect", side_effect=AssertionError("Network")):
        result = asyncio.run(run_example())
    assert result["interrupted"]
    assert result["calls_before_decision"] == 0
    assert result["calls_after_decision"] == 1
    assert result["message_roles"] == ["human", "ai", "tool", "ai"]
    assert "DEMO.copper" in result["tool_results"][0]
    assert result["checkpoint_saved"]


def test_rejected_tool_is_not_executed() -> None:
    # 拒绝后框架可以继续回答，但真实工具函数必须零调用，这是要验证的行为。
    with patch.object(socket.socket, "connect", side_effect=AssertionError("Network")):
        result = asyncio.run(run_example("reject"))
    assert result["interrupted"]
    assert result["calls_before_decision"] == 0
    assert result["calls_after_decision"] == 0
    assert "DEMO.copper" not in str(result["tool_results"])
    assert result["checkpoint_saved"]
