import math

import pytest
from fastapi.testclient import TestClient

from app.evaluator import EvaluationError, evaluate
from app.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    "expr, expected",
    [
        ("2+3*4", 14),
        ("2^10", 1024),
        ("sqrt(16) + 1", 5),
        ("sin(pi/2)", 1),
        ("2pi", 2 * math.pi),
        ("3(2+1)", 9),
        ("5!", 120),
        ("log10(1000)", 3),
        ("ln(e)", 1),
        ("1e3 / 4", 250),
        ("-8^(1/3)", -2),
    ],
)
def test_evaluate(expr, expected):
    assert evaluate(expr) == pytest.approx(expected)


@pytest.mark.parametrize(
    "expr",
    ['__import__("os").system("ls")', "().__class__", "[1, 2]", "'a'", "9**9**9", "lambda: 1", "open('x')", "x.real", ""],
)
def test_rejects_unsafe_or_invalid(expr):
    with pytest.raises(EvaluationError):
        evaluate(expr, x=1.0)


def test_health():
    assert client.get("/api/health").json() == {"status": "ok"}


def test_calculate_endpoint():
    r = client.post("/api/calculate", json={"expression": "2^8 + sqrt(9)"})
    assert r.status_code == 200
    assert r.json()["result"] == 259


def test_calculate_division_by_zero():
    r = client.post("/api/calculate", json={"expression": "1/0"})
    assert r.status_code == 400
    assert "cero" in r.json()["detail"]


def test_calculate_rejects_x():
    assert client.post("/api/calculate", json={"expression": "x+1"}).status_code == 400


@pytest.mark.parametrize("op, expected", [("add", 7), ("subtract", 3), ("multiply", 10), ("divide", 2.5), ("power", 25), ("modulo", 1)])
def test_operation(op, expected):
    r = client.post("/api/operation", json={"a": 5, "b": 2, "op": op})
    assert r.status_code == 200
    assert r.json()["result"] == pytest.approx(expected)


def test_operation_divide_by_zero():
    assert client.post("/api/operation", json={"a": 1, "b": 0, "op": "divide"}).status_code == 400


def test_plot():
    r = client.post("/api/plot", json={"expressions": ["sin(x)", "x^2"], "x_min": -1, "x_max": 1, "points": 11})
    assert r.status_code == 200
    data = r.json()
    assert len(data["series"]) == 2
    sin_points = data["series"][0]["points"]
    assert len(sin_points) == 11
    assert sin_points[5][1] == pytest.approx(0)
    assert data["series"][1]["points"][0] == [-1, 1]


def test_plot_marks_undefined_points_as_null():
    r = client.post("/api/plot", json={"expressions": ["sqrt(x)"], "x_min": -1, "x_max": 1, "points": 11})
    assert r.status_code == 200
    ys = [p[1] for p in r.json()["series"][0]["points"]]
    assert ys[:5] == [None] * 5  # sqrt de negativos: no definida
    assert ys[5] == pytest.approx(0)
    assert ys[-1] == pytest.approx(1)


def test_plot_rejects_too_few_points():
    r = client.post("/api/plot", json={"expressions": ["x"], "points": 3})
    assert r.status_code == 422


def test_plot_invalid_expression():
    r = client.post("/api/plot", json={"expressions": ["sin(x"]})
    assert r.status_code == 400


def test_plot_invalid_range():
    assert client.post("/api/plot", json={"expressions": ["x"], "x_min": 5, "x_max": 1}).status_code == 422


def test_index_served():
    r = client.get("/")
    assert r.status_code == 200
    assert "Grupo 1" in r.text
