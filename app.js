"use strict";

const STORAGE_KEY = "tehtavapyora:v1";
const COLORS = ["#ff6b4a", "#ffb547", "#4cc9a6", "#4b8bff", "#a46bff", "#ff7ab8", "#2ec4d6", "#8bc34a"];
const SPIN_MS = 5200;

const els = {
  wheel: document.getElementById("wheel"),
  spinBtn: document.getElementById("spinBtn"),
  hint: document.getElementById("hint"),
  count: document.getElementById("count"),
  addForm: document.getElementById("addForm"),
  taskInput: document.getElementById("taskInput"),
  taskList: document.getElementById("taskList"),
  bulkInput: document.getElementById("bulkInput"),
  bulkAdd: document.getElementById("bulkAdd"),
  doneList: document.getElementById("doneList"),
  doneEmpty: document.getElementById("doneEmpty"),
  clearDone: document.getElementById("clearDone"),
  result: document.getElementById("result"),
  resultTitle: document.getElementById("resultTitle"),
  markDone: document.getElementById("markDone"),
  spinAgain: document.getElementById("spinAgain"),
  closeResult: document.getElementById("closeResult"),
  confetti: document.getElementById("confetti"),
};

const ctx = els.wheel.getContext("2d");

let state = loadState();
let rotation = 0;
let spinning = false;
let pickedId = null;
let audioCtx = null;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.tasks) && Array.isArray(saved.done)) return saved;
  } catch (_) { /* ignore broken storage */ }
  return { tasks: [], done: [], nextColor: 0 };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function addTask(text) {
  if (spinning) return false;
  const clean = text.replace(/\s+/g, " ").trim().replace(/^(?:[-*•]\s*|\d+[.)]\s+|\[[ xX]?\]\s*)+/, "").trim().slice(0, 80);
  if (!clean) return false;
  if (state.tasks.some((t) => t.text.toLowerCase() === clean.toLowerCase())) return false;
  state.tasks.push({ id: newId(), text: clean, color: COLORS[state.nextColor % COLORS.length] });
  state.nextColor += 1;
  return true;
}

function removeTask(id) {
  state.tasks = state.tasks.filter((t) => t.id !== id);
}

function completeTask(id) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;
  removeTask(id);
  state.done.unshift({ id: task.id, text: task.text, doneAt: new Date().toISOString() });
  state.done = state.done.slice(0, 50);
}

function restoreTask(id) {
  const item = state.done.find((d) => d.id === id);
  if (!item || !addTask(item.text)) return;
  state.done = state.done.filter((d) => d.id !== id);
}

/* ---------- Wheel drawing ---------- */

function setupCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const size = els.wheel.clientWidth || 360;
  els.wheel.width = Math.round(size * dpr);
  els.wheel.height = Math.round(size * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawWheel();
}

function fitText(text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxWidth) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}

function drawWheel() {
  const size = els.wheel.clientWidth || 360;
  const c = size / 2;
  const r = c - 6;
  ctx.clearRect(0, 0, size, size);

  const tasks = state.tasks;
  if (tasks.length === 0) {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fillStyle = "#e9ebf1";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    return;
  }

  const seg = (Math.PI * 2) / tasks.length;
  const fontSize = Math.max(12, Math.min(22, size / 18));
  ctx.font = `600 ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textBaseline = "middle";

  tasks.forEach((task, i) => {
    const start = rotation + i * seg;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, r, start, start + seg);
    ctx.closePath();
    ctx.fillStyle = task.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(start + seg / 2);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 3;
    const inner = r * 0.2;
    const label = fitText(task.text, r - inner - 14);
    ctx.fillText(label, r - 14, 0);
    ctx.restore();
  });

  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
}

/* ---------- Spinning ---------- */

function randomInt(max) {
  if (window.crypto && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function easeOut(t) {
  return 1 - Math.pow(1 - t, 4);
}

function tick() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.value = 900;
    gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.04);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
  } catch (_) { /* sound is optional */ }
}

function spin() {
  const n = state.tasks.length;
  if (spinning || n === 0) return;
  spinning = true;
  render();

  const seg = (Math.PI * 2) / n;
  const index = randomInt(n);
  const jitter = (Math.random() - 0.5) * seg * 0.7;
  const pointerAngle = -Math.PI / 2;
  const base = pointerAngle - (index + 0.5) * seg - jitter;
  const twoPi = Math.PI * 2;
  const delta = (((base - rotation) % twoPi) + twoPi) % twoPi;
  const startRot = rotation;
  const target = rotation + twoPi * (5 + randomInt(3)) + delta;
  const startTime = performance.now();
  let lastSegment = Math.floor((pointerAngle - rotation) / seg);

  const frame = (now) => {
    const t = Math.min(1, (now - startTime) / SPIN_MS);
    rotation = startRot + (target - startRot) * easeOut(t);
    drawWheel();
    const segment = Math.floor((pointerAngle - rotation) / seg);
    if (segment !== lastSegment) {
      lastSegment = segment;
      if (n > 1) tick();
    }
    if (t < 1) {
      requestAnimationFrame(frame);
    } else {
      rotation %= twoPi;
      spinning = false;
      showResult(state.tasks[index]);
    }
  };
  requestAnimationFrame(frame);
}

function showResult(task) {
  pickedId = task.id;
  els.resultTitle.textContent = task.text;
  els.result.hidden = false;
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
  launchConfetti();
  render();
  els.markDone.focus();
}

function hideResult() {
  els.result.hidden = true;
  pickedId = null;
  render();
}

/* ---------- Confetti ---------- */

function launchConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = els.confetti;
  const c = canvas.getContext("2d");
  const w = (canvas.width = window.innerWidth);
  const h = (canvas.height = window.innerHeight);
  const pieces = Array.from({ length: 140 }, () => ({
    x: w / 2 + (Math.random() - 0.5) * w * 0.3,
    y: h * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 14 - 4,
    size: 6 + Math.random() * 6,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    color: COLORS[randomInt(COLORS.length)],
  }));
  const start = performance.now();
  const step = (now) => {
    c.clearRect(0, 0, w, h);
    pieces.forEach((p) => {
      p.vy += 0.35;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      c.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      c.restore();
    });
    if (now - start < 2600) requestAnimationFrame(step);
    else c.clearRect(0, 0, w, h);
  };
  requestAnimationFrame(step);
}

/* ---------- Lists ---------- */

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("fi-FI", { day: "numeric", month: "numeric" }) +
    " klo " + d.toLocaleTimeString("fi-FI", { hour: "2-digit", minute: "2-digit" });
}

function makeButton(label, title, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "icon-btn";
  b.textContent = label;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("click", onClick);
  return b;
}

function render() {
  const n = state.tasks.length;
  els.count.textContent = n ? `(${n})` : "";
  els.spinBtn.disabled = spinning || n === 0;
  els.spinBtn.textContent = spinning ? "…" : "Pyöräytä";

  if (n === 0) els.hint.textContent = "Lisää ensin tehtäviä alle, niin pyörä täyttyy.";
  else if (n === 1) els.hint.textContent = "Lisää vielä toinen tehtävä, niin arvonnassa on järkeä.";
  else els.hint.textContent = spinning ? "Pyörä pyörii…" : "Paina keskeltä ja anna pyörän päättää.";

  els.taskList.replaceChildren(...state.tasks.map((task) => {
    const li = document.createElement("li");
    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = task.color;
    const text = document.createElement("span");
    text.className = "task-text";
    text.textContent = task.text;
    const del = makeButton("✕", `Poista: ${task.text}`, () => {
      if (spinning) return;
      removeTask(task.id);
      saveState();
      render();
      drawWheel();
    });
    del.disabled = spinning;
    li.append(sw, text, del);
    return li;
  }));

  els.doneList.replaceChildren(...state.done.map((item) => {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.className = "task-text";
    text.textContent = item.text;
    const date = document.createElement("span");
    date.className = "done-date";
    date.textContent = formatDate(item.doneAt);
    const back = makeButton("↩", `Palauta pyörään: ${item.text}`, () => {
      restoreTask(item.id);
      saveState();
      render();
      drawWheel();
    });
    li.append(text, date, back);
    return li;
  }));
  els.doneEmpty.hidden = state.done.length > 0;
  els.clearDone.hidden = state.done.length === 0;
}

/* ---------- Events ---------- */

els.addForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (spinning) return;
  if (addTask(els.taskInput.value)) {
    saveState();
    render();
    drawWheel();
  }
  els.taskInput.value = "";
  els.taskInput.focus();
});

els.bulkAdd.addEventListener("click", () => {
  if (spinning) return;
  let added = 0;
  els.bulkInput.value.split(/\r?\n/).forEach((line) => { if (addTask(line)) added += 1; });
  if (added) {
    saveState();
    render();
    drawWheel();
  }
  els.bulkInput.value = "";
  els.bulkAdd.textContent = added ? `Lisätty ${added}` : "Ei uusia tehtäviä";
  setTimeout(() => { els.bulkAdd.textContent = "Lisää kaikki"; }, 1800);
});

els.spinBtn.addEventListener("click", spin);

els.markDone.addEventListener("click", () => {
  if (pickedId) completeTask(pickedId);
  saveState();
  hideResult();
  drawWheel();
});

els.spinAgain.addEventListener("click", () => {
  hideResult();
  spin();
});

els.closeResult.addEventListener("click", hideResult);

els.result.addEventListener("click", (e) => {
  if (e.target === els.result) hideResult();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.result.hidden) hideResult();
});

els.clearDone.addEventListener("click", () => {
  if (!confirm("Tyhjennetäänkö tehtyjen lista?")) return;
  state.done = [];
  saveState();
  render();
});

window.addEventListener("resize", setupCanvas);

window.addEventListener("storage", (e) => {
  if (e.key !== STORAGE_KEY || spinning) return;
  state = loadState();
  render();
  drawWheel();
});

render();
setupCanvas();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
