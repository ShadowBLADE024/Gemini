const STORAGE_KEY = "shadow_fit_mastery_v2";
const ENVOY_KEY = "shadow_fit_envoy_v1";

let doneSet = new Set([
  ...JSON.parse(localStorage.getItem("global_anatomical_manual_v1") || "[]"),
  ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")
]);

function loadEnvoyState() {
  try {
    const raw = JSON.parse(localStorage.getItem(ENVOY_KEY) || "{}");
    return {
      done: new Set(Array.isArray(raw.done) ? raw.done : []),
      bestMs: typeof raw.bestMs === "number" ? raw.bestMs : null
    };
  } catch {
    return { done: new Set(), bestMs: null };
  }
}

let envoyState = loadEnvoyState();

let currentView = "home";
let selectedDayIdx = new Date().getDay();
let todayMode = "hybrid";
let mapSide = "front";
let activeFilter = "All";
let activeEnvoyFilter = "All";
let currentModalKey = null;

// Hold Timer state
let timerPreset = 60;
let timerRemaining = 60;
let prepRemaining = 0;
let timerRunning = false;
let timerInterval = null;
let timerPairedId = null;

const CHECK_SVG = `<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`;
const CLOCK_SVG = `<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 15 15"/></svg>`;

const formById = (id) => FORMS.find((f) => f.id === id);
const envoyById = (id) => ENVOY_DRILLS.find((d) => d.id === id);

function toast(msg, cls = "") {
  const wrap = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast " + cls;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-8px)";
    el.style.transition = "all .22s";
    setTimeout(() => el.remove(), 220);
  }, 2400);
}

function saveDone() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...doneSet]));
  updateGallerySummary();
}

function saveEnvoy() {
  localStorage.setItem(ENVOY_KEY, JSON.stringify({
    done: [...envoyState.done],
    bestMs: envoyState.bestMs
  }));
  updateGallerySummary();
}

function toggleDone(id, e) {
  if (e) e.stopPropagation();
  if (doneSet.has(id)) doneSet.delete(id);
  else doneSet.add(id);
  if (navigator.vibrate) navigator.vibrate(12);
  saveDone();
  renderToday();
  renderBodyMap();
  renderLibrary();
  if (currentModalKey === "F:" + id) openFormSheet(id, true);
}

function toggleEnvoyDone(id, e) {
  if (e) e.stopPropagation();
  if (envoyState.done.has(id)) envoyState.done.delete(id);
  else envoyState.done.add(id);
  if (navigator.vibrate) navigator.vibrate(12);
  saveEnvoy();
  renderToday();
  renderEnvoyList();
  if (currentModalKey === "E:" + id) openEnvoySheet(id, true);
}

function updateGallerySummary() {
  const todayIdx = new Date().getDay();
  const todayPlan = WEEKLY_PLAN.find((p) => p.dayIdx === todayIdx) || WEEKLY_PLAN[0];
  const anatIds = [...todayPlan.priming, ...todayPlan.main];
  const envIds = ENVOY_DAILY_MAP[todayIdx] || [];
  const todayDone = anatIds.filter((id) => doneSet.has(id)).length + envIds.filter((id) => envoyState.done.has(id)).length;
  const totalToday = anatIds.length + envIds.length;

  document.getElementById("galTodayCount").textContent = `${todayDone}/${totalToday}`;
  document.getElementById("galEnvoyCount").textContent = `${envoyState.done.size}/${ENVOY_DRILLS.length}`;
  document.getElementById("galMasteryCount").textContent = `${doneSet.size}/${FORMS.length}`;
  document.getElementById("galTimerState").textContent = timerRunning
    ? (prepRemaining > 0 ? `Prep ${prepRemaining}s` : fmtSec(timerRemaining))
    : fmtSec(timerRemaining);

  const strip = document.getElementById("homeStatusStrip");
  strip.classList.toggle("is-complete", totalToday > 0 && todayDone === totalToday);
  document.getElementById("homeStatusTitle").textContent = `${todayPlan.day} · ${todayPlan.title}`;
  document.getElementById("homeStatusPill").textContent = `${todayDone} / ${totalToday}`;
}

// ---------------- VIEW SWITCHING ----------------
function switchView(v) {
  currentView = v;
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + v));
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  document.querySelector(".stage").scrollTop = 0;
  updateLivePill();
}

document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
document.getElementById("homeBrandBtn").onclick = () => switchView("home");
document.getElementById("menuBtn").onclick = () => switchView("home");

// ---------------- 1. TODAY VIEW (HYBRID / ANATOMICAL / ENVOY) ----------------
document.querySelectorAll("#todayModeCtrl .mode-btn").forEach((b) => {
  b.addEventListener("click", () => {
    todayMode = b.dataset.mode;
    document.querySelectorAll("#todayModeCtrl .mode-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderToday();
  });
});

function renderDayStrip() {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const shortNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const todayIdx = new Date().getDay();
  document.getElementById("dayStrip").innerHTML = order.map((idx) => {
    const isSel = idx === selectedDayIdx;
    const isToday = idx === todayIdx;
    return `<button class="day-pill ${isSel ? "active" : ""}" onclick="selectDay(${idx})">
      ${shortNames[idx]}
      ${isToday ? '<span class="dot"></span>' : ""}
    </button>`;
  }).join("");
}

function selectDay(idx) {
  selectedDayIdx = idx;
  renderToday();
}

function formRowHTML(f) {
  const isDone = doneSet.has(f.id);
  const riskBadge = f.risk === "High" ? `<span class="pill red">Caution</span>` : "";
  return `<div class="form-row ${isDone ? "done" : ""}" onclick="openFormSheet(${f.id})">
    <button class="row-check" onclick="toggleDone(${f.id}, event)" aria-label="Toggle Done">${isDone ? CHECK_SVG : ""}</button>
    <div class="row-body">
      <div class="row-title">${f.form}</div>
      <div class="row-sub">${f.part} · ${f.dosage}</div>
    </div>
    <div class="row-right">
      ${riskBadge}
      <button class="mini-timer-btn" onclick="launchTimerForForm(${f.id}, event)">${CLOCK_SVG}${f.timerSec}s</button>
    </div>
  </div>`;
}

function envoyRowHTML(d) {
  const isDone = envoyState.done.has(d.id);
  const actionLabel = d.interactive ? "Lab" : `${d.timerSec}s`;
  return `<div class="form-row ${isDone ? "done" : ""}" onclick="openEnvoySheet('${d.id}')">
    <button class="row-check" onclick="toggleEnvoyDone('${d.id}', event)" aria-label="Toggle Done">${isDone ? CHECK_SVG : ""}</button>
    <div class="row-body">
      <div class="row-title">${d.name}</div>
      <div class="row-sub">${d.pillar} · ${d.dosage}</div>
    </div>
    <div class="row-right">
      <span class="pill ${d.accent}">${d.pillar}</span>
      <button class="mini-timer-btn" onclick="launchEnvoyDrill('${d.id}', event)">${CLOCK_SVG}${actionLabel}</button>
    </div>
  </div>`;
}

function renderToday() {
  renderDayStrip();
  const plan = WEEKLY_PLAN.find((p) => p.dayIdx === selectedDayIdx) || WEEKLY_PLAN[0];
  const anatIds = [...plan.priming, ...plan.main];
  const envIds = ENVOY_DAILY_MAP[selectedDayIdx] || [];

  const showAnat = todayMode === "hybrid" || todayMode === "anatomical";
  const showEnv = todayMode === "hybrid" || todayMode === "envoy";

  let total = 0;
  let done = 0;
  if (showAnat) {
    total += anatIds.length;
    done += anatIds.filter((id) => doneSet.has(id)).length;
  }
  if (showEnv) {
    total += envIds.length;
    done += envIds.filter((id) => envoyState.done.has(id)).length;
  }
  const pct = total ? Math.round((done / total) * 100) : 0;

  document.getElementById("heroTitle").textContent = todayMode === "envoy" ? `${plan.day} Envoy Circuit` : plan.title;
  document.getElementById("todayDonePill").textContent = `${done}/${total}`;
  document.getElementById("heroPills").innerHTML = `
    <span class="pill blue">${plan.day}</span>
    <span class="pill orange">${plan.tag}</span>
    ${showEnv ? `<span class="pill red">Envoy</span>` : ""}
  `;

  const bar = document.getElementById("todayBar");
  bar.style.width = `${pct}%`;
  bar.classList.toggle("is-green", total > 0 && done === total);

  const envWrap = document.getElementById("todayEnvoyWrap");
  envWrap.style.display = showEnv ? "block" : "none";
  if (showEnv) {
    document.getElementById("todayEnvoyCount").textContent = `${envIds.length} drills`;
    document.getElementById("todayEnvoy").innerHTML = envIds.map((id) => envoyRowHTML(envoyById(id))).join("");
  }

  const anatWrap = document.getElementById("todayAnatWrap");
  anatWrap.style.display = showAnat ? "block" : "none";
  if (showAnat) {
    document.getElementById("primingCount").textContent = `${plan.priming.length}`;
    document.getElementById("todayPriming").innerHTML = plan.priming.map((id) => formRowHTML(formById(id))).join("");

    const mainEl = document.getElementById("todayMain");
    const mainHead = document.getElementById("mainHead");
    if (plan.main.length) {
      mainHead.style.display = "flex";
      document.getElementById("mainCount").textContent = `${plan.main.length}`;
      mainEl.innerHTML = plan.main.map((id) => formRowHTML(formById(id))).join("");
    } else {
      mainHead.style.display = "none";
      mainEl.innerHTML = `<div class="card" style="text-align:center;color:var(--muted);font-size:0.84rem;">Recovery day</div>`;
    }
  }
  updateGallerySummary();
}

// ---------------- 2. ENVOY PROTOCOL & INTERACTIVE LABS ----------------
const ENVOY_FILTERS = ["All", "Autonomic", "Sensory", "Kinetic", "Cognitive"];

function renderEnvoyChips() {
  document.getElementById("envoyChips").innerHTML = ENVOY_FILTERS.map((fl) =>
    `<button class="f-chip ${activeEnvoyFilter === fl ? "active" : ""}" onclick="setEnvoyFilter('${fl}')">${fl}</button>`
  ).join("");
}

function setEnvoyFilter(fl) {
  activeEnvoyFilter = fl;
  renderEnvoyChips();
  renderEnvoyList();
}

function renderEnvoyList() {
  document.getElementById("envoyDrillCount").textContent = `${envoyState.done.size}/${ENVOY_DRILLS.length}`;
  const list = ENVOY_DRILLS.filter((d) => activeEnvoyFilter === "All" || d.pillar === activeEnvoyFilter);
  document.getElementById("envoyList").innerHTML = list.map((d) => envoyRowHTML(d)).join("");
}

function openEnvoySheet(id, keepOpen = false) {
  const d = envoyById(id);
  if (!d) return;
  currentModalKey = "E:" + id;
  const isDone = envoyState.done.has(id);
  const btnText = d.interactive === "breath" ? "Open Breath Lab"
    : d.interactive === "reflex" ? "Open Reflex Lab"
    : d.interactive === "dualtask" ? "Open Dual-Task Lab"
    : `Start ${d.timerSec}s`;

  document.getElementById("sheetContent").innerHTML = `
    <div class="sheet-handle"></div>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
      <div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="pill red">${d.id} · Envoy</span>
          <span class="pill ${d.accent}">${d.pillar}</span>
        </div>
        <h2>${d.name}</h2>
        <div class="sheet-sub" style="margin-bottom:0;">${d.subtitle}</div>
      </div>
      <button class="icon-btn" onclick="closeSheet()" aria-label="Close">
        <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="sheet-actions" style="margin-top:14px;">
      <button class="btn btn-white" onclick="launchEnvoyDrill('${d.id}'); closeSheet();">${btnText}</button>
      <button class="btn ${isDone ? "btn-green" : "btn-soft"}" onclick="toggleEnvoyDone('${d.id}')">${isDone ? "Done" : "Mark Done"}</button>
    </div>

    <div class="instr-box">
      <div class="instr-k">Protocol</div>
      <div class="instr-v">${d.cue}</div>
    </div>

    <div class="info-grid">
      <div class="info-box"><div class="l">Pillar</div><div class="v">${d.pillar}</div></div>
      <div class="info-box"><div class="l">Dosage</div><div class="v">${d.dosage}</div></div>
    </div>

    <div class="detail-block"><strong>Mechanism:</strong> ${d.mechanism}</div>
    <div class="detail-block"><strong>Progression:</strong> ${d.progression}</div>
  `;
  if (!keepOpen) document.getElementById("sheetBackdrop").classList.add("open");
}

function launchEnvoyDrill(id, e) {
  if (e) e.stopPropagation();
  const d = envoyById(id);
  if (!d) return;
  if (d.interactive) {
    switchView("envoy");
    activateLab(d.interactive);
    if (d.interactive === "breath" && d.breathPreset) selectBreathPreset(d.breathPreset);
    return;
  }
  timerPairedId = d.id;
  document.getElementById("timerFormSelect").value = d.id;
  document.getElementById("timerFormBadge").textContent = d.name;
  setTimerPreset(d.timerSec);
  switchView("timer");
}

function activateLab(name) {
  document.querySelectorAll("#labTabs .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.lab === name));
  document.querySelectorAll(".lab-pane").forEach((p) => p.classList.toggle("active", p.id === "lab-" + name));
}
document.querySelectorAll("#labTabs .seg-btn").forEach((b) => b.addEventListener("click", () => activateLab(b.dataset.lab)));

// ---- LAB 1: AUTONOMIC BREATHING PACER ----
const BREATH_PRESETS = {
  box: [
    { label: "INHALE", sec: 4, cls: "is-inhale", freq: 440 },
    { label: "HOLD", sec: 4, cls: "is-hold", freq: 528 },
    { label: "EXHALE", sec: 4, cls: "is-exhale", freq: 360 },
    { label: "EMPTY", sec: 4, cls: "is-empty", freq: 330 }
  ],
  deep: [
    { label: "INHALE", sec: 6, cls: "is-inhale", freq: 440 },
    { label: "HOLD", sec: 6, cls: "is-hold", freq: 528 },
    { label: "EXHALE", sec: 6, cls: "is-exhale", freq: 360 },
    { label: "EMPTY", sec: 6, cls: "is-empty", freq: 330 }
  ],
  sigh: [
    { label: "INHALE", sec: 3, cls: "is-inhale", freq: 440 },
    { label: "TOP-UP", sec: 1, cls: "is-hold", freq: 560 },
    { label: "EXHALE", sec: 6, cls: "is-exhale", freq: 350 }
  ],
  co2: [
    { label: "INHALE", sec: 4, cls: "is-inhale", freq: 440 },
    { label: "EXHALE", sec: 4, cls: "is-exhale", freq: 360 },
    { label: "CO2 HOLD", sec: 15, cls: "is-empty", freq: 310 }
  ]
};

let breathPresetKey = "box";
let breathRunning = false;
let breathStepIdx = 0;
let breathSecLeft = 4;
let breathCycles = 0;
let breathInterval = null;

function selectBreathPreset(key) {
  stopBreath();
  breathPresetKey = key;
  document.querySelectorAll("#breathPresets .p-btn").forEach((b) => b.classList.toggle("active", b.dataset.bp === key));
  breathStepIdx = 0;
  breathCycles = 0;
  breathSecLeft = BREATH_PRESETS[key][0].sec;
  renderBreathUI(false);
}

function renderBreathUI(active) {
  const step = BREATH_PRESETS[breathPresetKey][breathStepIdx];
  const orb = document.getElementById("breathOrb");
  orb.className = "breath-orb" + (active ? " " + step.cls : "");
  document.getElementById("breathPhase").textContent = active ? step.label : "READY";
  document.getElementById("breathSec").textContent = String(breathSecLeft).padStart(2, "0");
  document.getElementById("breathCycleCount").textContent = `Cycle ${breathCycles}`;
  document.getElementById("breathStartBtn").textContent = breathRunning ? "Pause" : "Start";
}

function stopBreath() {
  clearInterval(breathInterval);
  breathInterval = null;
  breathRunning = false;
}

function toggleBreath() {
  if (breathRunning) {
    stopBreath();
    renderBreathUI(false);
    return;
  }
  breathRunning = true;
  const steps = BREATH_PRESETS[breathPresetKey];
  playChime(steps[breathStepIdx].freq, 0.18);
  renderBreathUI(true);

  breathInterval = setInterval(() => {
    breathSecLeft--;
    if (breathSecLeft <= 0) {
      breathStepIdx++;
      if (breathStepIdx >= steps.length) {
        breathStepIdx = 0;
        breathCycles++;
      }
      breathSecLeft = steps[breathStepIdx].sec;
      playChime(steps[breathStepIdx].freq, 0.22);
      if (navigator.vibrate) navigator.vibrate(15);
    }
    renderBreathUI(true);
  }, 1000);
}

document.querySelectorAll("#breathPresets .p-btn").forEach((b) => b.addEventListener("click", () => selectBreathPreset(b.dataset.bp)));
document.getElementById("breathStartBtn").onclick = toggleBreath;
document.getElementById("breathResetBtn").onclick = () => selectBreathPreset(breathPresetKey);

// ---- LAB 2: OODA GO / NO-GO REFLEX TRAINER ----
let rxState = "idle";
let rxRound = 0;
const RX_TOTAL = 10;
let rxTimes = [];
let rxCorrect = 0;
let rxStartTs = 0;
let rxTimeout = null;

function renderReflexStats() {
  document.getElementById("rxRound").textContent = `${rxRound}/${RX_TOTAL}`;
  const avg = rxTimes.length ? Math.round(rxTimes.reduce((a, b) => a + b, 0) / rxTimes.length) : null;
  document.getElementById("rxAvg").textContent = avg ? `${avg}ms` : "—";
  document.getElementById("rxBest").textContent = envoyState.bestMs ? `${envoyState.bestMs}ms` : "—";
  document.getElementById("rxAcc").textContent = rxRound > 0 ? `${Math.round((rxCorrect / rxRound) * 100)}%` : "—";
}

function scheduleNextReflex() {
  clearTimeout(rxTimeout);
  if (rxRound >= RX_TOTAL) {
    rxState = "idle";
    const avg = rxTimes.length ? Math.round(rxTimes.reduce((a, b) => a + b, 0) / rxTimes.length) : null;
    if (avg && (!envoyState.bestMs || avg < envoyState.bestMs)) {
      envoyState.bestMs = avg;
      saveEnvoy();
    }
    if (!envoyState.done.has("E11")) {
      envoyState.done.add("E11");
      saveEnvoy();
      renderToday();
      renderEnvoyList();
    }
    const pad = document.getElementById("reflexPad");
    pad.className = "reflex-pad";
    document.getElementById("rxLabel").textContent = avg ? `DONE · ${avg} ms` : "COMPLETE";
    document.getElementById("rxSub").textContent = `Accuracy ${Math.round((rxCorrect / RX_TOTAL) * 100)}% · Tap to Run Again`;
    renderReflexStats();
    playChime(660, 0.35);
    return;
  }

  rxState = "wait";
  const pad = document.getElementById("reflexPad");
  pad.className = "reflex-pad is-wait";
  document.getElementById("rxLabel").textContent = "WAIT...";
  document.getElementById("rxSub").textContent = "Stay locked";

  const delay = 900 + Math.floor(Math.random() * 1900);
  rxTimeout = setTimeout(() => {
    const isNoGo = Math.random() < 0.32;
    rxStartTs = performance.now();
    if (isNoGo) {
      rxState = "nogo";
      pad.className = "reflex-pad is-nogo";
      document.getElementById("rxLabel").textContent = "HOLD";
      document.getElementById("rxSub").textContent = "NO-GO · DO NOT TAP";
      rxTimeout = setTimeout(() => {
        if (rxState === "nogo") {
          rxRound++;
          rxCorrect++;
          renderReflexStats();
          scheduleNextReflex();
        }
      }, 1100);
    } else {
      rxState = "go";
      pad.className = "reflex-pad is-go";
      document.getElementById("rxLabel").textContent = "GO";
      document.getElementById("rxSub").textContent = "TAP NOW";
    }
  }, delay);
}

document.getElementById("reflexPad").onclick = () => {
  if (rxState === "idle") {
    rxRound = 0;
    rxTimes = [];
    rxCorrect = 0;
    renderReflexStats();
    scheduleNextReflex();
    return;
  }
  if (rxState === "wait") {
    clearTimeout(rxTimeout);
    rxRound++;
    playChime(220, 0.2);
    toast("False start", "");
    renderReflexStats();
    scheduleNextReflex();
    return;
  }
  if (rxState === "go") {
    const ms = Math.round(performance.now() - rxStartTs);
    rxRound++;
    rxCorrect++;
    rxTimes.push(ms);
    playChime(580, 0.1);
    renderReflexStats();
    scheduleNextReflex();
    return;
  }
  if (rxState === "nogo") {
    clearTimeout(rxTimeout);
    rxRound++;
    playChime(200, 0.25);
    toast("Impulse break on RED");
    renderReflexStats();
    scheduleNextReflex();
  }
};

// ---- LAB 3: DUAL-TASK COGNITIVE STRESS HOLD ----
let dtRunning = false;
let dtSec = 60;
let dtSolved = 0;
let dtAnswer = null;
let dtInterval = null;

function nextDualTaskPrompt() {
  const a = 12 + Math.floor(Math.random() * 26);
  const b = 7 + Math.floor(Math.random() * 19);
  const isAdd = Math.random() > 0.4;
  dtAnswer = isAdd ? a + b : a - b;
  const text = isAdd ? `${a} + ${b}` : `${a} − ${b}`;
  const choices = new Set([dtAnswer]);
  while (choices.size < 3) {
    const delta = (Math.random() > 0.5 ? 1 : -1) * (1 + Math.floor(Math.random() * 6));
    choices.add(dtAnswer + delta);
  }
  const shuffled = [...choices].sort(() => Math.random() - 0.5);
  document.getElementById("dtPrompt").textContent = text;
  document.getElementById("dtOptions").innerHTML = shuffled.map((val) =>
    `<button class="dt-opt" onclick="answerDualTask(${val}, this)">${val}</button>`
  ).join("");
}

function answerDualTask(val, btn) {
  if (!dtRunning) return;
  if (val === dtAnswer) {
    dtSolved++;
    btn.classList.add("ok");
    playChime(600, 0.08);
    document.getElementById("dtScorePill").textContent = `${dtSolved} solved`;
    setTimeout(nextDualTaskPrompt, 180);
  } else {
    btn.classList.add("bad");
    playChime(220, 0.15);
  }
}

function stopDualTask() {
  clearInterval(dtInterval);
  dtInterval = null;
  dtRunning = false;
  dtSec = 60;
  dtSolved = 0;
  document.getElementById("dtTimerPill").textContent = "01:00";
  document.getElementById("dtScorePill").textContent = "0 solved";
  document.getElementById("dtPrompt").textContent = "Hold Stance + Solve";
  document.getElementById("dtOptions").innerHTML = "";
  document.getElementById("dtStartBtn").textContent = "Start 60s Hold";
}

document.getElementById("dtStartBtn").onclick = () => {
  if (dtRunning) {
    clearInterval(dtInterval);
    dtRunning = false;
    document.getElementById("dtStartBtn").textContent = "Resume";
    return;
  }
  if (dtSec <= 0) { dtSec = 60; dtSolved = 0; }
  dtRunning = true;
  document.getElementById("dtStartBtn").textContent = "Pause";
  nextDualTaskPrompt();
  dtInterval = setInterval(() => {
    dtSec--;
    document.getElementById("dtTimerPill").textContent = fmtSec(dtSec);
    if (dtSec <= 0) {
      clearInterval(dtInterval);
      dtRunning = false;
      playChime(528, 0.7);
      if (!envoyState.done.has("E10")) {
        envoyState.done.add("E10");
        saveEnvoy();
        renderToday();
        renderEnvoyList();
      }
      document.getElementById("dtPrompt").textContent = `Hold Complete · ${dtSolved} Solved`;
      document.getElementById("dtOptions").innerHTML = "";
      document.getElementById("dtStartBtn").textContent = "Start 60s Hold";
    }
  }, 1000);
};
document.getElementById("dtStopBtn").onclick = stopDualTask;

// ---------------- 3. BODY MAP ----------------
function renderBodyMap() {
  const svg = document.getElementById("bodyMapSvg");
  const silhouette = `
    <g fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.45)" stroke-width="1.6" stroke-linejoin="round">
      <ellipse cx="100" cy="32" rx="18" ry="22"/>
      <rect x="92" y="52" width="16" height="14" rx="5"/>
      <path d="M68 68 Q100 62 132 68 L138 118 L126 168 L74 168 L62 118 Z"/>
      <path d="M66 72 L46 130 L38 176 L50 180 L60 136 L70 94 Z"/>
      <path d="M134 72 L154 130 L162 176 L150 180 L140 136 L130 94 Z"/>
      <path d="M74 168 L126 168 L134 248 L126 338 L134 352 L114 354 L110 250 L100 198 L90 250 L86 354 L66 352 L74 338 L66 248 Z"/>
    </g>
    ${mapSide === "back" ? `<line x1="100" y1="58" x2="100" y2="168" stroke="rgba(41,151,255,0.45)" stroke-width="2" stroke-dasharray="4 4"/>` : ""}
  `;

  const spots = FORMS.filter((f) => f.hotspot && f.hotspot.side === mapSide).map((f) => {
    const isDone = doneSet.has(f.id);
    const col = isDone ? "var(--green)" : (f.risk === "High" ? "var(--red)" : "var(--blue)");
    return `<g class="hotspot-group" onclick="openFormSheet(${f.id})">
      <circle class="hotspot-pulse" cx="${f.hotspot.x}" cy="${f.hotspot.y}" r="11" fill="${col}" opacity="0.28"/>
      <circle cx="${f.hotspot.x}" cy="${f.hotspot.y}" r="7.5" fill="${col}" stroke="#000000" stroke-width="2"/>
      <text x="${f.hotspot.x}" y="${f.hotspot.y + 2.8}" text-anchor="middle" font-size="7.2" font-weight="800" fill="#000000">${f.id}</text>
    </g>`;
  }).join("");

  svg.innerHTML = silhouette + spots;

  document.getElementById("sysGrid").innerHTML = FORMS.filter((f) => !f.hotspot).map((f) => {
    const isDone = doneSet.has(f.id);
    return `<div class="sys-card ${isDone ? "done" : ""}" onclick="openFormSheet(${f.id})">
      <div class="k">${isDone ? "Done · " : ""}${f.part}</div>
      <div class="t">${f.form}</div>
      <div class="s">${f.timerSec}s</div>
    </div>`;
  }).join("");
}

document.getElementById("btnFront").onclick = () => {
  mapSide = "front";
  document.getElementById("btnFront").classList.add("active");
  document.getElementById("btnBack").classList.remove("active");
  renderBodyMap();
};
document.getElementById("btnBack").onclick = () => {
  mapSide = "back";
  document.getElementById("btnBack").classList.add("active");
  document.getElementById("btnFront").classList.remove("active");
  renderBodyMap();
};

// ---------------- 4. 25 FORMS LIBRARY ----------------
const FILTERS = ["All", "Remaining", "Priming", "Upper Body", "Core & Spine", "Lower Body", "Systemic", "Caution"];

function renderFilters() {
  document.getElementById("filterChips").innerHTML = FILTERS.map((fl) =>
    `<button class="f-chip ${activeFilter === fl ? "active" : ""}" onclick="setFilter('${fl}')">${fl}</button>`
  ).join("");
}

function setFilter(fl) {
  activeFilter = fl;
  renderFilters();
  renderLibrary();
}

function renderLibrary() {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const list = FORMS.filter((f) => {
    if (activeFilter === "Remaining" && doneSet.has(f.id)) return false;
    if (activeFilter === "Priming" && f.load !== "Daily Priming") return false;
    if (activeFilter === "Caution" && f.risk !== "High") return false;
    if (["Upper Body", "Core & Spine", "Lower Body", "Systemic"].includes(activeFilter) && f.section !== activeFilter) return false;
    if (q) {
      const hay = `${f.form} ${f.subtitle} ${f.art} ${f.region} ${f.part} ${f.anatomy}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.getElementById("libGrid").innerHTML = list.map((f) => {
    const isDone = doneSet.has(f.id);
    const pillClass = f.risk === "High" ? "red" : (f.load === "Daily Priming" ? "green" : "orange");
    return `<div class="lib-card ${isDone ? "done" : ""}" onclick="openFormSheet(${f.id})">
      <div class="lib-top">
        <div style="min-width:0;">
          <div style="font-size:0.68rem;color:var(--blue);font-weight:800;text-transform:uppercase;letter-spacing:0.05em;">#${f.id} · ${f.part}</div>
          <div style="font-size:0.96rem;font-weight:800;margin-top:2px;">${f.form}</div>
          <div style="font-size:0.74rem;color:var(--muted);">${f.art}</div>
        </div>
        <button class="row-check" onclick="toggleDone(${f.id}, event)">${isDone ? CHECK_SVG : ""}</button>
      </div>
      <div class="lib-svg-mini">${f.svg}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span class="pill ${pillClass}">${f.risk === "High" ? "Caution" : f.load}</span>
        <button class="mini-timer-btn" onclick="launchTimerForForm(${f.id}, event)">${CLOCK_SVG}${f.timerSec}s</button>
      </div>
    </div>`;
  }).join("") || `<div class="card" style="grid-column:1/-1;text-align:center;color:var(--muted);">No forms found.</div>`;
}
document.getElementById("searchInput").addEventListener("input", renderLibrary);

// ---------------- 5. FORM DETAIL SHEET ----------------
function openFormSheet(id, keepOpen = false) {
  const f = formById(id);
  if (!f) return;
  currentModalKey = "F:" + id;
  const isDone = doneSet.has(id);
  const pillClass = f.risk === "High" ? "red" : (f.load === "Daily Priming" ? "green" : "orange");

  document.getElementById("sheetContent").innerHTML = `
    <div class="sheet-handle"></div>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
      <div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="pill blue">#${f.id} · ${f.section}</span>
          <span class="pill ${pillClass}">${f.risk === "High" ? "Caution" : f.load}</span>
        </div>
        <h2>${f.form}</h2>
        <div class="sheet-sub" style="margin-bottom:0;">${f.subtitle} · ${f.art}</div>
      </div>
      <button class="icon-btn" onclick="closeSheet()" aria-label="Close">
        <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="sheet-svg">${f.svg}</div>

    <div class="sheet-actions">
      <button class="btn btn-white" onclick="launchTimerForForm(${f.id}); closeSheet();">Start ${f.timerSec}s</button>
      <button class="btn ${isDone ? "btn-green" : "btn-soft"}" onclick="toggleDone(${f.id})">${isDone ? "Done" : "Mark Done"}</button>
    </div>

    <div class="instr-box">
      <div class="instr-k">Instruction</div>
      <div class="instr-v">${f.cue}</div>
    </div>

    <div class="info-grid">
      <div class="info-box"><div class="l">Target</div><div class="v">${f.anatomy}</div></div>
      <div class="info-box"><div class="l">Dosage</div><div class="v">${f.dosage}</div></div>
    </div>

    <div class="detail-block"><strong>Mechanism:</strong> ${f.mechanism}</div>
    <div class="detail-block"><strong>Progression:</strong> ${f.progression}</div>

    <div class="yt-box" id="ytBox_${f.id}">
      <div class="yt-bar">
        <button class="btn btn-soft btn-sm" onclick="loadInlineYT(${f.id}, '${f.videoId}')">Play Tutorial</button>
        <a class="yt-link" href="https://www.youtube.com/watch?v=${f.videoId}" target="_blank" rel="noopener">YouTube ↗</a>
      </div>
    </div>
  `;
  if (!keepOpen) document.getElementById("sheetBackdrop").classList.add("open");
}

function loadInlineYT(id, vid) {
  const box = document.getElementById("ytBox_" + id);
  box.innerHTML = `
    <iframe class="yt-frame" src="https://www.youtube.com/embed/${vid}?autoplay=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
    <div class="yt-bar">
      <span style="font-size:0.74rem;color:var(--muted);">Tutorial</span>
      <a class="yt-link" href="https://www.youtube.com/watch?v=${vid}" target="_blank" rel="noopener">YouTube ↗</a>
    </div>
  `;
}

function closeSheet() {
  document.getElementById("sheetBackdrop").classList.remove("open");
  currentModalKey = null;
}
document.getElementById("sheetBackdrop").addEventListener("click", (e) => {
  if (e.target.id === "sheetBackdrop") closeSheet();
});

// ---------------- 6. HOLD TIMER & CHIME ----------------
function playChime(freq = 528, dur = 0.55) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch (e) {}
}

function fmtSec(s) {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function updateTimerDisplay() {
  const total = prepRemaining > 0 ? 5 : timerPreset;
  const val = prepRemaining > 0 ? prepRemaining : timerRemaining;
  const pct = total > 0 ? val / total : 0;
  const circ = 596.9;
  const arc = document.getElementById("timerArc");
  arc.setAttribute("stroke-dashoffset", (circ * (1 - pct)).toFixed(1));
  arc.setAttribute("stroke", prepRemaining > 0 ? "var(--orange)" : (timerRunning ? "var(--green)" : "var(--blue)"));
  document.getElementById("timerDisplay").textContent = prepRemaining > 0 ? `00:0${prepRemaining}` : fmtSec(timerRemaining);
  document.getElementById("timerPhase").textContent = prepRemaining > 0 ? "PREP" : (timerRunning ? "HOLD" : (timerRemaining === 0 ? "DONE" : "READY"));
  document.getElementById("startPauseBtn").textContent = timerRunning ? "Pause" : (timerRemaining < timerPreset && timerRemaining > 0 ? "Resume" : "Start");
  updateLivePill();
  updateGallerySummary();
}

function updateLivePill() {
  const pill = document.getElementById("livePill");
  const show = timerRunning && currentView !== "timer";
  pill.classList.toggle("show", show);
  if (show) {
    document.getElementById("livePillText").textContent = prepRemaining > 0 ? `Prep ${prepRemaining}s` : fmtSec(timerRemaining);
  }
}
document.getElementById("livePill").onclick = () => switchView("timer");

function setTimerPreset(sec) {
  stopTimer();
  timerPreset = sec;
  timerRemaining = sec;
  prepRemaining = 0;
  document.querySelectorAll("#presetRow .p-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.sec) === sec));
  updateTimerDisplay();
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerRunning = false;
}

function toggleTimer() {
  if (timerRunning) {
    stopTimer();
    updateTimerDisplay();
    return;
  }
  if (timerRemaining <= 0) timerRemaining = timerPreset;
  if (timerRemaining === timerPreset && document.getElementById("prepToggle").checked && prepRemaining === 0) {
    prepRemaining = 5;
  }
  timerRunning = true;
  playChime(440, 0.16);
  updateTimerDisplay();

  timerInterval = setInterval(() => {
    if (prepRemaining > 0) {
      prepRemaining--;
      if (prepRemaining === 0) {
        playChime(660, 0.3);
        if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
      } else {
        playChime(390, 0.08);
      }
    } else if (timerRemaining > 0) {
      timerRemaining--;
      if (timerRemaining === 0) {
        stopTimer();
        playChime(528, 0.8);
        setTimeout(() => playChime(660, 0.8), 220);
        if (navigator.vibrate) navigator.vibrate([80, 60, 120]);
        if (typeof timerPairedId === "number" && !doneSet.has(timerPairedId)) {
          doneSet.add(timerPairedId);
          saveDone();
          renderToday();
          renderBodyMap();
          renderLibrary();
        } else if (typeof timerPairedId === "string" && !envoyState.done.has(timerPairedId)) {
          envoyState.done.add(timerPairedId);
          saveEnvoy();
          renderToday();
          renderEnvoyList();
        }
      }
    }
    updateTimerDisplay();
  }, 1000);
}

function launchTimerForForm(id, e) {
  if (e) e.stopPropagation();
  const f = formById(id);
  if (!f) return;
  timerPairedId = id;
  document.getElementById("timerFormSelect").value = String(id);
  document.getElementById("timerFormBadge").textContent = f.form;
  setTimerPreset(f.timerSec);
  switchView("timer");
}

document.querySelectorAll("#presetRow .p-btn").forEach((b) => b.addEventListener("click", () => setTimerPreset(Number(b.dataset.sec))));
document.getElementById("startPauseBtn").onclick = toggleTimer;
document.getElementById("resetTimerBtn").onclick = () => setTimerPreset(timerPreset);

function populateTimerSelect() {
  const sel = document.getElementById("timerFormSelect");
  sel.innerHTML = `<option value="">Free Hold Timer</option>` +
    `<optgroup label="Envoy Drills">` +
    ENVOY_DRILLS.map((d) => `<option value="${d.id}">${d.id} ${d.name} (${d.timerSec}s)</option>`).join("") +
    `</optgroup><optgroup label="25 Forms">` +
    FORMS.map((f) => `<option value="${f.id}">#${f.id} ${f.form} (${f.timerSec}s)</option>`).join("") +
    `</optgroup>`;
  sel.onchange = () => {
    const val = sel.value;
    if (!val) {
      timerPairedId = null;
      document.getElementById("timerFormBadge").textContent = "Hold Timer";
    } else if (val.startsWith("E")) {
      const d = envoyById(val);
      timerPairedId = val;
      document.getElementById("timerFormBadge").textContent = d.name;
      setTimerPreset(d.timerSec);
    } else {
      const id = Number(val);
      const f = formById(id);
      timerPairedId = id;
      document.getElementById("timerFormBadge").textContent = f.form;
      setTimerPreset(f.timerSec);
    }
  };
}

// ---------------- 7. SETTINGS, BACKUP & FORCE UPDATE ----------------
const settingsSheet = document.getElementById("settingsSheet");
document.getElementById("settingsBtn").onclick = () => settingsSheet.classList.add("open");
document.getElementById("setCloseBtn").onclick = () => settingsSheet.classList.remove("open");
settingsSheet.addEventListener("click", (e) => { if (e.target === settingsSheet) settingsSheet.classList.remove("open"); });

document.getElementById("resetBtn").onclick = () => {
  if (confirm("Reset all Anatomical and Envoy progress?")) {
    doneSet.clear();
    envoyState.done.clear();
    saveDone();
    saveEnvoy();
    renderToday();
    renderEnvoyList();
    renderBodyMap();
    renderLibrary();
    settingsSheet.classList.remove("open");
    toast("Progress reset");
  }
};

document.getElementById("exportBtn").onclick = () => {
  const payload = {
    version: "3.0",
    exportedAt: new Date().toISOString(),
    done: [...doneSet],
    envoy: { done: [...envoyState.done], bestMs: envoyState.bestMs }
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `shadow-fit-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  toast("Backup exported", "ok");
};

document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
document.getElementById("importFile").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      const ids = Array.isArray(data) ? data : (Array.isArray(data.done) ? data.done : null);
      if (!ids) throw new Error("Invalid backup");
      doneSet = new Set(ids.map(Number).filter((n) => n >= 1 && n <= 25));
      if (data.envoy) {
        envoyState.done = new Set(Array.isArray(data.envoy.done) ? data.envoy.done : []);
        if (typeof data.envoy.bestMs === "number") envoyState.bestMs = data.envoy.bestMs;
      }
      saveDone();
      saveEnvoy();
      renderToday();
      renderEnvoyList();
      renderBodyMap();
      renderLibrary();
      renderReflexStats();
      settingsSheet.classList.remove("open");
      toast("Backup imported", "ok");
    } catch {
      toast("Invalid backup file");
    }
  };
  r.readAsText(file);
};

document.getElementById("forceUpdateBtn").onclick = async () => {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (e) {}
  window.location.replace(window.location.pathname + "?u=" + Date.now());
};

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Initial boot
populateTimerSelect();
renderFilters();
renderEnvoyChips();
renderToday();
renderEnvoyList();
renderBodyMap();
renderLibrary();
renderReflexStats();
updateTimerDisplay();
