(function () {
  const { BATCHES, GARMENTS: DEFAULT_GARMENTS } = window.SHADOW_WASH_DATA;

  const FLAG_LABELS = {
    "no-softener": ["No Softener", "warn"],
    "mesh-bag": ["Mesh Bag", "info"],
    "flat-dry": ["Flat Dry Only", "gold"],
    "zip-closed": ["Zip Closed", "info"],
    "inside-out": ["Inside Out", ""],
    "no-inside-out": ["Do NOT Turn Inside Out", "warn"],
    "hand-wash": ["Hand Wash / Ultra-Gentle", "warn"],
    "tie-drawstring": ["Tie Drawstring", ""],
    "no-iron-print": ["No Iron Print", "gold"],
    "do-not-iron": ["Do Not Iron", "warn"],
    "remove-promptly": ["Remove Immediately", "info"],
    "color-bleed": ["Dye Bleed Risk", "warn"],
    "whites-only": ["Whites Only", "info"]
  };

  const TAB_TITLES = {
    bag: "Laundry Bag",
    batches: "Wash Batches & Auto-Split",
    closet: "Closet Database",
    history: "Wash History & Maintenance"
  };

  const STORE_KEY = "shadow_wash_state_v1";
  const defaultState = {
    bag: {},
    customGarments: [],
    garmentEdits: {},
    history: [],
    washesSinceDrumClean: 0,
    threshold: 5,
    chime: true,
    hardWater: false,
    theme: "dark",
    accent: "cyan",
    detailedCards: false
  };

  let state = loadState();
  let bagBatchFilter = "all";
  let closetBatchFilter = "all";
  let bagOnlyMode = false;
  let bagSortMode = "bag";
  let expandedCards = new Set();
  let activeLaunchBatchId = null;
  let activeLaunchLoadIdx = null;
  let activeEditCode = null;

  let timerInterval = null;
  let timerTotalSec = 0;
  let timerRemainingSec = 0;
  let timerPaused = false;

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      return {
        ...defaultState,
        ...raw,
        bag: raw.bag || {},
        customGarments: raw.customGarments || [],
        garmentEdits: raw.garmentEdits || {},
        history: raw.history || []
      };
    } catch {
      return { ...defaultState };
    }
  }

  function saveState() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  }

  function allGarments() {
    const edits = state.garmentEdits || {};
    const builtins = DEFAULT_GARMENTS.map(g => edits[g.code] ? { ...g, ...edits[g.code], code: g.code } : g);
    return [...state.customGarments, ...builtins];
  }

  function escHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function getBatch(id) {
    return BATCHES.find(b => b.id === id) || BATCHES[0];
  }

  function escAttr(str) {
    return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function getGarmentWeight(g) {
    const w = parseFloat(g && g.weightKg);
    return isFinite(w) && w > 0 ? w : 0.20;
  }

  function getWeightStatus(weightKg, maxWeightKg) {
    const max = parseFloat(maxWeightKg) || 3.5;
    const pct = max > 0 ? Math.round((weightKg / max) * 100) : 0;
    const overloaded = weightKg > max + 1e-6;
    const nearMax = !overloaded && pct >= 85;
    const excessKg = Math.max(0, weightKg - max);
    return { max, pct, overloaded, nearMax, excessKg };
  }

  function getDetergentDose(weightKg) {
    if (!state.hardWater) {
      if (weightKg <= 1.2) return "15 ml Bosch Liquid (Soft Water) + Water Plus ON";
      if (weightKg <= 2.4) return "20 ml Bosch Liquid (Soft Water) + Water Plus ON";
      return "25 ml max Bosch Liquid (Soft Water) + Water Plus ON";
    }
    if (weightKg <= 1.2) return "30 ml Bosch Liquid (Hard Water)";
    if (weightKg <= 2.4) return "35 ml Bosch Liquid (Hard Water)";
    return "40 ml Bosch Liquid (Hard Water)";
  }

  function getSpeedEcoAdvice(batch, weightKg) {
    if (batch.id === "batch-8") {
      return weightKg > 4.0
        ? "Speed/Eco OFF (Standard) — unlocks 7.0 kg Cottons capacity"
        : "Speed ON (≤4.0 kg) or Standard OFF for deeper towel soak";
    }
    return "Speed ON (default) — shorter cycle, less fabric friction (skip Eco on 30°C)";
  }

  function computeAutoSplitLoads(items, maxWeightKg) {
    const max = parseFloat(maxWeightKg) || 3.5;
    const units = [];
    (items || []).forEach(it => {
      const w = getGarmentWeight(it);
      for (let k = 0; k < (it.qty || 1); k++) units.push({ ...it, weightKg: w, qty: 1 });
    });
    if (!units.length) return [];
    units.sort((a, b) => b.weightKg - a.weightKg);
    const bins = [];
    units.forEach(u => {
      let target = bins.find(bin => bin.weightKg + u.weightKg <= max + 1e-6);
      if (!target) {
        target = { count: 0, weightKg: 0, map: {} };
        bins.push(target);
      }
      target.count += 1;
      target.weightKg = +(target.weightKg + u.weightKg).toFixed(3);
      if (target.map[u.code]) target.map[u.code].qty += 1;
      else target.map[u.code] = { ...u, qty: 1 };
    });
    return bins.map((bin, idx) => ({
      loadNum: idx + 1,
      totalLoads: bins.length,
      count: bin.count,
      weightKg: bin.weightKg,
      items: Object.values(bin.map)
    }));
  }

  function getBatchCounts() {
    const counts = {};
    BATCHES.forEach(b => { counts[b.id] = { count: 0, weightKg: 0, items: [] }; });
    const garments = allGarments();
    Object.entries(state.bag).forEach(([code, qty]) => {
      if (qty <= 0) return;
      const g = garments.find(x => x.code === code);
      if (!g) return;
      if (!counts[g.batchId]) counts[g.batchId] = { count: 0, weightKg: 0, items: [] };
      const w = getGarmentWeight(g);
      counts[g.batchId].count += qty;
      counts[g.batchId].weightKg = +(counts[g.batchId].weightKg + w * qty).toFixed(3);
      counts[g.batchId].items.push({ ...g, weightKg: w, qty });
    });
    return counts;
  }

  function playChime(type = "ready") {
    if (!state.chime) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (type === "overload") {
        const notes = [520, 340, 520, 340];
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.value = freq;
          const t = ctx.currentTime + i * 0.13;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.13);
        });
        return;
      }
      const notes = type === "ready" ? [523.25, 659.25, 783.99] : [440, 523.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + i * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.11 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.11);
        osc.stop(ctx.currentTime + i * 0.11 + 0.30);
      });
    } catch {}
  }

  function showToast(msg, variant = "") {
    const wrap = document.getElementById("toastWrap");
    const el = document.createElement("div");
    el.className = "toast " + variant;
    el.innerHTML = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(-8px)";
      el.style.transition = "opacity .25s, transform .25s";
      setTimeout(() => el.remove(), 260);
    }, variant === "overload" ? 4600 : 3200);
  }

  window.toggleCardExpand = function (code) {
    if (expandedCards.has(code)) expandedCards.delete(code);
    else expandedCards.add(code);
    renderAll();
  };

  window.updateBagQty = function (code, delta) {
    const garment = allGarments().find(g => g.code === code);
    if (!garment) return;
    const batch = getBatch(garment.batchId);
    const prevInfo = getBatchCounts()[garment.batchId];
    const prevBatchCount = prevInfo.count;
    const prevLoads = computeAutoSplitLoads(prevInfo.items, batch.maxWeightKg);

    const cur = state.bag[code] || 0;
    const next = Math.max(0, cur + delta);
    if (next === 0) delete state.bag[code];
    else state.bag[code] = next;
    saveState();

    const newInfo = getBatchCounts()[garment.batchId];
    const newBatchCount = newInfo.count;
    const newLoads = computeAutoSplitLoads(newInfo.items, batch.maxWeightKg);
    const ws = getWeightStatus(newInfo.weightKg, batch.maxWeightKg);
    const T = state.threshold;

    if (delta > 0) {
      if (newLoads.length > 1 && newLoads.length > prevLoads.length) {
        playChime("overload");
        showToast(`🔀 <span><strong>Auto-Split — Batch ${batch.num} (${batch.short})</strong> reached ${newInfo.weightKg.toFixed(2)} kg (max ${ws.max.toFixed(1)} kg) → split into <strong>${newLoads.length} safe loads</strong>!</span>`, "overload");
      } else if (newLoads.length > 1) {
        showToast(`🔀 <span><strong>Batch ${batch.num} (${batch.short})</strong>: ${newInfo.weightKg.toFixed(2)} kg balanced across <strong>${newLoads.length} safe loads</strong>.</span>`, "ready");
      } else if (ws.nearMax) {
        showToast(`⚠️ <span><strong>Near Max — Batch ${batch.num} (${batch.short})</strong>: ${newInfo.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg (${ws.pct}%) • Keep drum ${batch.drumFill}.</span>`, "waiting");
      } else if (newBatchCount >= T && prevBatchCount < T) {
        playChime("ready");
        showToast(`✅ <span><strong>Batch ${batch.num} (${batch.short})</strong> reached ${newBatchCount}/${T} (${newInfo.weightKg.toFixed(2)} kg) — Ready to wash!</span>`, "ready");
      } else if (newBatchCount >= T) {
        showToast(`🫧 <span><strong>Batch ${batch.num} (${batch.short})</strong>: ${newBatchCount} items (${newInfo.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg) — Ready!</span>`, "ready");
      } else {
        const need = T - newBatchCount;
        showToast(`⏳ <span><strong>Batch ${batch.num} (${batch.short})</strong>: ${newBatchCount}/${T} (${newInfo.weightKg.toFixed(2)} kg) — ${need} more for full load</span>`, "waiting");
      }
    }
    renderAll();
  };

  function renderNotifications(counts) {
    const stack = document.getElementById("notifStack");
    const T = state.threshold;
    const splitBatches = BATCHES.filter(b => computeAutoSplitLoads(counts[b.id].items, b.maxWeightKg).length > 1);
    const readyBatches = BATCHES.filter(b => counts[b.id].count >= T && computeAutoSplitLoads(counts[b.id].items, b.maxWeightKg).length <= 1);
    const waitingBatches = BATCHES.filter(b => counts[b.id].count > 0 && counts[b.id].count < T && computeAutoSplitLoads(counts[b.id].items, b.maxWeightKg).length <= 1);

    let html = "";

    if (splitBatches.length) {
      const firstB = splitBatches[0];
      const lines = splitBatches.map(b => {
        const info = counts[b.id];
        const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
        return `<strong>Batch ${b.num} (${b.short}):</strong> ${info.weightKg.toFixed(2)} kg → <strong>${loads.length} safe loads</strong> (max ${b.maxWeightKg.toFixed(1)} kg each)`;
      }).join(" • ");
      html += `
        <div class="alert-card alert-split">
          <div class="alert-head">
            <div>
              <div class="alert-title">🔀 Auto-Split Loads Ready</div>
              <div class="alert-sub">${lines}. Launch Load 1 now—remaining loads stay queued in your bag.</div>
            </div>
            <span class="alert-badge badge-split">AUTO-SPLIT</span>
          </div>
          <div class="alert-actions">
            <button class="btn btn-emerald btn-sm" onclick="openWashSheet('${firstB.id}', 0)">🫧 Launch B${firstB.num} Load 1</button>
            <button class="btn btn-soft btn-sm" onclick="switchTab('batches')">View All Split Loads</button>
          </div>
        </div>`;
    }

    if (state.washesSinceDrumClean >= 20) {
      html += `
        <div class="alert-card alert-drum">
          <div class="alert-head">
            <div>
              <div class="alert-title">⚠️ Bosch Drum Clean Due</div>
              <div class="alert-sub">${state.washesSinceDrumClean} washes logged since last Drum Clean cycle.</div>
            </div>
            <span class="alert-badge badge-overload">Maintenance</span>
          </div>
        </div>`;
    }

    readyBatches.forEach(b => {
      const info = counts[b.id];
      const ws = getWeightStatus(info.weightKg, b.maxWeightKg);
      const det = getDetergentDose(info.weightKg);
      html += `
        <div class="alert-card ${ws.nearMax ? "alert-waiting" : "alert-ready"}">
          <div class="alert-head">
            <div>
              <div class="alert-title">${ws.nearMax ? "⚠️" : "✅"} Batch ${b.num}: ${b.short} — ${ws.nearMax ? "Near Max & Ready" : "Ready to Wash"}</div>
              <div class="alert-sub">${info.count} clothes • <strong>${info.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg (${ws.pct}%)</strong> • ${b.dial} • ${det}</div>
            </div>
            <span class="alert-badge ${ws.nearMax ? "badge-wait" : "badge-ready"}">${info.count}/${T} READY</span>
          </div>
          <div class="alert-actions">
            <button class="btn btn-emerald btn-sm" onclick="openWashSheet('${b.id}')">🫧 Start Bosch Cycle</button>
            <button class="btn btn-soft btn-sm" onclick="switchTab('batches')">View Batch</button>
          </div>
        </div>`;
    });

    waitingBatches.forEach(b => {
      const info = counts[b.id];
      const ws = getWeightStatus(info.weightKg, b.maxWeightKg);
      const need = T - info.count;
      const det = getDetergentDose(info.weightKg);
      html += `
        <div class="alert-card alert-waiting">
          <div class="alert-head">
            <div>
              <div class="alert-title">⏳ Batch ${b.num}: ${b.short} — ${ws.nearMax ? "Near Weight Max" : "Building Load"}</div>
              <div class="alert-sub">${info.count} of ${T} in bag • <strong>${info.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg (${ws.pct}%)</strong> — ${ws.nearMax ? `keep drum ${b.drumFill}` : `add <strong>${need} more</strong> or run a light load (${det})`}.</div>
            </div>
            <span class="alert-badge badge-wait">${ws.nearMax ? ws.pct + "% MAX" : info.count + "/" + T}</span>
          </div>
          <div class="alert-actions">
            <button class="btn btn-amber btn-sm" onclick="openWashSheet('${b.id}')">Wash Light Load (${info.count})</button>
          </div>
        </div>`;
    });

    if (!html) {
      html = `
        <div class="alert-card">
          <div class="alert-head">
            <div>
              <div class="alert-title">🧺 Laundry Bag is Empty</div>
              <div class="alert-sub">Tap <strong>+</strong> on any garment below to add dirty clothes. Dry weights, Bosch 7.0 kg dial caps, and auto-split loads track live.</div>
            </div>
          </div>
        </div>`;
    }
    stack.innerHTML = html;
  }

  function renderGarmentCard(g, alwaysExpanded = false) {
    const batch = getBatch(g.batchId);
    const qty = state.bag[g.code] || 0;
    const wt = getGarmentWeight(g);
    const isExp = alwaysExpanded || expandedCards.has(g.code);
    const flagsHtml = (g.flags || []).slice(0, 4).map(f => {
      const info = FLAG_LABELS[f] || [f, ""];
      return `<span class="flag ${info[1]}">${info[0]}</span>`;
    }).join("");
    const safeCode = escAttr(g.code);

    return `
      <div class="g-card ${qty > 0 ? "in-bag" : ""} ${isExp ? "expanded" : ""}">
        <div class="g-info" onclick="toggleCardExpand('${safeCode}')">
          <div class="g-head-row">
            <div class="g-title">${escHtml(g.brand)} — ${escHtml(g.item)}</div>
          </div>
          <div class="g-sub-row">
            <span class="g-batch-pill"><span class="g-batch-dot" style="background:${batch.color}"></span>B${batch.num} • ${batch.short}</span>
            <span class="g-wt">${wt.toFixed(2)} kg</span>
            <button class="edit-btn" onclick="event.stopPropagation();openEditSheet('${safeCode}')" title="Edit garment">✏️ Edit</button>
          </div>
          <div class="g-extra">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="g-code">${escHtml(g.code)}</span>
              <span class="g-meta" style="margin-top:0;">${escHtml(g.blend)}</span>
            </div>
            <div class="g-meta" style="color:var(--text-2);"><strong>Prep:</strong> ${escHtml(g.prep)}</div>
            <div class="g-meta" style="color:var(--text-2);"><strong>Dry/Iron:</strong> ${escHtml(g.dryIron)}</div>
            ${flagsHtml ? `<div class="flag-row">${flagsHtml}</div>` : ""}
          </div>
        </div>
        <div class="stepper">
          ${qty > 0 ? `<button class="step-btn" onclick="updateBagQty('${safeCode}', -1)" aria-label="Remove one">−</button><span class="step-qty">${qty}</span>` : ""}
          <button class="step-btn add" onclick="updateBagQty('${safeCode}', 1)" aria-label="Add one">+</button>
        </div>
      </div>`;
  }

  function renderChips(containerId, activeVal, onSelectName) {
    const el = document.getElementById(containerId);
    const chips = [{ id: "all", label: "All Batches" }, ...BATCHES.map(b => ({ id: b.id, label: `B${b.num} ${b.short}` }))];
    el.innerHTML = chips.map(c =>
      `<button class="chip ${activeVal === c.id ? "active" : ""}" onclick="${onSelectName}('${c.id}')">${c.label}</button>`
    ).join("");
  }

  window.setBagFilter = (id) => { bagBatchFilter = id; renderAll(); };
  window.setClosetFilter = (id) => { closetBatchFilter = id; renderAll(); };

  function updateBadges(total, ready, waiting, splitCount) {
    const badgeBag = document.getElementById("badgeBag");
    const sbBadgeBag = document.getElementById("sbBadgeBag");
    const bagAmber = splitCount === 0 && ready === 0 && waiting > 0;
    [badgeBag, sbBadgeBag].forEach(el => {
      if (!el) return;
      el.textContent = total;
      const base = el.id.startsWith("sb") ? "sb-badge" : "tab-badge";
      el.className = base + (total > 0 ? " show" : "") + (bagAmber ? " amber" : "");
    });

    const badgeBatches = document.getElementById("badgeBatches");
    const sbBadgeBatches = document.getElementById("sbBadgeBatches");
    const bVal = splitCount > 0 ? splitCount : (ready > 0 ? ready : waiting);
    const bAmber = splitCount === 0 && ready === 0;
    [badgeBatches, sbBadgeBatches].forEach(el => {
      if (!el) return;
      el.textContent = bVal;
      const base = el.id.startsWith("sb") ? "sb-badge" : "tab-badge";
      el.className = base + ((splitCount + ready + waiting) > 0 ? " show" : "") + (bAmber ? " amber" : "");
    });
  }

  function renderBagView(counts) {
    const T = state.threshold;
    let total = 0, totalWeight = 0, ready = 0, waiting = 0, splitCount = 0;
    BATCHES.forEach(b => {
      const info = counts[b.id];
      const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
      total += info.count;
      totalWeight += info.weightKg;
      if (loads.length > 1) splitCount++;
      if (info.count >= T) ready++;
      else if (info.count > 0) waiting++;
    });

    document.getElementById("kpiTotal").textContent = total;
    document.getElementById("kpiWeight").textContent = totalWeight.toFixed(2);
    document.getElementById("kpiReady").textContent = ready;
    document.getElementById("kpiOverload").textContent = splitCount;
    document.getElementById("hdrThreshold").textContent = T;
    const sbWaterTag = document.getElementById("sbWaterTag");
    if (sbWaterTag) sbWaterTag.textContent = state.hardWater ? "Hard Water" : "Soft Water";

    updateBadges(total, ready, waiting, splitCount);
    renderNotifications(counts);
    renderChips("bagChips", bagBatchFilter, "setBagFilter");

    const q = document.getElementById("bagSearch").value.trim().toLowerCase();
    const list = allGarments().filter(g => {
      if (bagOnlyMode && !(state.bag[g.code] > 0)) return false;
      if (bagBatchFilter !== "all" && g.batchId !== bagBatchFilter) return false;
      if (q) {
        const hay = `${g.code} ${g.brand} ${g.item} ${g.color} ${g.blend}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (bagSortMode === "name") {
      list.sort((a, b) => `${a.brand} ${a.item}`.localeCompare(`${b.brand} ${b.item}`));
    } else if (bagSortMode === "heavy") {
      list.sort((a, b) => getGarmentWeight(b) - getGarmentWeight(a));
    } else if (bagSortMode === "light") {
      list.sort((a, b) => getGarmentWeight(a) - getGarmentWeight(b));
    } else {
      list.sort((a, b) => ((state.bag[b.code] || 0) > 0 ? 1 : 0) - ((state.bag[a.code] || 0) > 0 ? 1 : 0));
    }

    document.getElementById("bagGarmentList").innerHTML =
      list.map(g => renderGarmentCard(g, false)).join("") ||
      `<div class="b-card" style="grid-column:1/-1;text-align:center;color:var(--muted);">${bagOnlyMode ? "No items in your bag match this filter." : "No garments match your search."}</div>`;
  }

  function renderBatchesView(counts) {
    const T = state.threshold;
    const activeCount = BATCHES.filter(b => counts[b.id].count > 0).length;
    document.getElementById("batchesSummary").textContent = `${activeCount} of ${BATCHES.length} active`;

    const sorted = [...BATCHES].sort((a, b) => {
      const aSplit = computeAutoSplitLoads(counts[a.id].items, a.maxWeightKg).length > 1 ? 1 : 0;
      const bSplit = computeAutoSplitLoads(counts[b.id].items, b.maxWeightKg).length > 1 ? 1 : 0;
      if (bSplit !== aSplit) return bSplit - aSplit;
      return counts[b.id].count - counts[a.id].count;
    });
    const circ = 2 * Math.PI * 22;

    document.getElementById("batchGrid").innerHTML = sorted.map(b => {
      const info = counts[b.id];
      const c = info.count;
      const w = info.weightKg;
      const ws = getWeightStatus(w, b.maxWeightKg);
      const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
      const isSplit = loads.length > 1;
      const pctRing = Math.min(1, c / T);
      const offset = circ * (1 - pctRing);

      const status = isSplit ? "overloaded" : (ws.nearMax ? "near-max" : (c >= T ? "ready" : (c > 0 ? "waiting" : "empty")));
      const ringColor = isSplit ? "var(--accent)" : (ws.nearMax ? "var(--amber)" : (c >= T ? "var(--emerald)" : (c > 0 ? "var(--amber)" : "var(--muted)")));
      const badgeHtml = isSplit
        ? `<span class="alert-badge badge-split">AUTO-SPLIT (${loads.length})</span>`
        : ws.nearMax
        ? `<span class="alert-badge badge-wait">NEAR MAX (${ws.pct}%)</span>`
        : c >= T
        ? `<span class="alert-badge badge-ready">READY (${c}/${T})</span>`
        : c > 0
        ? `<span class="alert-badge badge-wait">NEED ${T - c} MORE</span>`
        : `<span class="alert-badge badge-empty">EMPTY</span>`;

      const barClass = ws.overloaded ? "over" : (ws.nearMax ? "near" : "");
      const barWidth = Math.min(100, ws.pct);
      const wtNote = isSplit
        ? `<div class="wt-note" style="color:var(--accent);">🔀 Total ${w.toFixed(2)} kg exceeds ${ws.max.toFixed(1)} kg cap — auto-split into <strong>${loads.length} balanced loads</strong>.</div>`
        : ws.nearMax
        ? `<div class="wt-note near">⚠️ Near Bosch max (${ws.pct}%) — keep drum ${b.drumFill}.</div>`
        : "";

      const renderPills = (arr) => arr.map(it =>
        `<span class="b-pill"><span>${escHtml(it.brand)} — ${escHtml(it.item)}${it.qty > 1 ? ` ×${it.qty}` : ""} (${(it.weightKg * it.qty).toFixed(2)} kg)</span> <button onclick="updateBagQty('${escAttr(it.code)}', -1)" title="Remove 1">×</button></span>`
      ).join("");

      const splitHtml = isSplit ? `<div class="split-loads-wrap">${loads.map((ld, idx) => {
        const lws = getWeightStatus(ld.weightKg, b.maxWeightKg);
        const ldet = getDetergentDose(ld.weightKg);
        return `
          <div class="split-load-card">
            <div class="split-load-head">
              <span class="split-load-title">🫧 Load ${ld.loadNum} of ${ld.totalLoads} (${ld.count} items)</span>
              <span class="split-load-meta">${ld.weightKg.toFixed(2)} / ${lws.max.toFixed(1)} kg (${lws.pct}%)</span>
            </div>
            <div class="wt-bar-track" style="margin-bottom:6px;"><div class="wt-bar-fill ${lws.overloaded ? "over" : (lws.nearMax ? "near" : "")}" style="width:${Math.min(100, lws.pct)}%"></div></div>
            <div class="b-specs" style="margin-bottom:6px;">${ldet}</div>
            <div class="b-items-pills" style="margin:4px 0 8px;">${renderPills(ld.items)}</div>
            <button class="btn btn-emerald btn-sm" onclick="openWashSheet('${b.id}', ${idx})">🫧 Launch Load ${ld.loadNum}</button>
          </div>`;
      }).join("")}</div>` : "";

      const pills = !isSplit ? renderPills(info.items) : "";

      return `
        <div class="b-card ${status}">
          <div class="b-head">
            <div class="ring-wrap">
              <svg viewBox="0 0 54 54">
                <circle cx="27" cy="27" r="22" fill="none" stroke="var(--soft)" stroke-width="5"/>
                <circle cx="27" cy="27" r="22" fill="none" stroke="${ringColor}" stroke-width="5"
                  stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
              </svg>
              <div class="ring-text" style="color:${ringColor}">${c}/${T}</div>
            </div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <div class="b-title">Batch ${b.num}: ${b.short}</div>
                ${badgeHtml}
              </div>
              <div class="b-specs">${b.dial} • ${b.temp} • ${b.rpm} • ${b.softener}</div>
            </div>
          </div>
          <div class="wt-meter">
            <div class="wt-head">
              <span>Dry Weight: <strong>${w.toFixed(2)} / ${ws.max.toFixed(1)} kg</strong> (${ws.pct}%)</span>
              <span style="color:var(--muted);">Drum: ${b.drumFill}</span>
            </div>
            <div class="wt-bar-track"><div class="wt-bar-fill ${barClass}" style="width:${barWidth}%"></div></div>
            ${wtNote}
          </div>
          ${isSplit ? splitHtml : (pills ? `<div class="b-items-pills">${pills}</div>` : `<div class="b-specs" style="margin-bottom:8px;">No clothes from this batch in your bag yet.</div>`)}
          ${c > 0 && c < T && !isSplit ? `<div class="mix-tip"><strong>Under-${T} Tip:</strong> ${b.combineNote}</div>` : ""}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${c > 0 && !isSplit ? `<button class="btn ${c >= T ? "btn-emerald" : "btn-amber"} btn-sm" onclick="openWashSheet('${b.id}')">${c >= T ? "🫧 Launch Bosch Wash" : "Wash Light Load Now"}</button>` : ""}
            <button class="btn btn-soft btn-sm" onclick="setBagFilter('${b.id}');switchTab('bag');">+ Add Clothes</button>
          </div>
        </div>`;
    }).join("");
  }

  function renderClosetView() {
    const garments = allGarments();
    document.getElementById("closetCount").textContent = `${garments.length} garments`;
    renderChips("closetChips", closetBatchFilter, "setClosetFilter");

    const q = document.getElementById("closetSearch").value.trim().toLowerCase();
    const list = garments.filter(g => {
      if (closetBatchFilter !== "all" && g.batchId !== closetBatchFilter) return false;
      if (q) {
        const hay = `${g.code} ${g.brand} ${g.item} ${g.blend} ${g.prep} ${g.dryIron} ${(g.flags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    document.getElementById("closetList").innerHTML =
      list.map(g => renderGarmentCard(g, true)).join("") ||
      `<div class="b-card" style="grid-column:1/-1;text-align:center;color:var(--muted);">No garments match your filter.</div>`;
  }

  function renderHistoryView() {
    const dc = state.washesSinceDrumClean;
    document.getElementById("drumCleanText").textContent = `${dc} / 20 washes since last Drum Clean${dc >= 20 ? " — Run Drum Clean!" : ""}`;
    document.getElementById("drumBar").style.width = `${Math.min(100, (dc / 20) * 100)}%`;

    const el = document.getElementById("historyList");
    if (!state.history.length) {
      el.innerHTML = `<div class="b-card"><div class="b-specs">No completed washes logged yet. When you launch a wash cycle from a batch, it will be recorded here automatically.</div></div>`;
      return;
    }
    el.innerHTML = state.history.map(h => `
      <div class="hist-card">
        <div class="hist-top">
          <div class="hist-title">Batch ${h.batchNum}: ${h.batchShort} (${h.count} clothes${h.weightKg ? ` • ${Number(h.weightKg).toFixed(2)} kg` : ""})</div>
          <div class="hist-date">${h.date}</div>
        </div>
        <div class="b-specs">${h.dial} • ${h.temp} • ${h.rpm} • ${h.detergent}</div>
        <div class="b-specs" style="margin-top:4px;">Items: ${h.codes.join(", ")}</div>
      </div>`).join("");
  }

  function renderAll() {
    const counts = getBatchCounts();
    renderBagView(counts);
    renderBatchesView(counts);
    renderClosetView();
    renderHistoryView();
  }

  function resolveLaunchLoad(batchId, loadIdx) {
    const info = getBatchCounts()[batchId];
    const b = getBatch(batchId);
    const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
    if (loadIdx !== null && loadIdx !== undefined && loads[loadIdx]) {
      return { b, load: loads[loadIdx], isSplitLoad: loads.length > 1, totalLoads: loads.length };
    }
    return {
      b,
      load: { loadNum: 1, totalLoads: 1, count: info.count, weightKg: info.weightKg, items: info.items },
      isSplitLoad: false,
      totalLoads: loads.length
    };
  }

  function updateChecklistProgress() {
    const rows = document.querySelectorAll("#wsPrepList .chk-row");
    let done = 0;
    rows.forEach(r => {
      const cb = r.querySelector("input");
      const isChecked = !!(cb && cb.checked);
      r.classList.toggle("checked", isChecked);
      if (isChecked) done++;
    });
    const el = document.getElementById("wsChkProgress");
    if (el) el.textContent = `${done}/${rows.length} done`;
  }

  window.openWashSheet = (batchId, loadIdx = null) => {
    activeLaunchBatchId = batchId;
    activeLaunchLoadIdx = loadIdx;
    const { b, load, isSplitLoad, totalLoads } = resolveLaunchLoad(batchId, loadIdx);
    const ws = getWeightStatus(load.weightKg, b.maxWeightKg);
    const isFull = load.count >= state.threshold;
    const det = getDetergentDose(load.weightKg);
    const speedEco = getSpeedEcoAdvice(b, load.weightKg);

    document.getElementById("wsTitle").textContent = isSplitLoad
      ? `Batch ${b.num}: ${b.short} — Load ${load.loadNum} of ${totalLoads}`
      : `Batch ${b.num}: ${b.short}`;
    document.getElementById("wsSub").textContent = `${load.count} clothes • ${load.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg (${ws.pct}%) • ${isSplitLoad ? "Auto-Split Safe Load" : (isFull ? "Full Load" : "Light Load")} • Est. ${b.durationMin} min`;

    const warnEl = document.getElementById("wsOverloadWarn");
    if (isSplitLoad) {
      warnEl.innerHTML = `<div class="overload-box" style="background:rgba(var(--accent-rgb),0.14);border-color:rgba(var(--accent-rgb),0.45);"><strong style="color:var(--accent);">🔀 Auto-Split Load ${load.loadNum} of ${totalLoads}:</strong> Launching this cycle clears <strong>only these ${load.count} items</strong> (${load.weightKg.toFixed(2)} kg) from your bag—the remaining load stays queued.</div>`;
    } else if (ws.overloaded) {
      warnEl.innerHTML = `<div class="overload-box">🚨 <strong>Bosch Overload Warning (+${ws.excessKg.toFixed(2)} kg over max):</strong> This load is <strong>${load.weightKg.toFixed(2)} kg</strong>, exceeding the <strong>${ws.max.toFixed(1)} kg</strong> safe cap for <strong>${b.dial}</strong> (${b.drumFill}). Use the Auto-Split loads in Batches to wash safely.</div>`;
    } else if (ws.nearMax) {
      warnEl.innerHTML = `<div class="overload-box" style="background:rgba(251,191,36,0.14);border-color:rgba(251,191,36,0.50);"><strong style="color:var(--amber);">⚠️ Near Bosch Max (${ws.pct}%):</strong> Dry weight is ${load.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg. Keep drum ${b.drumFill} so clothes rinse freely.</div>`;
    } else {
      warnEl.innerHTML = "";
    }

    document.getElementById("wsSpecs").innerHTML = `
      <div class="bp-cell"><div class="k">Bosch Dial</div><div class="v">${b.dial}</div></div>
      <div class="bp-cell"><div class="k">Temp / Spin</div><div class="v">${b.temp} • ${b.rpm}</div></div>
      <div class="bp-cell"><div class="k">Dry Weight &amp; Fill</div><div class="v" style="color:${ws.overloaded ? "var(--rose)" : (ws.nearMax ? "var(--amber)" : "var(--text)")}">${load.weightKg.toFixed(2)} / ${ws.max.toFixed(1)} kg (${b.drumFill})</div></div>
      <div class="bp-cell"><div class="k">Detergent Dose</div><div class="v">${det}</div></div>
      <div class="bp-cell span2"><div class="k">Speed / Eco Button</div><div class="v">${speedEco}</div></div>
    `;

    const items = load.items;
    const checks = [];
    const byFlag = (flag) => items.filter(i => (i.flags || []).includes(flag)).map(i => `${escHtml(i.brand)} — ${escHtml(i.item)}`);
    const insideItems = byFlag("inside-out");
    const noInsideItems = byFlag("no-inside-out");
    const handWashItems = byFlag("hand-wash");
    const meshItems = byFlag("mesh-bag");
    const zipItems = byFlag("zip-closed");
    const drawItems = byFlag("tie-drawstring");
    const noSoftItems = byFlag("no-softener");

    if (ws.overloaded) checks.push(`Split load first — remove at least ${ws.excessKg.toFixed(2)} kg to stay under ${ws.max.toFixed(1)} kg`);
    if (isSplitLoad) checks.push(`Load ONLY these ${load.count} items: ${items.map(i => `${escHtml(i.brand)} — ${escHtml(i.item)}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}`);
    if (insideItems.length) checks.push(`Turn inside out (${insideItems.length}): ${insideItems.join(", ")}`);
    if (noInsideItems.length) checks.push(`Keep RIGHT-SIDE OUT (tag rule): ${noInsideItems.join(", ")}`);
    if (handWashItems.length) checks.push(`Hand-wash preferred (or Gentle Wash 1.0 kg cold): ${handWashItems.join(", ")}`);
    if (meshItems.length) checks.push(`Place inside mesh laundry bag: ${meshItems.join(", ")}`);
    if (zipItems.length) checks.push(`Zip & fasten closed: ${zipItems.join(", ")}`);
    if (drawItems.length) checks.push(`Tie drawstrings in a loose bow: ${drawItems.join(", ")}`);
    if (noSoftItems.length || b.noSoftener) checks.push(`Skip fabric softener completely (${noSoftItems.length ? noSoftItems.length + " protected items" : "batch rule"})`);
    if (!state.hardWater) checks.push(`Engage Bosch "Water Plus" button (Softened Water Mode)`);
    checks.push(`Add ${det} to main detergent drawer`);

    const prepList = document.getElementById("wsPrepList");
    prepList.innerHTML = checks.map(c =>
      `<label class="chk-row"><input type="checkbox"/><span>${c}</span></label>`
    ).join("");
    prepList.querySelectorAll("input").forEach(cb => cb.addEventListener("change", updateChecklistProgress));
    updateChecklistProgress();

    const flatItems = byFlag("flat-dry");
    const promptItems = byFlag("remove-promptly");
    const noIronPrint = byFlag("no-iron-print");
    const dryLines = ["• Default: Shake out and shade line-dry (protects darks & elastane)."];
    if (flatItems.length) dryLines.push(`• <strong style="color:var(--amber)">Flat Dry Only / Do Not Wring:</strong> ${flatItems.join(", ")}`);
    if (promptItems.length) dryLines.push(`• <strong style="color:var(--accent)">Remove Immediately After Spin:</strong> ${promptItems.join(", ")}`);
    if (noIronPrint.length) dryLines.push(`• <strong>Never Iron Prints/Decals:</strong> ${noIronPrint.join(", ")}`);
    document.getElementById("wsDryList").innerHTML = dryLines.join("<br/>");

    document.getElementById("washSheet").classList.add("open");
  };

  document.getElementById("wsCloseBtn").onclick = () => document.getElementById("washSheet").classList.remove("open");
  document.getElementById("wsConfirmBtn").onclick = () => {
    if (!activeLaunchBatchId) return;
    const { b, load, isSplitLoad, totalLoads } = resolveLaunchLoad(activeLaunchBatchId, activeLaunchLoadIdx);
    const det = getDetergentDose(load.weightKg);
    const label = isSplitLoad ? `${b.short} (Load ${load.loadNum}/${totalLoads})` : b.short;

    state.history.unshift({
      batchNum: b.num,
      batchShort: label,
      count: load.count,
      weightKg: +load.weightKg.toFixed(2),
      dial: b.dial,
      temp: b.temp,
      rpm: b.rpm,
      detergent: det,
      codes: load.items.map(i => `${i.brand} — ${i.item}${i.qty > 1 ? ` ×${i.qty}` : ""}`),
      date: new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    });
    state.washesSinceDrumClean += 1;
    load.items.forEach(i => {
      const rem = (state.bag[i.code] || 0) - (i.qty || 1);
      if (rem <= 0) delete state.bag[i.code];
      else state.bag[i.code] = rem;
    });
    saveState();

    document.getElementById("washSheet").classList.remove("open");
    startCycleTimer(`Batch ${b.num} (${label})`, b.durationMin * 60);
    showToast(`🫧 <span>Wash started for <strong>Batch ${b.num} ${isSplitLoad ? `Load ${load.loadNum}` : ""}</strong> — ${load.count} items (${load.weightKg.toFixed(2)} kg) cleared from bag!</span>`, "ready");
    renderAll();
  };

  function startCycleTimer(label, seconds) {
    if (timerInterval) clearInterval(timerInterval);
    timerTotalSec = Math.max(1, seconds);
    timerRemainingSec = seconds;
    timerPaused = false;
    document.getElementById("timerLabel").textContent = label;
    document.getElementById("timerToggleBtn").textContent = "Pause";
    document.getElementById("timerBar").classList.add("active");
    updateTimerUI();
    timerInterval = setInterval(() => {
      if (timerPaused) return;
      timerRemainingSec--;
      updateTimerUI();
      if (timerRemainingSec <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
        playChime("ready");
        showToast(`🔔 <span><strong>${label}</strong> finished! Remove clothes promptly to prevent creasing.</span>`, "ready");
        document.getElementById("timerBar").classList.remove("active");
      }
    }, 1000);
  }

  function updateTimerUI() {
    const m = Math.floor(timerRemainingSec / 60);
    const s = timerRemainingSec % 60;
    document.getElementById("timerClock").textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    const fill = document.getElementById("timerProgressFill");
    if (fill && timerTotalSec > 0) {
      const pct = Math.min(100, Math.max(0, ((timerTotalSec - timerRemainingSec) / timerTotalSec) * 100));
      fill.style.width = `${pct.toFixed(1)}%`;
    }
  }

  document.getElementById("timerToggleBtn").onclick = () => {
    timerPaused = !timerPaused;
    document.getElementById("timerToggleBtn").textContent = timerPaused ? "Resume" : "Pause";
  };
  document.getElementById("timerStopBtn").onclick = () => {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    document.getElementById("timerBar").classList.remove("active");
  };

  window.switchTab = (tab) => {
    document.querySelectorAll(".tab-btn, .sb-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + tab));
    const titleEl = document.getElementById("topbarPageTitle");
    if (titleEl) titleEl.textContent = TAB_TITLES[tab] || "Shadow Wash";
    const stage = document.querySelector(".stage");
    if (stage) stage.scrollTop = 0;
  };
  document.querySelectorAll(".tab-btn, .sb-btn").forEach(b => b.addEventListener("click", () => window.switchTab(b.dataset.tab)));

  document.getElementById("bagSearch").addEventListener("input", renderAll);
  document.getElementById("closetSearch").addEventListener("input", renderClosetView);

  const bagOnlyBtn = document.getElementById("bagOnlyBtn");
  if (bagOnlyBtn) {
    bagOnlyBtn.onclick = () => {
      bagOnlyMode = !bagOnlyMode;
      bagOnlyBtn.classList.toggle("active", bagOnlyMode);
      renderAll();
    };
  }
  const bagSort = document.getElementById("bagSort");
  if (bagSort) {
    bagSort.addEventListener("change", () => {
      bagSortMode = bagSort.value;
      renderAll();
    });
  }
  const densityBtn = document.getElementById("densityBtn");
  function syncDensityUI() {
    document.body.classList.toggle("detailed-cards", !!state.detailedCards);
    if (densityBtn) {
      densityBtn.classList.toggle("active", !!state.detailedCards);
      densityBtn.textContent = state.detailedCards ? "📋 Detailed" : "✨ Clean";
    }
  }
  if (densityBtn) {
    densityBtn.onclick = () => {
      state.detailedCards = !state.detailedCards;
      saveState();
      syncDensityUI();
    };
  }

  // Dial Guide Modal
  const openDialGuide = () => document.getElementById("dialGuideSheet").classList.add("open");
  const dialGuideBtn = document.getElementById("dialGuideBtn");
  const sbDialGuideBtn = document.getElementById("sbDialGuideBtn");
  const dialGuideCloseBtn = document.getElementById("dialGuideCloseBtn");
  if (dialGuideBtn) dialGuideBtn.onclick = openDialGuide;
  if (sbDialGuideBtn) sbDialGuideBtn.onclick = openDialGuide;
  if (dialGuideCloseBtn) dialGuideCloseBtn.onclick = () => document.getElementById("dialGuideSheet").classList.remove("open");

  const agWeightPreset = document.getElementById("agWeightPreset");
  const agWeightInput = document.getElementById("agWeight");
  if (agWeightPreset && agWeightInput) {
    agWeightPreset.addEventListener("change", () => {
      if (agWeightPreset.value !== "custom") agWeightInput.value = agWeightPreset.value;
    });
    agWeightInput.addEventListener("input", () => {
      const val = parseFloat(agWeightInput.value);
      const match = Array.from(agWeightPreset.options).find(o => o.value !== "custom" && Math.abs(parseFloat(o.value) - val) < 0.001);
      agWeightPreset.value = match ? match.value : "custom";
    });
  }

  function openAddSheet() {
    document.getElementById("agBatch").innerHTML = BATCHES.map(b =>
      `<option value="${b.id}">Batch ${b.num}: ${b.name}</option>`
    ).join("");
    if (agWeightPreset) agWeightPreset.value = "0.20";
    if (agWeightInput) agWeightInput.value = "0.20";
    document.getElementById("addSheet").classList.add("open");
  }
  document.getElementById("openAddGarmentBtn").onclick = openAddSheet;
  document.getElementById("openAddGarmentBtn2").onclick = openAddSheet;
  const sbAddGarmentBtn = document.getElementById("sbAddGarmentBtn");
  if (sbAddGarmentBtn) sbAddGarmentBtn.onclick = openAddSheet;
  document.getElementById("agCloseBtn").onclick = () => document.getElementById("addSheet").classList.remove("open");
  document.getElementById("agSaveBtn").onclick = () => {
    const code = document.getElementById("agCode").value.trim().toUpperCase();
    const brand = document.getElementById("agBrand").value.trim();
    const item = document.getElementById("agItem").value.trim();
    const weightKg = parseFloat(document.getElementById("agWeight").value);
    if (!code || !brand || !item) return showToast("⚠️ Please fill Code, Brand, and Description.", "waiting");
    if (!isFinite(weightKg) || weightKg <= 0) return showToast("⚠️ Enter a valid dry weight (kg).", "waiting");
    if (allGarments().some(g => g.code === code)) return showToast("⚠️ That material code already exists.", "waiting");

    const batchId = document.getElementById("agBatch").value;
    const b = getBatch(batchId);
    state.customGarments.unshift({
      code, brand, item, batchId, weightKg: +weightKg.toFixed(2), color: "Custom",
      blend: document.getElementById("agBlend").value.trim() || "Custom blend",
      prep: document.getElementById("agPrep").value.trim() || "Wash inside out with similar colours.",
      dryIron: document.getElementById("agDry").value.trim() || "Shade line-dry.",
      flags: b.noSoftener ? ["no-softener", "inside-out"] : ["inside-out"]
    });
    saveState();
    ["agCode", "agBrand", "agItem", "agBlend", "agPrep", "agDry"].forEach(id => { document.getElementById(id).value = ""; });
    document.getElementById("addSheet").classList.remove("open");
    showToast(`✅ Added <strong>${escHtml(brand)} — ${escHtml(item)}</strong> (${weightKg.toFixed(2)} kg) to Batch ${b.num}.`, "ready");
    renderAll();
  };

  window.openEditSheet = (code) => {
    const g = allGarments().find(x => x.code === code);
    if (!g) return;
    activeEditCode = code;
    const isCustom = state.customGarments.some(x => x.code === code);
    const isEdited = !!(state.garmentEdits && state.garmentEdits[code]);

    document.getElementById("egCodeSub").textContent = `Code: ${code}`;
    document.getElementById("egBatch").innerHTML = BATCHES.map(b =>
      `<option value="${b.id}">Batch ${b.num}: ${b.name}</option>`
    ).join("");
    document.getElementById("egItem").value = g.item || "";
    document.getElementById("egBrand").value = g.brand || "";
    document.getElementById("egBatch").value = g.batchId;
    document.getElementById("egWeight").value = getGarmentWeight(g).toFixed(2);
    document.getElementById("egBlend").value = g.blend || "";
    document.getElementById("egPrep").value = g.prep || "";
    document.getElementById("egDry").value = g.dryIron || "";

    const resetBtn = document.getElementById("egResetBtn");
    if (isCustom) {
      resetBtn.textContent = "Delete";
      resetBtn.style.display = "inline-flex";
    } else if (isEdited) {
      resetBtn.textContent = "Reset Default";
      resetBtn.style.display = "inline-flex";
    } else {
      resetBtn.style.display = "none";
    }
    document.getElementById("editSheet").classList.add("open");
  };

  document.getElementById("egCloseBtn").onclick = () => document.getElementById("editSheet").classList.remove("open");
  document.getElementById("egSaveBtn").onclick = () => {
    if (!activeEditCode) return;
    const item = document.getElementById("egItem").value.trim();
    const brand = document.getElementById("egBrand").value.trim();
    const w = parseFloat(document.getElementById("egWeight").value);
    if (!item || !brand) return showToast("⚠️ Name and Brand cannot be empty.", "waiting");
    if (!isFinite(w) || w <= 0) return showToast("⚠️ Enter a valid dry weight (kg).", "waiting");

    const patch = {
      item,
      brand,
      batchId: document.getElementById("egBatch").value,
      weightKg: +w.toFixed(2),
      blend: document.getElementById("egBlend").value.trim() || "Not specified",
      prep: document.getElementById("egPrep").value.trim() || "Wash inside out with similar colours.",
      dryIron: document.getElementById("egDry").value.trim() || "Shade line-dry."
    };

    const customIdx = state.customGarments.findIndex(x => x.code === activeEditCode);
    if (customIdx >= 0) {
      state.customGarments[customIdx] = { ...state.customGarments[customIdx], ...patch };
    } else {
      if (!state.garmentEdits) state.garmentEdits = {};
      state.garmentEdits[activeEditCode] = patch;
    }
    saveState();
    document.getElementById("editSheet").classList.remove("open");
    showToast(`✅ Updated <strong>${escHtml(brand)} — ${escHtml(item)}</strong> (${w.toFixed(2)} kg)`, "ready");
    renderAll();
  };

  document.getElementById("egResetBtn").onclick = () => {
    if (!activeEditCode) return;
    const customIdx = state.customGarments.findIndex(x => x.code === activeEditCode);
    if (customIdx >= 0) {
      state.customGarments.splice(customIdx, 1);
      delete state.bag[activeEditCode];
      showToast(`🗑️ Deleted custom item <strong>${escHtml(activeEditCode)}</strong>.`);
    } else if (state.garmentEdits && state.garmentEdits[activeEditCode]) {
      delete state.garmentEdits[activeEditCode];
      showToast(`↩️ Reset <strong>${escHtml(activeEditCode)}</strong> to default.`);
    }
    saveState();
    document.getElementById("editSheet").classList.remove("open");
    renderAll();
  };

  // Accent swatches
  function applyAccent() {
    const acc = state.accent || "cyan";
    document.documentElement.setAttribute("data-accent", acc);
    document.querySelectorAll("#accentSwatches .swatch").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.accent === acc);
    });
  }
  document.querySelectorAll("#accentSwatches .swatch").forEach(btn => {
    btn.addEventListener("click", () => {
      state.accent = btn.dataset.accent;
      saveState();
      applyAccent();
    });
  });

  document.getElementById("settingsBtn").onclick = () => {
    document.getElementById("setThreshold").value = state.threshold;
    document.getElementById("setChime").checked = state.chime;
    document.getElementById("setSoftWater").checked = !state.hardWater;
    const setDetailed = document.getElementById("setDetailed");
    if (setDetailed) setDetailed.checked = !!state.detailedCards;
    applyAccent();
    document.getElementById("settingsSheet").classList.add("open");
  };
  document.getElementById("setCloseBtn").onclick = () => {
    const val = parseInt(document.getElementById("setThreshold").value, 10);
    state.threshold = isNaN(val) ? 5 : Math.min(12, Math.max(2, val));
    state.chime = document.getElementById("setChime").checked;
    state.hardWater = !document.getElementById("setSoftWater").checked;
    const setDetailed = document.getElementById("setDetailed");
    if (setDetailed) state.detailedCards = setDetailed.checked;
    saveState();
    syncDensityUI();
    document.getElementById("settingsSheet").classList.remove("open");
    renderAll();
  };
  document.getElementById("clearBagBtn").onclick = () => {
    state.bag = {};
    saveState();
    document.getElementById("settingsSheet").classList.remove("open");
    showToast("🧺 Laundry bag emptied.");
    renderAll();
  };
  document.getElementById("resetDrumBtn").onclick = () => {
    state.washesSinceDrumClean = 0;
    saveState();
    showToast("✨ Bosch Drum Clean counter reset to 0/20.", "ready");
    renderAll();
  };
  document.getElementById("clearHistBtn").onclick = () => {
    state.history = [];
    saveState();
    renderHistoryView();
  };

  document.getElementById("exportBtn").onclick = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "shadow-wash-backup.json";
    a.click();
  };
  document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
  document.getElementById("importFile").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        state = { ...defaultState, ...parsed };
        saveState();
        applyTheme();
        applyAccent();
        syncDensityUI();
        renderAll();
        showToast("✅ Backup restored!", "ready");
      } catch {
        showToast("⚠️ Invalid backup file.", "waiting");
      }
    };
    reader.readAsText(file);
  };

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.getElementById("themeBtn").textContent = state.theme === "dark" ? "☀️" : "🌙";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", state.theme === "dark" ? "#070b14" : "#f4f7fb");
  }
  document.getElementById("themeBtn").onclick = () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    saveState();
    applyTheme();
  };

  document.querySelectorAll(".sheet-bg").forEach(bg => {
    bg.addEventListener("click", (e) => { if (e.target === bg) bg.classList.remove("open"); });
  });

  const forceUpdateBtn = document.getElementById("forceUpdateBtn");
  if (forceUpdateBtn) {
    forceUpdateBtn.onclick = async () => {
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.unregister()));
        }
      } catch {}
      showToast("🔄 Fetching latest version (saved data preserved)...", "ready");
      setTimeout(() => {
        window.location.replace(window.location.pathname + "?u=" + Date.now());
      }, 250);
    };
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    let swReloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      }).catch(() => {});
    });
  }

  applyTheme();
  applyAccent();
  syncDensityUI();
  renderAll();
})();
