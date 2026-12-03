"""Evaluador matemático seguro basado en el AST de Python.

No usa eval(): la expresión se analiza con ``ast.parse`` y solo se permiten
números, la variable ``x``, constantes y una lista cerrada de funciones.
"""
from __future__ import annotations

import ast
import math
import operator
import re
from typing import Callable

MAX_LENGTH = 200
MAX_NODES = 120
MAX_EXPONENT = 1000
MAX_FACTORIAL = 170


class EvaluationError(ValueError):
    """Error de sintaxis o de dominio al evaluar una expresión."""


CONSTANTS: dict[str, float] = {"pi": math.pi, "e": math.e, "tau": math.tau}


def _factorial(n: float) -> float:
    if n < 0 or n != int(n):
        raise EvaluationError("factorial solo acepta enteros no negativos")
    if n > MAX_FACTORIAL:
        raise EvaluationError(f"factorial limitado a {MAX_FACTORIAL}")
    return float(math.factorial(int(n)))


def _log(value: float, base: float | None = None) -> float:
    return math.log(value) if base is None else math.log(value, base)


FUNCTIONS: dict[str, Callable[..., float]] = {
    "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "asin": math.asin, "acos": math.acos, "atan": math.atan,
    "sinh": math.sinh, "cosh": math.cosh, "tanh": math.tanh,
    "sqrt": math.sqrt, "cbrt": lambda v: math.copysign(abs(v) ** (1 / 3), v),
    "exp": math.exp, "ln": math.log, "log": _log,
    "log10": math.log10, "log2": math.log2,
    "abs": abs, "floor": math.floor, "ceil": math.ceil, "round": round,
    "fact": _factorial,
}


def _power(base: float, exponent: float) -> float:
    if abs(exponent) > MAX_EXPONENT:
        raise EvaluationError("exponente demasiado grande")
    if base < 0 and exponent != int(exponent):
        # Raíces impares de negativos, p. ej. x^(1/3)
        inverse = 1 / exponent
        if abs(inverse - round(inverse)) < 1e-9 and round(inverse) % 2 == 1:
            return -((-base) ** exponent)
        raise EvaluationError("potencia no definida en los reales")
    return base ** exponent


BIN_OPS: dict[type, Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: _power,
}
UNARY_OPS: dict[type, Callable[[float], float]] = {ast.UAdd: operator.pos, ast.USub: operator.neg}

_IMPLICIT_NUM = re.compile(r"(?<![A-Za-z_\d.])(\d+\.?\d*(?:e[+-]?\d+)?)\s*(?!e[+-]?\d)([A-Za-z(])")
_IMPLICIT_PAREN = re.compile(r"\)\s*([A-Za-z\d(])")


def normalize(expression: str) -> str:
    """Convierte notación de calculadora a sintaxis de Python."""
    expr = expression.strip().lower()
    expr = expr.replace("×", "*").replace("÷", "/").replace("−", "-").replace("π", "pi")
    expr = expr.replace("^", "**").replace(",", ",")
    # Factorial postfijo: 5! -> fact(5)
    expr = re.sub(r"(\d+(?:\.\d+)?|\w+|\([^()]*\))!", r"fact(\1)", expr)
    expr = _IMPLICIT_NUM.sub(r"\1*\2", expr)
    expr = _IMPLICIT_PAREN.sub(r")*\1", expr)
    return expr


def parse(expression: str) -> ast.Expression:
    if not expression or not expression.strip():
        raise EvaluationError("la expresión está vacía")
    if len(expression) > MAX_LENGTH:
        raise EvaluationError(f"la expresión supera {MAX_LENGTH} caracteres")
    try:
        tree = ast.parse(normalize(expression), mode="eval")
    except SyntaxError as exc:
        raise EvaluationError("sintaxis inválida") from exc
    if sum(1 for _ in ast.walk(tree)) > MAX_NODES:
        raise EvaluationError("la expresión es demasiado compleja")
    _validate(tree.body)
    return tree


def _validate(node: ast.AST) -> None:
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise EvaluationError("solo se permiten números")
    elif isinstance(node, ast.Name):
        if node.id != "x" and node.id not in CONSTANTS:
            raise EvaluationError(f"nombre desconocido: {node.id}")
    elif isinstance(node, ast.BinOp):
        if type(node.op) not in BIN_OPS:
            raise EvaluationError("operador no permitido")
        _validate(node.left)
        _validate(node.right)
    elif isinstance(node, ast.UnaryOp):
        if type(node.op) not in UNARY_OPS:
            raise EvaluationError("operador no permitido")
        _validate(node.operand)
    elif isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in FUNCTIONS:
            raise EvaluationError("función no permitida")
        if node.keywords or not 1 <= len(node.args) <= 2:
            raise EvaluationError("argumentos inválidos")
        for arg in node.args:
            _validate(arg)
    else:
        raise EvaluationError("expresión no permitida")


def _eval(node: ast.AST, x: float | None) -> float:
    if isinstance(node, ast.Constant):
        return float(node.value)
    if isinstance(node, ast.Name):
        if node.id == "x":
            if x is None:
                raise EvaluationError("la variable x solo se usa al graficar")
            return x
        return CONSTANTS[node.id]
    if isinstance(node, ast.BinOp):
        return BIN_OPS[type(node.op)](_eval(node.left, x), _eval(node.right, x))
    if isinstance(node, ast.UnaryOp):
        return UNARY_OPS[type(node.op)](_eval(node.operand, x))
    if isinstance(node, ast.Call):
        args = [_eval(a, x) for a in node.args]
        return float(FUNCTIONS[node.func.id](*args))
    raise EvaluationError("expresión no permitida")  # pragma: no cover


def evaluate_tree(tree: ast.Expression, x: float | None = None) -> float:
    try:
        result = _eval(tree.body, x)
    except EvaluationError:
        raise
    except ZeroDivisionError as exc:
        raise EvaluationError("división entre cero") from exc
    except (ValueError, OverflowError, TypeError) as exc:
        raise EvaluationError("resultado fuera de dominio") from exc
    if isinstance(result, complex) or math.isnan(result) or math.isinf(result):
        raise EvaluationError("resultado fuera de dominio")
    return result


def evaluate(expression: str, x: float | None = None) -> float:
    return evaluate_tree(parse(expression), x)


def uses_x(tree: ast.Expression) -> bool:
    return any(isinstance(n, ast.Name) and n.id == "x" for n in ast.walk(tree))


def sample(expression: str, x_min: float, x_max: float, points: int) -> list[list[float | None]]:
    """Devuelve pares [x, y]; y es None donde la función no está definida."""
    tree = parse(expression)
    step = (x_max - x_min) / (points - 1)
    data: list[list[float | None]] = []
    for i in range(points):
        x = x_min + i * step
        try:
            y: float | None = evaluate_tree(tree, x)
        except EvaluationError:
            y = None
        data.append([round(x, 10), y])
    return data
