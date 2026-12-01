function createCustomCatalogProduct({ name, shortText, detailsText, materialText, hasSizes }) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return null;
  const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "produkt";
  const newId = `${baseSlug}-${Date.now().toString().slice(-4)}`;
  products.push({
    id: newId,
    baseFileId: baseSlug,
    name: cleanName,
    price: 12.00,
    short: (shortText || "").trim() || `Individueller LAN-Artikel (${cleanName}).`,
    details: (detailsText || "").trim() || `Selbstdefinierter Artikel für diese LAN-Kampagne: ${cleanName}.`,
    specs: {
      modell: "Wird von der Druckerei ergänzt",
      material: (materialText || "").trim() || "Wird von der Druckerei ergänzt",
      gewicht: "Angabe folgt",
      passform: hasSizes ? "Unisex" : "Einheitsgröße / Standard",
      veredelung: "LAN-Branding + Nickname"
    },
    sizes: hasSizes ? ["S", "M", "L", "XL", "XXL"] : [],
    image: "",
    driveImage: ""
  });
  return newId;
}

function renderNewProjectProductChecklist() {
  const container = document.getElementById("new-proj-products");
  const existingCbs = Array.from(container.querySelectorAll(".new-proj-prod-cb"));
  if (existingCbs.length) newProjCheckedIds = existingCbs.filter((cb) => cb.checked).map((cb) => cb.value);
  else if (!newProjCheckedIds) newProjCheckedIds = products.map((p) => p.id);

  container.innerHTML = products.map((p) => `
    <div class="check-row">
      <label>
        <input type="checkbox" class="new-proj-prod-cb" value="${escapeAttr(p.id)}" ${newProjCheckedIds.includes(p.id) ? "checked" : ""} />
        <span>${escapeHtml(p.name)}</span>
      </label>
      <span style="color: var(--muted); font-size: 0.78rem;">${p.sizes.length ? "Größen + Nick" : "Nick only"}</span>
    </div>
  `).join("");
}

function switchAdminSubtab(subtab) {
  activeAdminSubtab = subtab;
  document.querySelectorAll(".admin-subtab-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.adminSubtab === subtab));
  ["projects", "create", "products"].forEach((key) => {
    const el = document.getElementById("admin-subtab-" + key);
    if (el) el.classList.toggle("hide", key !== subtab);
  });
  if (subtab === "products") renderAdminProductsEditor();
}

function renderAdminArea() {
  if (!isAdminUser()) return;
  if (!lanProjects.some((p) => p.id === adminSelectedProjectId) && lanProjects.length) adminSelectedProjectId = lanProjects[0].id;

  const listEl = document.getElementById("admin-projects-list");
  listEl.innerHTML = lanProjects.length ? lanProjects.map((proj) => {
    const currentFolder = normalizeDriveFolderName(proj.imageFolder || proj.name);
    return `
      <div class="admin-project-item">
        <div class="admin-project-top">
          <div>
            <strong>${escapeHtml(proj.name)}</strong><br />
            <small style="color: var(--muted);">Rolle: ${escapeHtml(proj.requiredRole)} · Google-Drive-Ordner: Shop/${escapeHtml(currentFolder)} · ${proj.offeredProductIds.length} Produkte aktiv</small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-mini" onclick="openProjectInAdminProducts('${escapeJsAttr(proj.id)}')">Produkte &amp; Texte →</button>
            <button type="button" class="btn-danger-mini" onclick="deleteProject('${escapeJsAttr(proj.id)}')">Löschen</button>
          </div>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label for="admin-folder-${escapeAttr(proj.id)}">Google-Drive-Ordner (im Shop-Ordner)</label>
          <div class="dropdown-row">
            <input type="text" id="admin-folder-${escapeAttr(proj.id)}" value="${escapeAttr(currentFolder)}" placeholder="z. B. SL2 oder EFL5" />
            <button type="button" class="btn-mini" onclick="updateProjectDriveFolder('${escapeJsAttr(proj.id)}', document.getElementById('admin-folder-${escapeJsAttr(proj.id)}').value)">Speichern</button>
          </div>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label>Projektphase</label>
          <select onchange="updateProjectPhase('${escapeJsAttr(proj.id)}', this.value)">
            ${PROJECT_PHASES.map((ph) => `<option value="${escapeAttr(ph)}" ${ph === proj.phase ? "selected" : ""}>${escapeHtml(ph)}</option>`).join("")}
          </select>
        </div>
      </div>
    `;
  }).join("") : `<p style="color: var(--muted);">Noch keine LAN-Projekte vorhanden. Lege über „Neues Projekt“ eines an.</p>`;

  if (activeAdminSubtab === "products") renderAdminProductsEditor();
}

function selectAdminProject(projectId) {
  adminSelectedProjectId = projectId;
  const proj = lanProjects.find((p) => p.id === projectId);
  if (proj) loadDriveFilesForProject(proj);
  renderAdminProductsEditor();
}

function deleteProject(projectId) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj || !confirm(`Projekt „${proj.name}“ wirklich löschen?`)) return;
  lanProjects = lanProjects.filter((p) => p.id !== projectId);
  if (currentProject && currentProject.id === projectId) {
    currentProject = null;
    activeProduct = null;
    lockedConfigurator = false;
  }
  if (adminSelectedProjectId === projectId) adminSelectedProjectId = lanProjects.length ? lanProjects[0].id : null;
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function openProjectInAdminProducts(projectId) {
  adminSelectedProjectId = projectId;
  const proj = lanProjects.find((p) => p.id === projectId);
  if (proj) loadDriveFilesForProject(proj);
  switchAdminSubtab("products");
  renderAdminArea();
}

function updateProjectDriveFolder(projectId, newFolderName) {
  const proj = lanProjects.find((p) => p.id === projectId);
  const cleaned = normalizeDriveFolderName(newFolderName);
  if (!proj || !cleaned) return alert("Bitte einen gültigen Drive-Ordnernamen eingeben.");
  const oldKey = getFolderCacheKey(proj);
  proj.imageFolder = cleaned;
  delete driveFolderFilesCache[oldKey];
  delete driveFolderFilesCache[getFolderCacheKey(proj)];
  renderProjectsOverview();
  renderAdminArea();
  if (currentProject && currentProject.id === projectId) loadDriveFilesForProject(proj);
  persistProjectsToCloud();
  alert(`Drive-Ordner für „${proj.name}“ auf „Shop/${cleaned}“ aktualisiert.`);
}

function updateProjectPhase(projectId, newPhase) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  proj.phase = newPhase;
  if (currentProject && currentProject.id === projectId) document.getElementById("project-phase-tag").textContent = `Phase: ${proj.phase}`;
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function updateAdminDrivePreview(productId) {
  const selectEl = document.getElementById(`ov-drive-${productId}`);
  const previewBox = document.getElementById(`ov-drive-preview-${productId}`);
  if (!selectEl || !previewBox) return;
  const previewUrl = selectEl.options[selectEl.selectedIndex]?.dataset.preview || "";
  previewBox.innerHTML = previewUrl
    ? `<img src="${escapeAttr(previewUrl)}" alt="Vorschau" onerror="this.parentElement.innerHTML='<span>Keine Vorschau</span>';" />`
    : `<span>Keine Vorschau</span>`;
}

function renderAdminProductsEditor() {
  const editorEl = document.getElementById("admin-products-editor");
  const proj = lanProjects.find((p) => p.id === adminSelectedProjectId);
  if (!proj) return (editorEl.innerHTML = `<p style="color: var(--muted);">Kein Projekt ausgewählt.</p>`);

  const normalizedFolder = normalizeDriveFolderName(proj.imageFolder || proj.name);
  proj.imageFolder = normalizedFolder;
  const folderKey = getFolderCacheKey(proj);
  const driveFiles = driveFolderFilesCache[folderKey] || [];
  if (!Array.isArray(driveFolderFilesCache[folderKey]) && authToken) loadDriveFilesForProject(proj);

  editorEl.innerHTML = `
    <div class="admin-project-picker">
      ${lanProjects.map((p) => `<button type="button" class="admin-proj-chip ${p.id === proj.id ? "active" : ""}" onclick="selectAdminProject('${escapeJsAttr(p.id)}')">${escapeHtml(p.name)} (${escapeHtml(p.phase)})</button>`).join("")}
    </div>
    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
      <h2>Produkte für: ${escapeHtml(proj.name)}</h2>
      <span class="phase-tag">Phase: ${escapeHtml(proj.phase)}</span>
    </div>
    <p class="admin-sub">Google-Drive-Ordner: <strong>Shop/${escapeHtml(normalizedFolder)}</strong> · Wähle für jedes Produkt einfach die gewünschte Datei aus dem Dropdown und prüfe links die Vorschau.</p>
    <div style="margin-bottom: 18px;">
      ${products.map((baseP) => {
        const checked = proj.offeredProductIds.includes(baseP.id);
        const eff = getProjectProduct(proj, baseP);
        const currentDriveVal = eff.driveImage || "";
        const initialFileObj = driveFiles.find((f) => f.name === currentDriveVal || f.url === currentDriveVal);
        return `
          <div class="admin-prod-row">
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; margin:0;">
              <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleProjectProduct('${escapeJsAttr(proj.id)}', '${escapeJsAttr(baseP.id)}', this.checked)" />
              <strong>${escapeHtml(baseP.name)}</strong>
              <span style="color: var(--muted); font-size: 0.78rem;">(${baseP.sizes.length ? "Größen + Nick" : "Nick only"})</span>
            </label>
            <span style="font-size:0.78rem; color:${checked ? "var(--accent)" : "var(--muted)"};">${checked ? "Aktiv" : "Aus"}</span>
          </div>
          <details class="admin-prod-edit-card" open>
            <summary style="cursor:pointer; font-size:0.86rem; font-weight:700; color:var(--text);">Bild-Auswahl &amp; Druckerei-Texte für ${escapeHtml(baseP.name)}</summary>
            <div class="field" style="margin-top: 10px;">
              <label>Produktbild aus Google Drive wählen</label>
              <div class="admin-drive-picker">
                <div class="admin-drive-preview-box" id="ov-drive-preview-${escapeAttr(baseP.id)}">
                  ${initialFileObj && initialFileObj.url ? `<img src="${escapeAttr(initialFileObj.url)}" alt="Vorschau ${escapeAttr(baseP.name)}" />` : `<span>Keine Vorschau</span>`}
                </div>
                <div class="admin-drive-select-col">
                  <select id="ov-drive-${escapeAttr(baseP.id)}" onchange="updateAdminDrivePreview('${escapeJsAttr(baseP.id)}')">
                    <option value="">-- Kein Drive-Bild gewählt --</option>
                    ${driveFiles.map((file) => `<option value="${escapeAttr(file.name)}" data-preview="${escapeAttr(file.url)}" ${currentDriveVal && (currentDriveVal === file.name || currentDriveVal === file.url) ? "selected" : ""}>${escapeHtml(file.name)}</option>`).join("")}
                  </select>
                  <small style="display:block; margin-top:6px; color:var(--muted); font-size:0.75rem;">${driveFiles.length ? `${driveFiles.length} Bild(er) im Drive-Ordner gefunden.` : "Noch keine Bilder aus dem Drive-Ordner geladen oder Ordner leer."}</small>
                </div>
              </div>
            </div>
            <div class="field" style="margin-top: 10px;"><label>Karten-Kurztext</label><input type="text" id="ov-short-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.short)}" /></div>
            <div class="field" style="margin-top: 8px;"><label>Ausführliche Beschreibung</label><textarea id="ov-details-${escapeAttr(baseP.id)}">${escapeHtml(eff.details)}</textarea></div>
            <div class="field" style="margin-top: 8px;"><label>Druckerei · Modell</label><input type="text" id="ov-modell-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.modell)}" /></div>
            <div class="field" style="margin-top: 8px;"><label>Druckerei · Material / Stoff</label><input type="text" id="ov-material-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.material)}" /></div>
            <div class="field" style="margin-top: 8px;"><label>Druckerei · Stoffgewicht / Maße</label><input type="text" id="ov-gewicht-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.gewicht)}" /></div>
            <div class="field" style="margin-top: 8px;"><label>Druckerei · Passform</label><input type="text" id="ov-passform-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.passform)}" /></div>
            <div class="field" style="margin-top: 8px;"><label>Druckerei · Druck / Veredelung</label><input type="text" id="ov-veredelung-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.veredelung)}" /></div>
            <button type="button" class="btn-mini" style="margin-top: 10px;" onclick="saveProjectProductText('${escapeJsAttr(proj.id)}', '${escapeJsAttr(baseP.id)}')">Bild &amp; Texte speichern</button>
          </details>
        `;
      }).join("")}
    </div>
    <details class="admin-prod-edit-card">
      <summary style="cursor:pointer; font-size:0.95rem; font-weight:700; color:var(--accent);">+ Eigenen Produkttyp anlegen</summary>
      <div class="field" style="margin-top: 12px;"><label for="new-cat-name">Produktname</label><input type="text" id="new-cat-name" placeholder="z. B. Cap oder Turnbeutel" /></div>
      <div class="field"><label for="new-cat-short">Karten-Kurztext</label><input type="text" id="new-cat-short" placeholder="Kurzer Satz für die Produktkarte..." /></div>
      <div class="field"><label for="new-cat-details">Beschreibung</label><textarea id="new-cat-details" placeholder="Details zum neuen Artikel..."></textarea></div>
      <div class="field"><label for="new-cat-material">Material / Info</label><input type="text" id="new-cat-material" placeholder="z. B. 100 % Baumwolle / Canvas" /></div>
      <div class="field"><label style="display:flex; align-items:center; gap:8px; cursor:pointer; text-transform:none; letter-spacing:0; color:var(--text);"><input type="checkbox" id="new-cat-has-sizes" checked style="width:auto;" /><span>Größenauswahl (S–XXL) anbieten</span></label></div>
      <button type="button" class="btn-primary" id="add-catalog-product-btn">Anlegen &amp; in „${escapeHtml(proj.name)}“ aktivieren</button>
    </details>
  `;
}

function toggleProjectProduct(projectId, productId, isOffered) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  if (isOffered && !proj.offeredProductIds.includes(productId)) proj.offeredProductIds.push(productId);
  else if (!isOffered) proj.offeredProductIds = proj.offeredProductIds.filter((id) => id !== productId);
  if (currentProject && currentProject.id === projectId) renderProducts();
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function saveProjectProductText(projectId, productId) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  proj.productOverrides[productId] = {
    ...(proj.productOverrides[productId] || {}),
    driveImage: document.getElementById(`ov-drive-${productId}`)?.value || "",
    short: document.getElementById(`ov-short-${productId}`).value.trim(),
    details: document.getElementById(`ov-details-${productId}`).value.trim(),
    modell: document.getElementById(`ov-modell-${productId}`).value.trim(),
    material: document.getElementById(`ov-material-${productId}`).value.trim(),
    gewicht: document.getElementById(`ov-gewicht-${productId}`).value.trim(),
    passform: document.getElementById(`ov-passform-${productId}`).value.trim(),
    veredelung: document.getElementById(`ov-veredelung-${productId}`).value.trim()
  };
  if (currentProject && currentProject.id === projectId) {
    renderProducts();
    if (activeProduct && activeProduct.id === productId) {
      activeProduct = getProjectProduct(proj, products.find((x) => x.id === productId));
      renderConfigurator();
    }
  }
  persistProjectsToCloud();
  alert("Produktbild und Texte für das Projekt gespeichert.");
}
