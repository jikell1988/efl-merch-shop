function getProjectProduct(project, baseProduct) {
  const ov = (project && project.productOverrides && project.productOverrides[baseProduct.id]) || {};
  return {
    ...baseProduct,
    image: ov.image !== undefined ? ov.image : baseProduct.image,
    driveImage: ov.driveImage !== undefined ? ov.driveImage : (baseProduct.driveImage || ""),
    price: ov.price !== undefined ? Number(ov.price) : baseProduct.price,
    short: ov.short !== undefined ? ov.short : baseProduct.short,
    details: ov.details !== undefined ? ov.details : baseProduct.details,
    specs: {
      ...baseProduct.specs,
      modell: ov.modell !== undefined ? ov.modell : baseProduct.specs.modell,
      material: ov.material !== undefined ? ov.material : baseProduct.specs.material,
      gewicht: ov.gewicht !== undefined ? ov.gewicht : baseProduct.specs.gewicht,
      passform: ov.passform !== undefined ? ov.passform : baseProduct.specs.passform,
      veredelung: ov.veredelung !== undefined ? ov.veredelung : baseProduct.specs.veredelung
    }
  };
}

function getOfferedProductsForProject(project) {
  if (!project) return [];
  return products.filter((p) => project.offeredProductIds.includes(p.id)).map((p) => getProjectProduct(project, p));
}

function getProjectProgressInfo(phase) {
  const totalSteps = PROJECT_PHASES.length;
  const idx = Math.max(0, PROJECT_PHASES.indexOf(phase));
  const palette = [
    { bar: "linear-gradient(90deg, #6b7280, #9ca3af)", color: "#b8c0ce", glow: "rgba(156, 163, 175, 0.24)" },
    { bar: "linear-gradient(90deg, #ff4d4d, #ff7b7b)", color: "#93c5fd", glow: "rgba(59, 130, 246, 0.36)" },
    { bar: "linear-gradient(90deg, #c7c9d1, #e5e7eb)", color: "#e5e7eb", glow: "rgba(229, 231, 235, 0.28)" },
    { bar: "linear-gradient(90deg, #e05252, #ff7b7b)", color: "#93c5fd", glow: "rgba(59, 130, 246, 0.34)" },
    { bar: "linear-gradient(90deg, #9ca3af, #f3f4f6)", color: "#f3f4f6", glow: "rgba(243, 244, 246, 0.30)" },
    { bar: "linear-gradient(90deg, #d1d5db, #ffffff)", color: "#ffffff", glow: "rgba(255, 255, 255, 0.32)" }
  ];
  return { stepIndex: idx, totalSteps, percent: Math.round(((idx + 1) / totalSteps) * 100), ...(palette[idx] || palette[0]) };
}

function getGlitchTimingForIndex(index) {
  const skewDelays = [-1.2, -5.4, -8.1, -2.7, -6.9, -4.1];
  const s1Delays = [-0.8, -4.3, -6.7, -2.1, -5.8, -3.4];
  const s2Delays = [-3.6, -1.7, -7.4, -5.2, -1.1, -8.5];
  const skewDurs = [8.8, 10.6, 9.5, 11.4, 8.2, 10.1];
  const s1Durs = [7.6, 9.2, 8.4, 10.3, 7.1, 8.9];
  const s2Durs = [9.4, 11.2, 8.7, 10.8, 9.9, 11.8];
  const i = Math.max(0, Number(index) || 0);
  return {
    skewDelay: `${skewDelays[i % skewDelays.length]}s`,
    s1Delay: `${s1Delays[i % s1Delays.length]}s`,
    s2Delay: `${s2Delays[i % s2Delays.length]}s`,
    skewDur: `${skewDurs[i % skewDurs.length]}s`,
    s1Dur: `${s1Durs[i % s1Durs.length]}s`,
    s2Dur: `${s2Durs[i % s2Durs.length]}s`
  };
}

function renderProjectsOverview() {
  if (!projectsGridEl) return;
  projectsGridEl.innerHTML = lanProjects.map((proj, projIndex) => {
    const allowed = hasProjectAccess(proj);
    const prog = getProjectProgressInfo(proj.phase);
    const t = getGlitchTimingForIndex(projIndex);
    const stepLabels = PROJECT_PHASES.map((ph, i) => `<span class="${i < prog.stepIndex ? "done" : (i === prog.stepIndex ? "current" : "")}" title="${escapeAttr(ph)}">${escapeHtml(ph)}</span>`).join("");

    return `
      <article class="project-card ${allowed ? "unlocked" : "locked"}">
        <div>
          <div class="project-meta">
            <span class="role-badge ${allowed ? "granted" : "denied"}">
              ${allowed
                ? `<span class="glitch-text-layer" data-glitch-text="Zugriff freigeschaltet" style="--glitch-delay-skew:${t.skewDelay};--glitch-delay-s1:${t.s1Delay};--glitch-delay-s2:${t.s2Delay};--glitch-dur-skew:${t.skewDur};--glitch-dur-s1:${t.s1Dur};--glitch-dur-s2:${t.s2Dur};">Zugriff freigeschaltet</span>`
                : `Keine Rolle: ${escapeHtml(proj.requiredRole)}`}
            </span>
            <span style="color: ${prog.color}; font-weight: 700;">Phase: ${escapeHtml(proj.phase)}</span>
          </div>
          <h3>${escapeHtml(proj.name)}</h3>
          <p>${escapeHtml(proj.description)}</p>
          <div class="project-dates">${escapeHtml(proj.schedule)} · ${proj.offeredProductIds.length} Produkt${proj.offeredProductIds.length === 1 ? "" : "e"} aktiv · Rolle: <strong>${escapeHtml(proj.requiredRole)}</strong></div>
          <div class="project-progress-wrap" aria-label="Projektfortschritt: ${prog.percent} %">
            <div class="project-progress-header">
              <span class="project-progress-label">Fortschritt · Schritt ${prog.stepIndex + 1} von ${prog.totalSteps} (${escapeHtml(proj.phase)})</span>
              <span class="project-progress-percent" style="color: ${prog.color};">${prog.percent} %</span>
            </div>
            <div class="project-progress-track">
              <div class="project-progress-fill" style="width: ${prog.percent}%; background: ${prog.bar}; box-shadow: 0 0 12px ${prog.glow};"></div>
            </div>
            <div class="project-progress-steps">${stepLabels}</div>
          </div>
        </div>
        <button type="button" class="btn-project-open" ${allowed ? `onclick="openProjectShop('${escapeJsAttr(proj.id)}')"` : "disabled"}>
          ${allowed ? "Bestellfenster öffnen →" : "Kein Zugriff (Rolle fehlt)"}
        </button>
      </article>
    `;
  }).join("");
}

function openProjectShop(projectId) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  if (!hasProjectAccess(proj)) {
    alert(`Du besitzt nicht die erforderliche Discord-Rolle „${proj.requiredRole}“ für dieses Projekt.`);
    return;
  }
  currentProject = proj;
  activeProduct = null;
  lockedConfigurator = false;
  document.getElementById("project-title").textContent = proj.name;
  document.getElementById("project-subtitle").textContent = `${proj.schedule} · Artikel wählen und Nickname festlegen.`;
  document.getElementById("project-phase-tag").textContent = `Phase: ${proj.phase}`;
  renderProducts();
  renderDefaultPanel();
  switchTab("shop");
  loadDriveFilesForProject(proj);
}

function renderProducts() {
  const offered = getOfferedProductsForProject(currentProject);
  if (!offered.length) {
    gridEl.innerHTML = `<p style="color: var(--muted);">Für dieses Projekt sind aktuell keine Produkte freigeschaltet.</p>`;
    return;
  }
  gridEl.innerHTML = offered.map((p) => {
    const candidates = getProductImageCandidates(currentProject, p);
    const firstSrc = candidates[0] || "";
    const hintPath = `${getProjectProductFolder(currentProject)}/${(p.baseFileId || p.id.replace(/-\d{4}$/, ""))}.jpg`;
    return `
      <button type="button" class="product-card ${activeProduct && activeProduct.id === p.id ? "selected" : ""}"
              onmouseenter="previewProduct('${escapeJsAttr(p.id)}')"
              onclick="openConfigurator('${escapeJsAttr(p.id)}')">
        <div class="product-thumb">
          ${firstSrc
            ? `<img src="${escapeAttr(firstSrc)}" alt="${escapeAttr(p.name)}" data-candidates="${escapeAttr(candidates.join("|"))}" data-cand-idx="0" data-fallback-label="${escapeAttr(p.name)}" data-hint-path="${escapeAttr(hintPath)}" onerror="handleProductThumbError(this)">`
            : `Bild-Platzhalter (${escapeHtml(p.name)})`}
        </div>
        <h3>${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.short)}</p>
      </button>
    `;
  }).join("");
}

function previewProduct(id) {
  if (lockedConfigurator) return;
  const p = getOfferedProductsForProject(currentProject).find((item) => item.id === id);
  if (!p) return;
  const s = p.specs;
  panelEl.innerHTML = `
    <div style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700; margin-bottom:6px;">Produktdetails</div>
    <h2>${escapeHtml(p.name)}</h2>
    <p>${escapeHtml(p.details)}</p>
    <div style="margin-top:16px; border-top:1px solid rgba(255,255,255,0.1); padding-top:14px; display:grid; gap:10px; font-size:0.88rem;">
      <div><span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Modell</span><strong>${escapeHtml(s.modell)}</strong></div>
      <div><span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Material / Stoff</span><strong>${escapeHtml(s.material)}</strong></div>
      <div><span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Stoffgewicht / Maße</span><strong>${escapeHtml(s.gewicht)}</strong></div>
      <div><span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Passform</span><strong>${escapeHtml(s.passform)}</strong></div>
      <div><span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Druck / Veredelung</span><strong>${escapeHtml(s.veredelung)}</strong></div>
    </div>
    <p style="font-size:0.83rem; color: var(--accent); margin-top:16px;">Anklicken für Größe &amp; Nickname.</p>
  `;
}

function renderDefaultPanel() {
  panelEl.innerHTML = `
    <div style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700; margin-bottom:6px;">Partner &amp; Ablauf</div>
    <h2>Unsere Druckerei</h2>
    <p>Alle Artikel für <strong>${escapeHtml(currentProject ? currentProject.name : "dieses Projekt")}</strong> werden gesammelt über unsere Partner-Druckerei produziert.</p>
    <p><strong>Ablauf:</strong> Produkte &amp; Nicknames sammeln → Druckerei-Angebot einholen → Gesamtpreis bestätigen.</p>
    <p style="font-size:0.85rem; color:var(--muted); margin-top:14px;">Produkt links anklicken zum Konfigurieren.</p>
  `;
}

function openConfigurator(id) {
  if (!currentProject || !hasProjectAccess(currentProject)) {
    alert("Kein Zugriff auf dieses LAN-Projekt.");
    return;
  }
  if (lockedConfigurator && activeProduct && activeProduct.id === id) {
    closeConfigurator();
    return;
  }
  activeProduct = getOfferedProductsForProject(currentProject).find((item) => item.id === id);
  if (!activeProduct) return;
  lockedConfigurator = true;
  selectedSize = !activeProduct.sizes.length ? "" : (activeProduct.id === "tshirt" ? currentUser.defaultShirtSize : currentUser.defaultHoodieSize);
  renderProducts();
  renderConfigurator();
}

function closeConfigurator() {
  activeProduct = null;
  lockedConfigurator = false;
  renderProducts();
  renderDefaultPanel();
}

function setSize(size) {
  selectedSize = size;
  renderConfigurator();
}

function renderConfigurator() {
  const p = activeProduct;
  panelEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
      <span style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700;">Konfigurator · ${escapeHtml(currentProject.name)}</span>
      <button type="button" onclick="closeConfigurator()" style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.16); color:var(--muted); padding:5px 10px; border-radius:8px; font-size:0.8rem; cursor:pointer;">Schließen ✕</button>
    </div>
    <h2>${escapeHtml(p.name)} konfigurieren</h2>
    <p>${escapeHtml(p.details)}</p>
    ${p.sizes.length ? `<div class="field"><label>Größe</label><div class="sizes">${p.sizes.map((s) => `<button type="button" class="${s === selectedSize ? "active" : ""}" onclick="setSize('${escapeJsAttr(s)}')">${escapeHtml(s)}</button>`).join("")}</div></div>` : ""}
    <div class="field"><label>Nickname auf Artikel</label><input type="text" id="nick-input" value="${escapeAttr(currentUser.activeNickname)}" placeholder="Dein Nickname..." /></div>
    <div class="field"><label>Menge</label><input type="number" id="qty-input" value="1" min="1" max="20" /></div>
    <button type="button" class="btn-primary" onclick="addToCart()">In den Warenkorb legen</button>
    <button type="button" class="btn-ghost" onclick="closeConfigurator()">Abbrechen</button>
  `;
}

function addToCart() {
  if (!currentProject || !hasProjectAccess(currentProject)) return;
  const nick = document.getElementById("nick-input").value.trim();
  const qty = Math.max(1, Number(document.getElementById("qty-input").value) || 1);
  if (!nick) return alert("Bitte gib einen Nickname ein.");
  cart.push({ projectId: currentProject.id, projectName: currentProject.name, product: activeProduct.name, price: Number(activeProduct.price || 0), size: selectedSize, nick, qty });
  updateCart();
  closeConfigurator();
}

function removeCartItem(index) {
  cart.splice(index, 1);
  updateCart();
}

function updateCart() {
  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  cartCountEl.textContent = totalItems;
  if (!cart.length) {
    cartListEl.innerHTML = `<p style="color: var(--muted);">Dein Warenkorb ist noch leer.</p>`;
    return;
  }
  const totalEstimate = cart.reduce((sum, item) => sum + (Number(item.price || 0) * item.qty), 0);
  const bpDisplay = currentUser.backprintNickname || currentUser.activeNickname || "-";
  cartListEl.innerHTML =
    cart.map((item, idx) => `
      <div class="cart-row">
        <div>
          <strong>${item.qty}× ${escapeHtml(item.product)}</strong>
          <span style="color: var(--accent); font-size: 0.85rem;"> · ${escapeHtml(item.projectName)}</span>
          ${item.size ? ` · Größe <strong>${escapeHtml(item.size)}</strong>` : ""}<br />
          <small style="color: var(--muted);">Nickname: ${escapeHtml(item.nick)}</small>
        </div>
        <button type="button" class="btn-ghost" style="width:auto; margin:0;" onclick="removeCartItem(${idx})">Entfernen</button>
      </div>
    `).join("") +
    `<div style="margin-top: 18px; padding: 16px; border-radius: 12px; background: rgba(19, 25, 38, 0.55); border: 1px solid rgba(240, 244, 250, 0.14);">
      <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:8px;">
        <span>Artikel gesamt: <strong>${totalItems}</strong></span>
        <span>Backprint-Nick: <strong>${escapeHtml(bpDisplay)}</strong></span>
        <span>Richtwert Rohware: <strong>${totalEstimate.toFixed(2).replace(".", ",")} €</strong></span>
      </div>
      <button type="button" class="btn-primary" id="submit-order-btn" onclick="submitCartOrder()" ${isSubmittingOrder ? "disabled" : ""}>
        ${isSubmittingOrder ? "Sende Bestellung..." : "Verbindlich bestellen & in Tabelle eintragen"}
      </button>
    </div>`;
}

async function submitCartOrder() {
  if (!cart.length || isSubmittingOrder) return;
  isSubmittingOrder = true;
  updateCart();

  const bpName = (currentUser.backprintNickname || currentUser.activeNickname || "-").trim();
  const grouped = new Map();
  for (const item of cart) {
    const key = item.projectId || "efl-5";
    if (!grouped.has(key)) grouped.set(key, { projectId: key, projectName: item.projectName || key, items: [] });
    grouped.get(key).items.push({ name: item.product, size: item.size || "-", qty: item.qty, nick: item.nick, price: Number(item.price || 0) });
  }

  const createdOrders = [];
  for (const group of grouped.values()) {
    const payload = { projectId: group.projectId, projectName: group.projectName, backprintName: bpName, items: group.items };
    const apiResult = await callWorkerApi("/api/orders", "POST", payload);
    createdOrders.push(apiResult && apiResult.order ? apiResult.order : {
      orderId: `ORD-${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
      username: currentUser.activeNickname,
      ...payload
    });
  }

  orderHistory = [...createdOrders, ...orderHistory];
  cart = [];
  isSubmittingOrder = false;
  updateCart();
  renderHistory();
  switchTab("history");
  alert("Bestellung erfasst! Deine Positionen wurden in der Historie abgelegt und an die Tabelle übermittelt.");
}

function renderHistory() {
  const histEl = document.getElementById("history-list");
  if (!histEl) return;
  if (!orderHistory.length) {
    histEl.innerHTML = `<p style="color: var(--muted);">Noch keine abgeschlossenen Bestellungen vorhanden.</p>`;
    return;
  }
  histEl.innerHTML = orderHistory.map((ord) => {
    const dateStr = ord.createdAt ? new Date(ord.createdAt).toLocaleString("de-DE") : "";
    const itemsText = (ord.items || []).map((it) => `${it.qty}× ${escapeHtml(it.name || it.product || "")}${it.size && it.size !== "-" ? ` (${escapeHtml(it.size)})` : ""}${it.nick ? ` · Nick: ${escapeHtml(it.nick)}` : ""}`).join(", ");
    return `
      <div class="history-card">
        <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
          <strong>${escapeHtml(ord.projectName || ord.projectId || "LAN-Projekt")}</strong>
          <span style="font-family: ui-monospace, monospace; font-size:0.78rem; color:#93c5fd;">${escapeHtml(ord.orderId || "")}${dateStr ? ` · ${escapeHtml(dateStr)}` : ""}</span>
        </div>
        <div style="font-size:0.9rem; margin-bottom:4px;">${itemsText}</div>
        <small style="color: var(--muted);">Backprint-Nick: ${escapeHtml(ord.backprintName || "-")}</small>
      </div>
    `;
  }).join("");
}
