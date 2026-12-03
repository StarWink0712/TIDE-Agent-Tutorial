"""Bounded arithmetic expressions, without Python evaluation or host access."""

import ast
import math
import operator
from collections.abc import Callable

from langchain_core.tools import ToolException

BINARY: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: math.pow,
}
FUNCTIONS: dict[str, Callable[[float], float]] = {
    "sqrt": math.sqrt,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "abs": abs,
    "sin": math.sin,
    "cos": math.cos,
}


def calculate(expression: str) -> float:
    def visit(node: ast.AST) -> float:
        if (
            isinstance(node, ast.Constant)
            and isinstance(node.value, (int, float))
            and not isinstance(node.value, bool)
        ):
            value = float(node.value)
        elif isinstance(node, ast.Name) and node.id in {"pi", "e"}:
            value = math.pi if node.id == "pi" else math.e
        elif isinstance(node, ast.UnaryOp) and isinstance(
            node.op, (ast.UAdd, ast.USub)
        ):
            value = visit(node.operand) * (-1 if isinstance(node.op, ast.USub) else 1)
        elif isinstance(node, ast.BinOp) and type(node.op) in BINARY:
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > 100:
                raise ValueError("exponent")
            value = BINARY[type(node.op)](left, right)
        elif (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in FUNCTIONS
            and len(node.args) == 1
            and not node.keywords
        ):
            value = FUNCTIONS[node.func.id](visit(node.args[0]))
        else:
            raise ValueError("expression")
        if not math.isfinite(value) or abs(value) > 1e100:
            raise ValueError("range")
        return value

    try:
        if len(expression) > 500:
            raise ValueError("length")
        tree = ast.parse(expression, mode="eval")
        if len(list(ast.walk(tree))) > 128:
            raise ValueError("complexity")
        return visit(tree.body)
    except (SyntaxError, ValueError, OverflowError, ZeroDivisionError, RecursionError):
        raise ToolException(
            "算式无效或超出计算范围；支持四则运算、幂及常用单参数数学函数。"
        ) from None
