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
    theme: "dark"
  };

  let state = loadState();
  let bagBatchFilter = "all";
  let closetBatchFilter = "all";
  let activeLaunchBatchId = null;
  let activeEditCode = null;

  let timerInterval = null;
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

  function getBatchCounts() {
    const counts = {};
    BATCHES.forEach(b => { counts[b.id] = { count: 0, items: [] }; });
    const garments = allGarments();
    Object.entries(state.bag).forEach(([code, qty]) => {
      if (qty <= 0) return;
      const g = garments.find(x => x.code === code);
      if (!g) return;
      if (!counts[g.batchId]) counts[g.batchId] = { count: 0, items: [] };
      counts[g.batchId].count += qty;
      counts[g.batchId].items.push({ ...g, qty });
    });
    return counts;
  }

  function playChime(type = "ready") {
    if (!state.chime) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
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
      el.style.transition = "opacity .25s";
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  window.updateBagQty = function (code, delta) {
    const garment = allGarments().find(g => g.code === code);
    if (!garment) return;
    const prevBatchCount = getBatchCounts()[garment.batchId].count;

    const cur = state.bag[code] || 0;
    const next = Math.max(0, cur + delta);
    if (next === 0) delete state.bag[code];
    else state.bag[code] = next;
    saveState();

    const newBatchCount = getBatchCounts()[garment.batchId].count;
    const batch = getBatch(garment.batchId);
    const T = state.threshold;

    if (delta > 0) {
      if (newBatchCount >= T && prevBatchCount < T) {
        playChime("ready");
        showToast(`✅ <span><strong>Batch ${batch.num} (${batch.short})</strong> reached ${newBatchCount}/${T} — Ready to wash!</span>`, "ready");
      } else if (newBatchCount >= T) {
        showToast(`🫧 <span><strong>Batch ${batch.num} (${batch.short})</strong> now has ${newBatchCount} items — Ready!</span>`, "ready");
      } else {
        const need = T - newBatchCount;
        showToast(`⏳ <span><strong>Batch ${batch.num} (${batch.short})</strong>: ${newBatchCount}/${T} in bag (${need} more for full load)</span>`, "waiting");
      }
    }
    renderAll();
  };

  function renderNotifications(counts) {
    const stack = document.getElementById("notifStack");
    const T = state.threshold;
    const readyBatches = BATCHES.filter(b => counts[b.id].count >= T);
    const waitingBatches = BATCHES.filter(b => counts[b.id].count > 0 && counts[b.id].count < T);

    let html = "";

    if (state.washesSinceDrumClean >= 20) {
      html += `
        <div class="alert-card alert-drum">
          <div class="alert-head">
            <div>
              <div class="alert-title">⚠️ Bosch Drum Clean Due</div>
              <div class="alert-sub">${state.washesSinceDrumClean} washes logged since last Drum Clean cycle.</div>
            </div>
            <span class="alert-badge" style="background:var(--rose);color:#fff;">Maintenance</span>
          </div>
        </div>`;
    }

    readyBatches.forEach(b => {
      const c = counts[b.id].count;
      html += `
        <div class="alert-card alert-ready">
          <div class="alert-head">
            <div>
              <div class="alert-title">✅ Batch ${b.num}: ${b.short} — Ready to Wash!</div>
              <div class="alert-sub">${c} clothes in bag (reached ${T}-item target) • ${b.dial} • ${b.temp} • ${b.rpm}</div>
            </div>
            <span class="alert-badge badge-ready">${c}/${T} READY</span>
          </div>
          <div class="alert-actions">
            <button class="btn btn-emerald btn-sm" onclick="openWashSheet('${b.id}')">🫧 Start Bosch Cycle</button>
            <button class="btn btn-soft btn-sm" onclick="switchTab('batches')">View Items</button>
          </div>
        </div>`;
    });

    waitingBatches.forEach(b => {
      const c = counts[b.id].count;
      const need = T - c;
      html += `
        <div class="alert-card alert-waiting">
          <div class="alert-head">
            <div>
              <div class="alert-title">⏳ Batch ${b.num}: ${b.short} — Under ${T} Clothes</div>
              <div class="alert-sub">${c} of ${T} in bag — add <strong>${need} more</strong> for a full load, or run a light load (${b.detergentLight}).</div>
            </div>
            <span class="alert-badge badge-wait">${c}/${T} WAIT</span>
          </div>
          <div class="alert-actions">
            <button class="btn btn-amber btn-sm" onclick="openWashSheet('${b.id}')">Wash Light Load (${c})</button>
          </div>
        </div>`;
    });

    if (!html) {
      html = `
        <div class="alert-card" style="background:var(--card);">
          <div class="alert-head">
            <div>
              <div class="alert-title">🧺 Laundry Bag is Empty</div>
              <div class="alert-sub">Tap <strong>+</strong> on any garment below to add dirty clothes. You'll be notified when a category reaches ${T} clothes—or stays under ${T}.</div>
            </div>
          </div>
        </div>`;
    }
    stack.innerHTML = html;
  }

  function renderGarmentCard(g, showDetails = false) {
    const batch = getBatch(g.batchId);
    const qty = state.bag[g.code] || 0;
    const flagsHtml = (g.flags || []).slice(0, 4).map(f => {
      const info = FLAG_LABELS[f] || [f, ""];
      return `<span class="flag ${info[1]}">${info[0]}</span>`;
    }).join("");
    const safeCode = escAttr(g.code);

    return `
      <div class="g-card ${qty > 0 ? "in-bag" : ""}">
        <div class="g-info">
          <div class="g-top">
            <span class="g-code">${escHtml(g.code)}</span>
            <span class="g-batch-dot" style="background:${batch.color}"></span>
            <span class="g-batch-lbl">B${batch.num} • ${batch.short}</span>
            <button class="edit-btn" onclick="openEditSheet('${safeCode}')" title="Edit garment name or details">✏️ Edit</button>
          </div>
          <div class="g-title">${escHtml(g.brand)} — ${escHtml(g.item)}</div>
          <div class="g-meta">${escHtml(g.blend)}</div>
          ${showDetails ? `<div class="g-meta" style="margin-top:4px;color:var(--text);opacity:0.88;"><strong>Prep:</strong> ${escHtml(g.prep)}</div><div class="g-meta" style="color:var(--text);opacity:0.82;"><strong>Dry/Iron:</strong> ${escHtml(g.dryIron)}</div>` : ""}
          ${flagsHtml ? `<div class="flag-row">${flagsHtml}</div>` : ""}
        </div>
        <div class="stepper">
          ${qty > 0 ? `<button class="step-btn" onclick="updateBagQty('${safeCode}', -1)">−</button><span class="step-qty">${qty}</span>` : ""}
          <button class="step-btn add" onclick="updateBagQty('${safeCode}', 1)">+</button>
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

  function renderBagView(counts) {
    const T = state.threshold;
    let total = 0, ready = 0, waiting = 0;
    BATCHES.forEach(b => {
      const c = counts[b.id].count;
      total += c;
      if (c >= T) ready++;
      else if (c > 0) waiting++;
    });
    document.getElementById("kpiTotal").textContent = total;
    document.getElementById("kpiReady").textContent = ready;
    document.getElementById("kpiWaiting").textContent = waiting;
    document.getElementById("hdrThreshold").textContent = T;

    const badgeBag = document.getElementById("badgeBag");
    badgeBag.textContent = total;
    badgeBag.className = "tab-badge" + (total > 0 ? " show" : "") + (ready === 0 && waiting > 0 ? " amber" : "");

    const badgeBatches = document.getElementById("badgeBatches");
    badgeBatches.textContent = ready > 0 ? ready : waiting;
    badgeBatches.className = "tab-badge" + ((ready + waiting) > 0 ? " show" : "") + (ready === 0 ? " amber" : "");

    renderNotifications(counts);
    renderChips("bagChips", bagBatchFilter, "setBagFilter");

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

    document.getElementById("bagGarmentList").innerHTML =
      list.map(g => renderGarmentCard(g, false)).join("") || `<div class="b-card">No garments match your search.</div>`;
  }

  function renderBatchesView(counts) {
    const T = state.threshold;
    const activeCount = BATCHES.filter(b => counts[b.id].count > 0).length;
    document.getElementById("batchesSummary").textContent = `${activeCount} of ${BATCHES.length} active`;

    const sorted = [...BATCHES].sort((a, b) => counts[b.id].count - counts[a.id].count);
    const circ = 2 * Math.PI * 22;

    document.getElementById("batchGrid").innerHTML = sorted.map(b => {
      const info = counts[b.id];
      const c = info.count;
      const pct = Math.min(1, c / T);
      const offset = circ * (1 - pct);
      const status = c >= T ? "ready" : (c > 0 ? "waiting" : "empty");
      const ringColor = status === "ready" ? "var(--emerald)" : (status === "waiting" ? "var(--amber)" : "var(--muted)");
      const badgeHtml = status === "ready"
        ? `<span class="alert-badge badge-ready">READY (${c}/${T})</span>`
        : status === "waiting"
        ? `<span class="alert-badge badge-wait">NEED ${T - c} MORE</span>`
        : `<span class="alert-badge badge-empty">EMPTY</span>`;

      const pills = info.items.map(it =>
        `<span class="b-pill"><span>${escHtml(it.brand)} — ${escHtml(it.item)}${it.qty > 1 ? ` ×${it.qty}` : ""}</span> <button onclick="updateBagQty('${escAttr(it.code)}', -1)" title="Remove 1">×</button></span>`
      ).join("");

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
          ${pills ? `<div class="b-items-pills">${pills}</div>` : `<div class="b-specs" style="margin-bottom:8px;">No clothes from this batch in your bag yet.</div>`}
          ${status === "waiting" ? `<div class="mix-tip"><strong>Under-${T} Tip:</strong> ${b.combineNote}</div>` : ""}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${c > 0 ? `<button class="btn ${status === "ready" ? "btn-emerald" : "btn-amber"} btn-sm" onclick="openWashSheet('${b.id}')">${status === "ready" ? "🫧 Launch Bosch Wash" : "Wash Light Load Now"}</button>` : ""}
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
      list.map(g => renderGarmentCard(g, true)).join("") || `<div class="b-card">No garments match your filter.</div>`;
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
          <div class="hist-title">Batch ${h.batchNum}: ${h.batchShort} (${h.count} clothes)</div>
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

  window.openWashSheet = (batchId) => {
    activeLaunchBatchId = batchId;
    const info = getBatchCounts()[batchId];
    const b = getBatch(batchId);
    const isFull = info.count >= state.threshold;
    const det = isFull ? b.detergentFull : b.detergentLight;

    document.getElementById("wsTitle").textContent = `Batch ${b.num}: ${b.short}`;
    document.getElementById("wsSub").textContent = `${info.count} clothes (${isFull ? "Full Load" : "Light Load — under " + state.threshold}) • Est. ${b.durationMin} min`;

    document.getElementById("wsSpecs").innerHTML = `
      <div class="bp-cell"><div class="k">Bosch Dial</div><div class="v">${b.dial}</div></div>
      <div class="bp-cell"><div class="k">Temp / Spin</div><div class="v">${b.temp} • ${b.rpm}</div></div>
      <div class="bp-cell"><div class="k">Detergent Dose</div><div class="v">${det}</div></div>
      <div class="bp-cell"><div class="k">Softener Rule</div><div class="v" style="color:${b.noSoftener ? "var(--rose)" : "var(--text)"}">${b.softener}</div></div>
    `;

    const items = info.items;
    const checks = [];
    const byFlag = (flag) => items.filter(i => (i.flags || []).includes(flag)).map(i => `${escHtml(i.brand)} — ${escHtml(i.item)}`);
    const insideItems = byFlag("inside-out");
    const noInsideItems = byFlag("no-inside-out");
    const handWashItems = byFlag("hand-wash");
    const meshItems = byFlag("mesh-bag");
    const zipItems = byFlag("zip-closed");
    const drawItems = byFlag("tie-drawstring");
    const noSoftItems = byFlag("no-softener");

    if (insideItems.length) checks.push(`Turn inside out (${insideItems.length}): ${insideItems.join(", ")}`);
    if (noInsideItems.length) checks.push(`Keep RIGHT-SIDE OUT (tag rule): ${noInsideItems.join(", ")}`);
    if (handWashItems.length) checks.push(`Hand-wash preferred (or ultra-gentle cold): ${handWashItems.join(", ")}`);
    if (meshItems.length) checks.push(`Place inside mesh laundry bag: ${meshItems.join(", ")}`);
    if (zipItems.length) checks.push(`Zip & fasten closed: ${zipItems.join(", ")}`);
    if (drawItems.length) checks.push(`Tie drawstrings in a loose bow: ${drawItems.join(", ")}`);
    if (noSoftItems.length || b.noSoftener) checks.push(`Skip fabric softener completely (${noSoftItems.length ? noSoftItems.length + " protected items" : "batch rule"})`);
    if (state.hardWater) checks.push(`Engage Bosch "Water Plus" button (Hard Water Mode enabled)`);
    checks.push(`Add ${det} to main detergent drawer`);

    document.getElementById("wsPrepList").innerHTML = checks.map(c =>
      `<label class="chk-row"><input type="checkbox"/><span>${c}</span></label>`
    ).join("");

    const flatItems = byFlag("flat-dry");
    const promptItems = byFlag("remove-promptly");
    const noIronPrint = byFlag("no-iron-print");
    const dryLines = ["• Default: Shake out and shade line-dry (protects darks & elastane)."];
    if (flatItems.length) dryLines.push(`• <strong style="color:var(--amber)">Flat Dry Only / Do Not Wring:</strong> ${flatItems.join(", ")}`);
    if (promptItems.length) dryLines.push(`• <strong style="color:var(--aqua)">Remove Immediately After Spin:</strong> ${promptItems.join(", ")}`);
    if (noIronPrint.length) dryLines.push(`• <strong>Never Iron Prints/Decals:</strong> ${noIronPrint.join(", ")}`);
    document.getElementById("wsDryList").innerHTML = dryLines.join("<br/>");

    document.getElementById("washSheet").classList.add("open");
  };

  document.getElementById("wsCloseBtn").onclick = () => document.getElementById("washSheet").classList.remove("open");
  document.getElementById("wsConfirmBtn").onclick = () => {
    if (!activeLaunchBatchId) return;
    const info = getBatchCounts()[activeLaunchBatchId];
    const b = getBatch(activeLaunchBatchId);
    const isFull = info.count >= state.threshold;
    const det = isFull ? b.detergentFull : b.detergentLight;

    state.history.unshift({
      batchNum: b.num,
      batchShort: b.short,
      count: info.count,
      dial: b.dial,
      temp: b.temp,
      rpm: b.rpm,
      detergent: det,
      codes: info.items.map(i => `${i.brand} — ${i.item}${i.qty > 1 ? ` ×${i.qty}` : ""}`),
      date: new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    });
    state.washesSinceDrumClean += 1;
    info.items.forEach(i => delete state.bag[i.code]);
    saveState();

    document.getElementById("washSheet").classList.remove("open");
    startCycleTimer(`Batch ${b.num} (${b.short})`, b.durationMin * 60);
    showToast(`🫧 <span>Wash started for <strong>Batch ${b.num}</strong> — ${info.count} items cleared from bag!</span>`, "ready");
    renderAll();
  };

  function startCycleTimer(label, seconds) {
    if (timerInterval) clearInterval(timerInterval);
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
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + tab));
  };
  document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => window.switchTab(b.dataset.tab)));

  document.getElementById("bagSearch").addEventListener("input", renderAll);
  document.getElementById("closetSearch").addEventListener("input", renderClosetView);

  function openAddSheet() {
    document.getElementById("agBatch").innerHTML = BATCHES.map(b =>
      `<option value="${b.id}">Batch ${b.num}: ${b.name}</option>`
    ).join("");
    document.getElementById("addSheet").classList.add("open");
  }
  document.getElementById("openAddGarmentBtn").onclick = openAddSheet;
  document.getElementById("openAddGarmentBtn2").onclick = openAddSheet;
  document.getElementById("agCloseBtn").onclick = () => document.getElementById("addSheet").classList.remove("open");
  document.getElementById("agSaveBtn").onclick = () => {
    const code = document.getElementById("agCode").value.trim().toUpperCase();
    const brand = document.getElementById("agBrand").value.trim();
    const item = document.getElementById("agItem").value.trim();
    if (!code || !brand || !item) return showToast("⚠️ Please fill Code, Brand, and Description.", "waiting");
    if (allGarments().some(g => g.code === code)) return showToast("⚠️ That material code already exists.", "waiting");

    const batchId = document.getElementById("agBatch").value;
    const b = getBatch(batchId);
    state.customGarments.unshift({
      code, brand, item, batchId, color: "Custom",
      blend: document.getElementById("agBlend").value.trim() || "Custom blend",
      prep: document.getElementById("agPrep").value.trim() || "Wash inside out with similar colours.",
      dryIron: document.getElementById("agDry").value.trim() || "Shade line-dry.",
      flags: b.noSoftener ? ["no-softener", "inside-out"] : ["inside-out"]
    });
    saveState();
    ["agCode", "agBrand", "agItem", "agBlend", "agPrep", "agDry"].forEach(id => { document.getElementById(id).value = ""; });
    document.getElementById("addSheet").classList.remove("open");
    showToast(`✅ Added <strong>${escHtml(code)}</strong> to Batch ${b.num}.`, "ready");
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
    if (!item || !brand) return showToast("⚠️ Name and Brand cannot be empty.", "waiting");

    const patch = {
      item,
      brand,
      batchId: document.getElementById("egBatch").value,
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
    showToast(`✅ Updated <strong>${escHtml(brand)} — ${escHtml(item)}</strong>`, "ready");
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

  document.getElementById("settingsBtn").onclick = () => {
    document.getElementById("setThreshold").value = state.threshold;
    document.getElementById("setChime").checked = state.chime;
    document.getElementById("setHardWater").checked = state.hardWater;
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
    if (meta) meta.setAttribute("content", state.theme === "dark" ? "#090f1a" : "#f1f5f9");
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
      setTimeout(() => window.location.reload(), 250);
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
  renderAll();
})();
