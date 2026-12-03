"""API de la Calculadora Gráfica - Grupo 1 Vibe-Coding."""
from __future__ import annotations

import math
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

from . import evaluator
from .evaluator import EvaluationError

STATIC_DIR = Path(__file__).parent / "static"

app = FastAPI(
    title="Calculadora Gráfica · Grupo 1 Vibe-Coding",
    version="1.0.0",
    description="API REST para operaciones, evaluación segura de expresiones y gráficas de funciones.",
)


class CalculateRequest(BaseModel):
    expression: str = Field(..., max_length=evaluator.MAX_LENGTH, examples=["2^10 + sqrt(16)"])


class CalculateResponse(BaseModel):
    expression: str
    result: float


class OperationRequest(BaseModel):
    a: float
    b: float
    op: Literal["add", "subtract", "multiply", "divide", "power", "modulo"]


class OperationResponse(BaseModel):
    a: float
    b: float
    op: str
    result: float


class PlotRequest(BaseModel):
    expressions: list[str] = Field(..., min_length=1, max_length=5, examples=[["sin(x)", "x^2"]])
    x_min: float = -10
    x_max: float = 10
    points: int = Field(400, ge=10, le=2000)

    @model_validator(mode="after")
    def check_range(self) -> "PlotRequest":
        if not (math.isfinite(self.x_min) and math.isfinite(self.x_max)) or self.x_min >= self.x_max:
            raise ValueError("x_min debe ser menor que x_max")
        if self.x_max - self.x_min > 1e6:
            raise ValueError("el rango es demasiado grande")
        return self


class Series(BaseModel):
    expression: str
    points: list[list[float | None]]


class PlotResponse(BaseModel):
    x_min: float
    x_max: float
    series: list[Series]


def _bad_request(exc: EvaluationError) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/functions")
def functions() -> dict[str, list[str]]:
    return {"functions": sorted(evaluator.FUNCTIONS), "constants": sorted(evaluator.CONSTANTS)}


@app.post("/api/calculate", response_model=CalculateResponse)
def calculate(req: CalculateRequest) -> CalculateResponse:
    try:
        result = evaluator.evaluate(req.expression)
    except EvaluationError as exc:
        raise _bad_request(exc) from exc
    return CalculateResponse(expression=req.expression, result=result)


@app.post("/api/operation", response_model=OperationResponse)
def operation(req: OperationRequest) -> OperationResponse:
    funcs = {
        "add": lambda a, b: a + b,
        "subtract": lambda a, b: a - b,
        "multiply": lambda a, b: a * b,
        "divide": lambda a, b: a / b,
        "power": evaluator._power,
        "modulo": lambda a, b: a % b,
    }
    try:
        result = float(funcs[req.op](req.a, req.b))
    except ZeroDivisionError as exc:
        raise HTTPException(status_code=400, detail="división entre cero") from exc
    except (EvaluationError, OverflowError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc) or "resultado fuera de dominio") from exc
    if not math.isfinite(result):
        raise HTTPException(status_code=400, detail="resultado fuera de dominio")
    return OperationResponse(a=req.a, b=req.b, op=req.op, result=result)


@app.post("/api/plot", response_model=PlotResponse)
def plot(req: PlotRequest) -> PlotResponse:
    series = []
    for expr in req.expressions:
        try:
            series.append(Series(expression=expr, points=evaluator.sample(expr, req.x_min, req.x_max, req.points)))
        except EvaluationError as exc:
            raise HTTPException(status_code=400, detail=f"{expr}: {exc}") from exc
    return PlotResponse(x_min=req.x_min, x_max=req.x_max, series=series)


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")
