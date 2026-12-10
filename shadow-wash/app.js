(function () {
  const { BATCHES, GARMENTS: DEFAULT_GARMENTS } = window.SHADOW_WASH_DATA;

  const STORE_KEY = "shadow_wash_state_v1";
  const defaultState = {
    bag: {},
    customGarments: [],
    garmentEdits: {},
    history: [],
    washesSinceDrumClean: 0,
    threshold: 5,
    chime: true,
    hardWater: false
  };

  let state = loadState();
  let bagBatchFilter = "all";
  let activeEditCode = null;
  let activeDetailBatchId = null;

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

  function escAttr(str) {
    return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function getBatch(id) {
    return BATCHES.find(b => b.id === id) || BATCHES[0];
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
    return { max, pct, overloaded, nearMax };
  }

  function getLiquidDose(weightKg) {
    if (!state.hardWater) {
      if (weightKg <= 1.2) return "15 ml liquid";
      if (weightKg <= 2.4) return "20 ml liquid";
      return "25 ml liquid";
    }
    if (weightKg <= 1.2) return "30 ml liquid";
    if (weightKg <= 2.4) return "35 ml liquid";
    return "40 ml liquid";
  }

  function cleanDialName(dial) {
    return String(dial || "").replace(/\s*\(Water Plus ON\)/gi, "").trim();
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
      const notes = type === "overload" ? [520, 340, 520] : (type === "ready" ? [523.25, 659.25, 783.99] : [440, 523.25]);
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type === "overload" ? "triangle" : "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.11;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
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
      el.style.transition = "opacity .22s, transform .22s";
      setTimeout(() => el.remove(), 240);
    }, 2800);
  }

  window.updateBagQty = function (code, delta) {
    const garment = allGarments().find(g => g.code === code);
    if (!garment) return;
    const batch = getBatch(garment.batchId);
    const prevInfo = getBatchCounts()[garment.batchId];
    const prevLoads = computeAutoSplitLoads(prevInfo.items, batch.maxWeightKg);

    const cur = state.bag[code] || 0;
    const next = Math.max(0, cur + delta);
    if (next === 0) delete state.bag[code];
    else state.bag[code] = next;
    saveState();

    const newInfo = getBatchCounts()[garment.batchId];
    const newLoads = computeAutoSplitLoads(newInfo.items, batch.maxWeightKg);
    const T = state.threshold;

    if (delta > 0) {
      if (newLoads.length > 1 && newLoads.length > prevLoads.length) {
        playChime("overload");
        showToast(`Batch ${batch.num} (${batch.short}) split into ${newLoads.length} loads`, "overload");
      } else if (newInfo.count >= T && prevInfo.count < T) {
        playChime("ready");
        showToast(`Batch ${batch.num} (${batch.short}) ready to wash`, "ready");
      }
    }
    renderAll();
  };

  window.markBatchWashed = function (batchId, loadIdx = null) {
    const info = getBatchCounts()[batchId];
    const b = getBatch(batchId);
    if (!info || info.count <= 0) return;

    const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
    const isSplit = loadIdx !== null && loadIdx !== undefined && loads[loadIdx] && loads.length > 1;
    const load = isSplit
      ? loads[loadIdx]
      : { loadNum: 1, totalLoads: 1, count: info.count, weightKg: info.weightKg, items: info.items };

    const label = isSplit ? `${b.short} (Load ${load.loadNum}/${loads.length})` : b.short;
    const dose = getLiquidDose(load.weightKg);

    state.history.unshift({
      batchNum: b.num,
      batchShort: label,
      count: load.count,
      weightKg: +load.weightKg.toFixed(2),
      dial: cleanDialName(b.dial),
      temp: b.temp,
      rpm: b.rpm,
      detergent: dose,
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
    playChime("ready");
    document.getElementById("batchDetailSheet").classList.remove("open");
    showToast(`Washed Batch ${b.num}: ${label} (${load.count} items)`, "ready");
    renderAll();
  };

  window.openBatchDetail = function (batchId) {
    activeDetailBatchId = batchId;
    const b = getBatch(batchId);
    const info = getBatchCounts()[batchId];
    const hasBagItems = info.count > 0;
    const dose = getLiquidDose(hasBagItems ? info.weightKg : 1.5);
    const speedTip = b.id === "batch-8" ? "Speed ON (≤4 kg) or Off (>4 kg)" : "Speed ON, Water Plus ON";

    document.getElementById("bdTitle").textContent = `Batch ${b.num}: ${b.short}`;
    document.getElementById("bdSub").textContent = hasBagItems
      ? `${info.count} in bag • ${info.weightKg.toFixed(2)} / ${b.maxWeightKg.toFixed(1)} kg`
      : `Max ${b.maxWeightKg.toFixed(1)} kg`;

    document.getElementById("bdInstr").textContent = `${cleanDialName(b.dial)} • ${b.temp} • ${b.rpm} • ${dose}`;
    document.getElementById("bdInstrMeta").textContent = `${speedTip}. ${b.softener}. Turn graphic & dark items inside out; shade line-dry.`;

    const displayItems = hasBagItems
      ? info.items
      : allGarments().filter(g => g.batchId === batchId).map(g => ({ ...g, qty: 1 }));

    document.getElementById("bdClothesHead").textContent = hasBagItems ? "Clothes in Bag" : "Clothes in This Batch";
    document.getElementById("bdClothesCount").textContent = `${displayItems.length} listed`;
    document.getElementById("bdClothesList").innerHTML = displayItems.map((it, idx) => `
      <li class="numbered-item">
        <span class="num-left">
          <span class="num-idx">${idx + 1}.</span>
          <span class="num-name">${escHtml(it.brand)} — ${escHtml(it.item)}${it.qty > 1 ? ` ×${it.qty}` : ""}</span>
        </span>
        <span class="num-wt">${(getGarmentWeight(it) * (it.qty || 1)).toFixed(2)} kg</span>
      </li>
    `).join("");

    const washBtn = document.getElementById("bdWashBtn");
    if (hasBagItems) {
      washBtn.style.display = "inline-flex";
      washBtn.textContent = "Wash";
      washBtn.onclick = () => window.markBatchWashed(batchId, null);
    } else {
      washBtn.style.display = "none";
    }

    document.getElementById("batchDetailSheet").classList.add("open");
  };

  window.setBagFilter = function (id) {
    bagBatchFilter = (bagBatchFilter === id && id !== "all") ? "all" : id;
    renderAll();
  };

  function renderSummaryAndGallery(counts) {
    const T = state.threshold;
    let totalItems = 0, readyCount = 0, splitCount = 0;
    BATCHES.forEach(b => {
      const info = counts[b.id];
      const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
      totalItems += info.count;
      if (loads.length > 1) splitCount++;
      if (info.count >= T || loads.length > 1) readyCount++;
    });

    document.getElementById("galBagCount").textContent = `${totalItems} item${totalItems === 1 ? "" : "s"}`;
    document.getElementById("galReadyCount").textContent = `${readyCount} ready`;
    document.getElementById("galHistCount").textContent = `${state.history.length} wash${state.history.length === 1 ? "" : "es"}`;

    const pillText = splitCount > 0
      ? `${readyCount} Ready (${splitCount} Split)`
      : `${readyCount} Batch${readyCount === 1 ? "" : "es"}`;

    [["homeReadyStrip", "homeReadyPill"], ["bagReadyStrip", "bagReadyPill"]].forEach(([sId, pId]) => {
      const strip = document.getElementById(sId);
      const pill = document.getElementById(pId);
      if (!strip || !pill) return;
      pill.textContent = pillText;
      strip.className = "ready-strip" + (splitCount > 0 ? " has-split" : (readyCount > 0 ? " has-ready" : ""));
    });

    const badgeBag = document.getElementById("badgeBag");
    badgeBag.textContent = totalItems;
    badgeBag.className = "tab-badge is-blue" + (totalItems > 0 ? " show" : "");

    const badgeBatches = document.getElementById("badgeBatches");
    badgeBatches.textContent = readyCount;
    badgeBatches.className = "tab-badge" + (readyCount > 0 ? " show" : "") + (splitCount > 0 ? " is-red" : "");
  }

  function renderVerticalMeters(counts) {
    const T = state.threshold;
    const resetBtn = document.getElementById("vMeterResetBtn");
    if (resetBtn) resetBtn.style.display = bagBatchFilter !== "all" ? "inline-block" : "none";

    document.getElementById("vMeterGrid").innerHTML = BATCHES.map(b => {
      const info = counts[b.id];
      const ws = getWeightStatus(info.weightKg, b.maxWeightKg);
      const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
      const isSplit = loads.length > 1;
      const pctCount = Math.round((info.count / T) * 100);
      const fillPct = info.count === 0 ? 0 : Math.min(100, Math.max(12, Math.max(pctCount, ws.pct)));
      const stateCls = isSplit ? "st-over" : (ws.nearMax ? "st-near" : (info.count >= T ? "st-ready" : ""));
      const activeCls = bagBatchFilter === b.id ? "active" : "";

      return `
        <button class="v-col ${activeCls}" onclick="setBagFilter('${b.id}')" title="Batch ${b.num}: ${b.short} (${info.count}/${T})">
          <span class="v-num">${info.count}</span>
          <span class="v-tank"><span class="v-fill ${stateCls}" style="height:${fillPct}%"></span></span>
          <span class="v-lbl">B${b.num}</span>
        </button>`;
    }).join("");
  }

  function renderBagView(counts) {
    renderVerticalMeters(counts);

    const q = document.getElementById("bagSearch").value.trim().toLowerCase();
    const list = allGarments().filter(g => {
      if (bagBatchFilter !== "all" && g.batchId !== bagBatchFilter) return false;
      if (q) {
        const hay = `${g.code} ${g.brand} ${g.item} ${g.color} ${g.blend}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => ((state.bag[b.code] || 0) > 0 ? 1 : 0) - ((state.bag[a.code] || 0) > 0 ? 1 : 0));

    document.getElementById("bagGarmentList").innerHTML = list.map(g => {
      const batch = getBatch(g.batchId);
      const qty = state.bag[g.code] || 0;
      const wt = getGarmentWeight(g);
      const safeCode = escAttr(g.code);

      return `
        <div class="g-card ${qty > 0 ? "in-bag" : ""}">
          <div class="g-info">
            <button class="g-title-btn" onclick="openEditSheet('${safeCode}')">${escHtml(g.brand)} — ${escHtml(g.item)}</button>
            <div class="g-sub">
              <span class="g-dot" style="background:${batch.color}"></span>
              <span>B${batch.num} ${batch.short}</span>
              <span>•</span>
              <span class="g-wt">${wt.toFixed(2)} kg</span>
            </div>
          </div>
          <div class="stepper">
            ${qty > 0 ? `<button class="step-btn" onclick="updateBagQty('${safeCode}', -1)">−</button><span class="step-qty">${qty}</span>` : ""}
            <button class="step-btn add" onclick="updateBagQty('${safeCode}', 1)">+</button>
          </div>
        </div>`;
    }).join("") || `<div class="b-card" style="text-align:center;color:var(--muted);">No matching items.</div>`;
  }

  function renderBatchesView(counts) {
    const T = state.threshold;
    const activeCount = BATCHES.filter(b => counts[b.id].count > 0).length;
    document.getElementById("batchesSummary").textContent = `${activeCount} active`;

    const sorted = [...BATCHES].sort((a, b) => counts[b.id].count - counts[a.id].count);

    document.getElementById("batchGrid").innerHTML = sorted.map(b => {
      const info = counts[b.id];
      const c = info.count;
      const w = info.weightKg;
      const ws = getWeightStatus(w, b.maxWeightKg);
      const loads = computeAutoSplitLoads(info.items, b.maxWeightKg);
      const isSplit = loads.length > 1;

      const stCls = isSplit ? "st-over" : (ws.nearMax ? "st-near" : (c >= T ? "st-ready" : (c > 0 ? "st-wait" : "")));
      const pillCls = isSplit ? "pill-red" : (ws.nearMax ? "pill-orange" : (c >= T ? "pill-green" : (c > 0 ? "pill-blue" : "pill-muted")));
      const pillTxt = isSplit ? `${loads.length} Loads` : (c >= T ? `Ready (${c})` : (c > 0 ? `${c}/${T}` : "Empty"));
      const fillPct = c === 0 ? 0 : Math.min(100, Math.max(ws.pct, Math.round((c / T) * 100)));

      const splitRows = isSplit ? `<div class="split-list">${loads.map((ld, idx) => `
        <div class="split-row">
          <div class="split-row-info">
            <div class="split-row-title">Load ${ld.loadNum} of ${ld.totalLoads}</div>
            <div class="split-row-meta">${ld.count} items • ${ld.weightKg.toFixed(2)} / ${b.maxWeightKg.toFixed(1)} kg</div>
          </div>
          <button class="btn btn-green btn-sm" onclick="markBatchWashed('${b.id}', ${idx})">Wash</button>
        </div>`).join("")}</div>` : "";

      return `
        <div class="b-card ${stCls}">
          <div class="b-top">
            <button class="b-title-btn" onclick="openBatchDetail('${b.id}')">
              <div class="b-title-row">
                <span class="b-title">Batch ${b.num}: ${b.short}</span>
                <span class="pill ${pillCls}">${pillTxt}</span>
              </div>
              <div class="b-sub">${cleanDialName(b.dial)} • ${w.toFixed(2)} / ${b.maxWeightKg.toFixed(1)} kg</div>
            </button>
            ${c > 0 && !isSplit ? `<button class="btn ${c >= T ? "btn-green" : "btn-white"} btn-sm" onclick="markBatchWashed('${b.id}')">Wash</button>` : ""}
          </div>
          <div class="bar-track" style="${isSplit ? "margin-bottom:4px;" : "margin-bottom:0;"}">
            <div class="bar-fill ${stCls}" style="width:${fillPct}%"></div>
          </div>
          ${splitRows}
        </div>`;
    }).join("");

    // Drum Clean under Batches
    const dc = state.washesSinceDrumClean;
    const drumCard = document.getElementById("drumCard");
    const drumBar = document.getElementById("drumBar");
    document.getElementById("drumCleanText").textContent = `${dc} / 20 washes${dc >= 20 ? " — Due" : ""}`;
    drumCard.classList.toggle("due", dc >= 20);
    drumBar.style.width = `${Math.min(100, (dc / 20) * 100)}%`;
    drumBar.className = "bar-fill " + (dc >= 20 ? "st-over" : (dc >= 15 ? "st-near" : "st-ready"));
  }

  function renderHistoryView() {
    const el = document.getElementById("historyList");
    if (!state.history.length) {
      el.innerHTML = `<div class="b-card" style="text-align:center;color:var(--muted);">No washes logged yet.</div>`;
      return;
    }
    el.innerHTML = state.history.map(h => `
      <div class="hist-card">
        <div class="hist-top">
          <div class="hist-title">Batch ${h.batchNum}: ${escHtml(h.batchShort)} (${h.count})</div>
          <div class="hist-date">${escHtml(h.date)}</div>
        </div>
        <div class="hist-sub">${escHtml(h.dial)} • ${escHtml(h.temp)} • ${escHtml(h.detergent)}</div>
        <div class="hist-sub" style="margin-top:4px;color:var(--text-2);">${escHtml((h.codes || []).join(", "))}</div>
      </div>`).join("");
  }

  function renderAll() {
    const counts = getBatchCounts();
    renderSummaryAndGallery(counts);
    renderBagView(counts);
    renderBatchesView(counts);
    renderHistoryView();
  }

  window.switchTab = function (tab) {
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + tab));
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    const stage = document.querySelector(".stage");
    if (stage) stage.scrollTop = 0;
  };

  document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => window.switchTab(b.dataset.tab)));
  document.getElementById("homeBrandBtn").onclick = () => window.switchTab("home");
  document.getElementById("menuBtn").onclick = () => window.switchTab("home");
  document.getElementById("bagSearch").addEventListener("input", renderAll);
  document.getElementById("bdCloseBtn").onclick = () => document.getElementById("batchDetailSheet").classList.remove("open");

  // Add Item Sheet
  const agWeightPreset = document.getElementById("agWeightPreset");
  const agWeightInput = document.getElementById("agWeight");
  agWeightPreset.addEventListener("change", () => {
    if (agWeightPreset.value !== "custom") agWeightInput.value = agWeightPreset.value;
  });
  agWeightInput.addEventListener("input", () => {
    const val = parseFloat(agWeightInput.value);
    const match = Array.from(agWeightPreset.options).find(o => o.value !== "custom" && Math.abs(parseFloat(o.value) - val) < 0.001);
    agWeightPreset.value = match ? match.value : "custom";
  });

  document.getElementById("openAddGarmentBtn").onclick = () => {
    document.getElementById("agBatch").innerHTML = BATCHES.map(b => `<option value="${b.id}">Batch ${b.num}: ${b.short}</option>`).join("");
    agWeightPreset.value = "0.20";
    agWeightInput.value = "0.20";
    document.getElementById("addSheet").classList.add("open");
  };
  document.getElementById("agCloseBtn").onclick = () => document.getElementById("addSheet").classList.remove("open");
  document.getElementById("agSaveBtn").onclick = () => {
    const code = document.getElementById("agCode").value.trim().toUpperCase();
    const brand = document.getElementById("agBrand").value.trim();
    const item = document.getElementById("agItem").value.trim();
    const weightKg = parseFloat(document.getElementById("agWeight").value);
    if (!code || !brand || !item) return showToast("Fill Code, Brand, and Name", "waiting");
    if (!isFinite(weightKg) || weightKg <= 0) return showToast("Enter a valid weight", "waiting");
    if (allGarments().some(g => g.code === code)) return showToast("Code already exists", "waiting");

    const batchId = document.getElementById("agBatch").value;
    state.customGarments.unshift({
      code, brand, item, batchId, weightKg: +weightKg.toFixed(2), color: "Custom",
      blend: document.getElementById("agBlend").value.trim() || "Custom",
      prep: document.getElementById("agPrep").value.trim() || "Wash inside out",
      dryIron: document.getElementById("agDry").value.trim() || "Shade line-dry",
      flags: ["inside-out"]
    });
    saveState();
    ["agCode", "agBrand", "agItem", "agBlend", "agPrep", "agDry"].forEach(id => { document.getElementById(id).value = ""; });
    document.getElementById("addSheet").classList.remove("open");
    showToast(`Added ${brand} — ${item}`, "ready");
    renderAll();
  };

  // Edit Item Sheet (triggered by tapping garment title in Bag)
  window.openEditSheet = function (code) {
    const g = allGarments().find(x => x.code === code);
    if (!g) return;
    activeEditCode = code;
    const isCustom = state.customGarments.some(x => x.code === code);
    const isEdited = !!(state.garmentEdits && state.garmentEdits[code]);

    document.getElementById("egCodeSub").textContent = code;
    document.getElementById("egBatch").innerHTML = BATCHES.map(b => `<option value="${b.id}">Batch ${b.num}: ${b.short}</option>`).join("");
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
      resetBtn.textContent = "Reset";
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
    if (!item || !brand) return showToast("Name and Brand required", "waiting");
    if (!isFinite(w) || w <= 0) return showToast("Valid weight required", "waiting");

    const patch = {
      item, brand,
      batchId: document.getElementById("egBatch").value,
      weightKg: +w.toFixed(2),
      blend: document.getElementById("egBlend").value.trim() || "",
      prep: document.getElementById("egPrep").value.trim() || "",
      dryIron: document.getElementById("egDry").value.trim() || ""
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
    showToast(`Saved ${brand} — ${item}`, "ready");
    renderAll();
  };

  document.getElementById("egResetBtn").onclick = () => {
    if (!activeEditCode) return;
    const customIdx = state.customGarments.findIndex(x => x.code === activeEditCode);
    if (customIdx >= 0) {
      state.customGarments.splice(customIdx, 1);
      delete state.bag[activeEditCode];
      showToast("Item deleted");
    } else if (state.garmentEdits && state.garmentEdits[activeEditCode]) {
      delete state.garmentEdits[activeEditCode];
      showToast("Reset to default");
    }
    saveState();
    document.getElementById("editSheet").classList.remove("open");
    renderAll();
  };

  // Settings
  document.getElementById("settingsBtn").onclick = () => {
    document.getElementById("setThreshold").value = state.threshold;
    document.getElementById("setChime").checked = state.chime;
    document.getElementById("setHardWater").checked = !!state.hardWater;
    document.getElementById("settingsSheet").classList.add("open");
  };
  document.getElementById("setCloseBtn").onclick = () => {
    const val = parseInt(document.getElementById("setThreshold").value, 10);
    state.threshold = isNaN(val) ? 5 : Math.min(12, Math.max(2, val));
    state.chime = document.getElementById("setChime").checked;
    state.hardWater = document.getElementById("setHardWater").checked;
    saveState();
    document.getElementById("settingsSheet").classList.remove("open");
    renderAll();
  };
  document.getElementById("clearBagBtn").onclick = () => {
    state.bag = {};
    saveState();
    document.getElementById("settingsSheet").classList.remove("open");
    showToast("Bag emptied");
    renderAll();
  };
  document.getElementById("resetDrumBtn").onclick = () => {
    state.washesSinceDrumClean = 0;
    saveState();
    showToast("Drum Clean reset", "ready");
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
        renderAll();
        showToast("Backup restored", "ready");
      } catch {
        showToast("Invalid backup file", "waiting");
      }
    };
    reader.readAsText(file);
  };

  document.querySelectorAll(".sheet-bg").forEach(bg => {
    bg.addEventListener("click", (e) => { if (e.target === bg) bg.classList.remove("open"); });
  });

  document.getElementById("forceUpdateBtn").onclick = async () => {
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
    showToast("Updating...", "ready");
    setTimeout(() => window.location.replace(window.location.pathname + "?u=" + Date.now()), 200);
  };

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

  renderAll();
})();
