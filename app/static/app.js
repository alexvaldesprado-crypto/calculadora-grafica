"use strict";

/* ---------- Tema ---------- */
const root = document.documentElement;
const savedTheme = (() => { try { return localStorage.getItem("theme"); } catch { return null; } })();
const themeBtn = document.getElementById("theme-toggle");
function applyTheme(t) { root.dataset.theme = t; themeBtn.textContent = t === "dark" ? "☀️" : "🌙"; }
applyTheme(savedTheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
themeBtn.addEventListener("click", () => {
  applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  draw();
});

/* ---------- API ---------- */
async function api(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail) ? data.detail.map(d => d.msg).join(", ") : data.detail;
    throw new Error(detail || `Error ${res.status}`);
  }
  return data;
}

const fmt = (n) => {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) >= 1e12 || (Math.abs(n) < 1e-6 && n !== 0)) return n.toExponential(8).replace(/\.?0+e/, "e");
  return String(parseFloat(n.toPrecision(12)));
};

/* ---------- Calculadora ---------- */
const exprEl = document.getElementById("expr");
const resultEl = document.getElementById("result");
const historyLine = document.getElementById("history-line");
const historyList = document.getElementById("history-list");
let ans = 0;
let history = [];

function insert(text) {
  const start = exprEl.selectionStart ?? exprEl.value.length;
  const end = exprEl.selectionEnd ?? exprEl.value.length;
  exprEl.value = exprEl.value.slice(0, start) + text + exprEl.value.slice(end);
  const pos = start + text.length;
  exprEl.focus();
  exprEl.setSelectionRange(pos, pos);
}

function showResult(text, isError = false) {
  resultEl.textContent = text;
  resultEl.classList.toggle("error", isError);
  resultEl.classList.remove("pop");
  void resultEl.offsetWidth;
  resultEl.classList.add("pop");
}

async function calculate() {
  const expression = exprEl.value.trim();
  if (!expression) return;
  if (/\bx\b/i.test(expression)) {
    plotFromCalculator(expression);
    return;
  }
  try {
    const { result } = await api("/api/calculate", { expression });
    ans = result;
    historyLine.textContent = `${expression} =`;
    showResult(fmt(result));
    addHistory(expression, result);
  } catch (err) {
    showResult(err.message, true);
  }
}

function addHistory(expression, result) {
  history.unshift({ expression, result });
  history = history.slice(0, 30);
  renderHistory();
}

function renderHistory() {
  historyList.innerHTML = "";
  if (!history.length) {
    historyList.innerHTML = '<li class="empty">Tus cálculos aparecerán aquí</li>';
    return;
  }
  for (const item of history) {
    const li = document.createElement("li");
    const a = document.createElement("span");
    const b = document.createElement("span");
    a.textContent = item.expression;
    b.textContent = fmt(item.result);
    li.append(a, b);
    li.title = "Usar esta expresión";
    li.addEventListener("click", () => { exprEl.value = item.expression; exprEl.focus(); });
    historyList.append(li);
  }
}

document.getElementById("clear-history").addEventListener("click", () => { history = []; renderHistory(); });

document.getElementById("keypad").addEventListener("click", (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) return;
  if (btn.dataset.k) return insert(btn.dataset.k);
  switch (btn.dataset.action) {
    case "clear": exprEl.value = ""; historyLine.innerHTML = "&nbsp;"; showResult("0"); exprEl.focus(); break;
    case "back": {
      const s = exprEl.selectionStart ?? exprEl.value.length;
      if (s > 0) { exprEl.value = exprEl.value.slice(0, s - 1) + exprEl.value.slice(s); exprEl.setSelectionRange(s - 1, s - 1); }
      exprEl.focus();
      break;
    }
    case "ans": insert(fmt(ans)); break;
    case "equals": calculate(); break;
    case "plot": if (exprEl.value.trim()) plotFromCalculator(exprEl.value.trim()); break;
  }
});

exprEl.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") { ev.preventDefault(); calculate(); }
  if (ev.key === "Escape") { exprEl.value = ""; showResult("0"); }
});

/* ---------- Graficador ---------- */
const COLORS = ["#7c5cff", "#22d3a6", "#ff6b8b", "#f5a524", "#3fa9f5"];
const canvas = document.getElementById("plot");
const ctx = canvas.getContext("2d");
const coordsEl = document.getElementById("coords");
const errorEl = document.getElementById("plot-error");
const fnList = document.getElementById("fn-list");
const xminEl = document.getElementById("xmin");
const xmaxEl = document.getElementById("xmax");

const DEFAULT_VIEW = { xmin: -10, xmax: 10, ymin: -6, ymax: 6 };
let view = { ...DEFAULT_VIEW };
let series = [];          // [{expression, color, points}]
let fetchTimer = null;
let requestId = 0;

function addFnRow(value = "") {
  if (fnList.children.length >= COLORS.length) return;
  const row = document.createElement("div");
  row.className = "fn-row";
  row.innerHTML = `<span class="swatch"></span><span class="label"></span>
    <input type="text" spellcheck="false" placeholder="p. ej. sin(x)" aria-label="Función">
    <button type="button" class="remove" aria-label="Quitar función" title="Quitar">✕</button>`;
  row.querySelector("input").value = value;
  row.querySelector(".remove").addEventListener("click", () => {
    row.remove();
    if (!fnList.children.length) addFnRow();
    relabel();
    refresh();
  });
  fnList.append(row);
  relabel();
  return row;
}

function relabel() {
  [...fnList.children].forEach((row, i) => {
    row.querySelector(".swatch").style.background = COLORS[i];
    row.querySelector(".label").textContent = `f${i + 1}(x) =`;
  });
}

function expressions() {
  return [...fnList.querySelectorAll("input")].map(i => i.value.trim()).filter(Boolean);
}

function plotFromCalculator(expression) {
  const inputs = [...fnList.querySelectorAll("input")];
  const empty = inputs.find(i => !i.value.trim());
  if (empty) empty.value = expression;
  else if (inputs.length < COLORS.length) addFnRow(expression);
  else inputs[inputs.length - 1].value = expression;
  refresh(true);
  document.querySelector(".plotter").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function refresh(autoY = false) {
  const exprs = expressions();
  errorEl.hidden = true;
  fnList.querySelectorAll("input").forEach(i => i.classList.remove("invalid"));
  if (!exprs.length) { series = []; draw(); return; }
  const id = ++requestId;
  const points = Math.min(2000, Math.max(200, Math.round(canvas.clientWidth * 1.5)));
  try {
    const data = await api("/api/plot", { expressions: exprs, x_min: view.xmin, x_max: view.xmax, points });
    if (id !== requestId) return;
    const colorFor = new Map();
    [...fnList.querySelectorAll("input")].forEach((inp, i) => { if (inp.value.trim()) colorFor.set(inp.value.trim(), COLORS[i]); });
    series = data.series.map(s => ({ ...s, color: colorFor.get(s.expression) }));
    if (autoY) fitY();
    draw();
  } catch (err) {
    if (id !== requestId) return;
    errorEl.textContent = err.message;
    errorEl.hidden = false;
    const bad = err.message.split(":")[0];
    fnList.querySelectorAll("input").forEach(i => { if (i.value.trim() === bad) i.classList.add("invalid"); });
  }
}

function fitY() {
  const ys = series.flatMap(s => s.points.map(p => p[1]).filter(y => y !== null)).sort((a, b) => a - b);
  if (!ys.length) return;
  let lo = ys[Math.floor(ys.length * 0.02)];
  let hi = ys[Math.ceil(ys.length * 0.98) - 1];
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  view.ymin = lo - pad;
  view.ymax = hi + pad;
}

function scheduleRefresh() {
  clearTimeout(fetchTimer);
  fetchTimer = setTimeout(() => refresh(false), 120);
}

function syncRangeInputs() {
  xminEl.value = +view.xmin.toPrecision(6);
  xmaxEl.value = +view.xmax.toPrecision(6);
}

/* Dibujo */
function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }

function niceStep(range, target) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const X = x => (x - view.xmin) / (view.xmax - view.xmin) * w;
  const Y = y => h - (y - view.ymin) / (view.ymax - view.ymin) * h;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = css("--key");
  ctx.fillRect(0, 0, w, h);

  // Cuadrícula y etiquetas
  const sx = niceStep(view.xmax - view.xmin, w / 80);
  const sy = niceStep(view.ymax - view.ymin, h / 60);
  ctx.lineWidth = 1;
  ctx.strokeStyle = css("--grid");
  ctx.fillStyle = css("--muted");
  ctx.font = "11px JetBrains Mono, monospace";
  ctx.beginPath();
  for (let x = Math.ceil(view.xmin / sx) * sx; x <= view.xmax; x += sx) { ctx.moveTo(X(x) + .5, 0); ctx.lineTo(X(x) + .5, h); }
  for (let y = Math.ceil(view.ymin / sy) * sy; y <= view.ymax; y += sy) { ctx.moveTo(0, Y(y) + .5); ctx.lineTo(w, Y(y) + .5); }
  ctx.stroke();

  const axisX = Math.min(Math.max(X(0), 0), w);
  const axisY = Math.min(Math.max(Y(0), 0), h);
  ctx.strokeStyle = css("--axis");
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, axisY); ctx.lineTo(w, axisY);
  ctx.moveTo(axisX, 0); ctx.lineTo(axisX, h);
  ctx.stroke();

  ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (let x = Math.ceil(view.xmin / sx) * sx; x <= view.xmax; x += sx) {
    if (Math.abs(x) < sx / 2 || X(x) < 14 || X(x) > w - 14) continue;
    ctx.fillText(fmt(+x.toPrecision(10)), X(x), Math.min(axisY + 4, h - 14));
  }
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let y = Math.ceil(view.ymin / sy) * sy; y <= view.ymax; y += sy) {
    if (Math.abs(y) < sy / 2 || Y(y) < 8 || Y(y) > h - 8) continue;
    ctx.fillText(fmt(+y.toPrecision(10)), Math.max(axisX - 4, 30), Y(y));
  }

  // Curvas
  const jump = (view.ymax - view.ymin) * 3;
  for (const s of series) {
    ctx.strokeStyle = s.color || COLORS[0];
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.beginPath();
    let pen = false, prev = null;
    for (const [x, y] of s.points) {
      if (y === null || (prev !== null && Math.abs(y - prev) > jump)) { pen = false; prev = y; continue; }
      const px = X(x), py = Math.max(-1e4, Math.min(1e4, Y(y)));
      pen ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      pen = true; prev = y;
    }
    ctx.stroke();
  }

  // Leyenda
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.font = "600 12px JetBrains Mono, monospace";
  series.forEach((s, i) => {
    const y = 16 + i * 20;
    ctx.fillStyle = s.color; ctx.fillRect(12, y - 2, 14, 4);
    ctx.fillStyle = css("--text"); ctx.fillText(`y = ${s.expression}`, 32, y);
  });
}

/* Interacción: arrastrar y zoom */
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, view: { ...view } };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = view.xmin + (e.clientX - rect.left) / rect.width * (view.xmax - view.xmin);
  const my = view.ymax - (e.clientY - rect.top) / rect.height * (view.ymax - view.ymin);
  coordsEl.hidden = false;
  coordsEl.textContent = `x: ${fmt(+mx.toPrecision(4))}  y: ${fmt(+my.toPrecision(4))}`;
  if (!drag) return;
  const dx = (e.clientX - drag.x) / rect.width * (drag.view.xmax - drag.view.xmin);
  const dy = (e.clientY - drag.y) / rect.height * (drag.view.ymax - drag.view.ymin);
  view = { xmin: drag.view.xmin - dx, xmax: drag.view.xmax - dx, ymin: drag.view.ymin + dy, ymax: drag.view.ymax + dy };
  syncRangeInputs();
  draw();
  scheduleRefresh();
});
const endDrag = () => { drag = null; canvas.classList.remove("dragging"); };
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("pointerleave", () => { coordsEl.hidden = true; });

function zoom(factor, cx = 0.5, cy = 0.5) {
  const fx = view.xmin + cx * (view.xmax - view.xmin);
  const fy = view.ymax - cy * (view.ymax - view.ymin);
  const nxr = (view.xmax - view.xmin) * factor, nyr = (view.ymax - view.ymin) * factor;
  if (nxr < 1e-6 || nxr > 1e5) return;
  view = { xmin: fx - cx * nxr, xmax: fx + (1 - cx) * nxr, ymax: fy + cy * nyr, ymin: fy - (1 - cy) * nyr };
  syncRangeInputs();
  draw();
  scheduleRefresh();
}
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
}, { passive: false });

document.getElementById("zoom-in").addEventListener("click", () => zoom(1 / 1.4));
document.getElementById("zoom-out").addEventListener("click", () => zoom(1.4));
document.getElementById("reset-view").addEventListener("click", () => {
  view = { ...DEFAULT_VIEW }; syncRangeInputs(); refresh(true);
});
document.getElementById("download").addEventListener("click", () => {
  const a = document.createElement("a");
  a.download = "grafica-grupo1-vibecoding.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
});

document.getElementById("add-fn").addEventListener("click", () => addFnRow()?.querySelector("input").focus());
document.querySelectorAll("[data-preset]").forEach(b => b.addEventListener("click", () => plotFromCalculator(b.dataset.preset)));
document.getElementById("fn-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const xmin = parseFloat(xminEl.value), xmax = parseFloat(xmaxEl.value);
  if (Number.isFinite(xmin) && Number.isFinite(xmax) && xmin < xmax) { view.xmin = xmin; view.xmax = xmax; }
  refresh(true);
});

new ResizeObserver(() => { resizeCanvas(); draw(); }).observe(canvas);

/* Inicio */
addFnRow("sin(x)");
addFnRow("x^2 / 4");
resizeCanvas();
refresh(true);
