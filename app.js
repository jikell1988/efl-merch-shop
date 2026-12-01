const userPillBtn = document.getElementById("user-pill-btn");
const userDropdownEl = document.getElementById("user-dropdown");
const activeNickSelect = document.getElementById("active-nick-select");
const projectsGridEl = document.getElementById("projects-grid");
const gridEl = document.getElementById("product-grid");
const panelEl = document.getElementById("side-panel");
const cartCountEl = document.getElementById("cart-count");
const cartListEl = document.getElementById("cart-list");

function escapeAttr(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeJsAttr(str) {
  return escapeAttr(String(str || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'"));
}

function isAdminUser() {
  return Array.isArray(currentUser.roles) && currentUser.roles.includes(ADMIN_ROLE_NAME);
}

function hasProjectAccess(project) {
  if (isAdminUser()) return true;
  return Array.isArray(currentUser.roles) && currentUser.roles.includes(project.requiredRole);
}

function closeUserDropdown() {
  if (!userDropdownEl || !userPillBtn) return;
  userDropdownEl.classList.add("hide");
  userPillBtn.setAttribute("aria-expanded", "false");
}

function switchTab(target) {
  if (target === "admin" && !isAdminUser()) return alert("Für den Admin-Bereich wird die Admin-Rolle benötigt.");

  ["projects", "shop", "cart", "history", "admin"].forEach((tab) => {
    document.getElementById("tab-" + tab)?.classList.toggle("hide", tab !== target);
  });

  const navBtn = document.querySelector(".center-nav-btn");
  if (navBtn) {
    navBtn.textContent = target === "shop" && currentProject ? currentProject.name
      : target === "admin" ? "Admin-Bereich"
      : target === "cart" ? "Warenkorb"
      : target === "history" ? "Bestellhistorie"
      : "LAN-Projekte";
    navBtn.classList.toggle("active", target === "projects" || target === "shop");
  }

  document.getElementById("header-admin-badge")?.classList.toggle("active", target === "admin");
  document.querySelector(".cart-nav-btn")?.classList.toggle("active", target === "cart");
  document.getElementById("archive-glass-window")?.classList.toggle("hide", target !== "projects");

  if (target === "admin") renderAdminArea();
  else if (target === "history") renderHistory();
  else if (target === "cart") updateCart();
}

function syncUserUI() {
  const avatarEl = document.getElementById("user-avatar");
  const nameLabelEl = document.getElementById("user-name-label");
  const dropdownNameEl = document.getElementById("dropdown-discord-name");
  if (avatarEl) avatarEl.textContent = (currentUser.activeNickname || "?").charAt(0).toUpperCase() || "?";
  if (nameLabelEl) nameLabelEl.textContent = currentUser.activeNickname || "Gast_01";
  if (dropdownNameEl) dropdownNameEl.textContent = currentUser.discordName || "Gast_01";

  const roleChipsEl = document.getElementById("user-role-chips");
  if (roleChipsEl) {
    roleChipsEl.innerHTML = currentUser.roles.length
      ? currentUser.roles.map((r) => `<span class="role-chip ${r === ADMIN_ROLE_NAME ? "admin" : ""}">${escapeHtml(r)}</span>`).join("")
      : `<span style="font-size:0.76rem; color:var(--muted);">Keine Rollen</span>`;
  }

  const adminAllowed = isAdminUser();
  document.getElementById("open-admin-btn")?.classList.toggle("hide", !adminAllowed);
  document.getElementById("header-admin-badge")?.classList.toggle("hide", !adminAllowed);

  if (activeNickSelect) {
    activeNickSelect.innerHTML = currentUser.nicknames.map((nick) => `<option value="${escapeAttr(nick)}" ${nick === currentUser.activeNickname ? "selected" : ""}>${escapeHtml(nick)}</option>`).join("");
  }

  const editRow = document.getElementById("backprint-edit-row");
  const lockedInfo = document.getElementById("backprint-locked-info");
  if (editRow && lockedInfo) {
    editRow.classList.toggle("hide", currentUser.backprintLocked);
    lockedInfo.classList.toggle("hide", !currentUser.backprintLocked);
    if (currentUser.backprintLocked) lockedInfo.textContent = `Festgelegt: ${currentUser.backprintNickname} (nur durch Admin änderbar)`;
  }

  document.getElementById("admin-backprint-override-box")?.classList.toggle("hide", !adminAllowed);
  const adminBpInput = document.getElementById("admin-backprint-input");
  const panelBpInput = document.getElementById("admin-panel-bp-input");
  const panelBpStatus = document.getElementById("admin-panel-bp-status");
  if (adminBpInput && document.activeElement !== adminBpInput) adminBpInput.value = currentUser.backprintNickname || "";
  if (panelBpInput && document.activeElement !== panelBpInput) panelBpInput.value = currentUser.backprintNickname || "";
  if (panelBpStatus) {
    panelBpStatus.textContent = `Aktueller Backprint: ${currentUser.backprintNickname || "nicht festgelegt"} (${currentUser.backprintLocked ? "gesperrt" : "offen"})`;
  }

  const nickInput = document.getElementById("nick-input");
  if (nickInput) nickInput.value = currentUser.activeNickname;
  renderProjectsOverview();
}

function openBackprintLockedPopup(name) {
  const displayEl = document.getElementById("bp-popup-name-display");
  if (displayEl) displayEl.textContent = name || currentUser.backprintNickname || "-";
  document.getElementById("bp-lock-popup")?.classList.remove("hide");
}

function closeBackprintLockedPopup() {
  document.getElementById("bp-lock-popup")?.classList.add("hide");
}

function applyAdminBackprintChange(newName, keepLocked = true) {
  const cleaned = String(newName || "").trim();
  if (!cleaned) return alert("Bitte gib einen gültigen Backprint-Namen ein.");
  currentUser.backprintNickname = cleaned;
  currentUser.backprintLocked = Boolean(keepLocked);
  syncUserUI();
  renderAdminArea();
  persistBackprintToCloud(cleaned);
}

userPillBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const isOpen = !userDropdownEl.classList.contains("hide");
  userDropdownEl.classList.toggle("hide", isOpen);
  userPillBtn.setAttribute("aria-expanded", String(!isOpen));
});
userDropdownEl.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", closeUserDropdown);
gridEl.addEventListener("mouseleave", () => { if (!lockedConfigurator) renderDefaultPanel(); });

activeNickSelect.addEventListener("change", (e) => {
  currentUser.activeNickname = e.target.value;
  syncUserUI();
});

document.getElementById("save-nick-btn").addEventListener("click", () => {
  const input = document.getElementById("new-nick-input");
  const val = input.value.trim();
  if (!val) return;
  if (!currentUser.nicknames.includes(val)) currentUser.nicknames.push(val);
  currentUser.activeNickname = val;
  input.value = "";
  syncUserUI();
});

document.getElementById("bp-popup-ok-btn").addEventListener("click", closeBackprintLockedPopup);
document.getElementById("bp-lock-popup").addEventListener("click", (e) => {
  if (e.target && e.target.id === "bp-lock-popup") closeBackprintLockedPopup();
});

document.getElementById("lock-backprint-btn").addEventListener("click", () => {
  const val = document.getElementById("backprint-input").value.trim();
  if (!val) return alert("Bitte gib zuerst deinen Backprint-Nickname ein.");
  currentUser.backprintNickname = val;
  currentUser.backprintLocked = true;
  syncUserUI();
  openBackprintLockedPopup(val);
  persistBackprintToCloud(val);
});

["admin-save-backprint-btn", "admin-panel-bp-save-btn"].forEach((id) => {
  document.getElementById(id).addEventListener("click", () => {
    if (!isAdminUser()) return;
    const inputId = id.startsWith("admin-panel") ? "admin-panel-bp-input" : "admin-backprint-input";
    applyAdminBackprintChange(document.getElementById(inputId).value, true);
  });
});

["admin-unlock-backprint-btn", "admin-panel-bp-unlock-btn"].forEach((id) => {
  document.getElementById(id).addEventListener("click", () => {
    if (!isAdminUser()) return;
    currentUser.backprintLocked = false;
    syncUserUI();
    renderAdminArea();
  });
});

document.getElementById("default-shirt-size").addEventListener("change", (e) => { currentUser.defaultShirtSize = e.target.value; });
document.getElementById("default-hoodie-size").addEventListener("change", (e) => { currentUser.defaultHoodieSize = e.target.value; });
document.getElementById("open-admin-btn").addEventListener("click", () => { switchTab("admin"); closeUserDropdown(); });
document.getElementById("open-history-btn").addEventListener("click", () => { switchTab("history"); closeUserDropdown(); });
document.getElementById("header-admin-badge").addEventListener("click", () => switchTab("admin"));
document.getElementById("back-to-projects-btn").addEventListener("click", () => switchTab("projects"));
document.getElementById("cp-discord-login-btn").addEventListener("click", (e) => { e.preventDefault(); startRealDiscordLogin(); });

document.getElementById("logout-btn").addEventListener("click", () => {
  closeUserDropdown();
  authToken = "";
  currentUser.roles = [];
  try {
    sessionStorage.removeItem(DISCORD_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch (_) {}
  syncUserUI();
  openDiscordLoginModal(currentUser.discordName);
});

document.getElementById("inline-add-prod-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("inline-custom-prod-name");
  const modeSelect = document.getElementById("inline-custom-prod-mode");
  const name = nameInput.value.trim();
  if (!name) return alert("Bitte gib zuerst einen Produktnamen für das neue Produkt ein.");
  newProjCheckedIds = Array.from(document.querySelectorAll(".new-proj-prod-cb")).filter((cb) => cb.checked).map((cb) => cb.value);
  const newId = createCustomCatalogProduct({ name, hasSizes: modeSelect.value === "sizes" });
  if (!newId) return;
  newProjCheckedIds.push(newId);
  nameInput.value = "";
  renderNewProjectProductChecklist();
  renderAdminArea();
});

document.getElementById("inline-custom-prod-name").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    document.getElementById("inline-add-prod-btn").click();
  }
});

document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchAdminSubtab(btn.dataset.adminSubtab));
});

document.getElementById("create-project-btn").addEventListener("click", async () => {
  const name = document.getElementById("new-proj-name").value.trim();
  const folderInput = document.getElementById("new-proj-folder").value.trim();
  const role = document.getElementById("new-proj-role").value.trim() || `${name}-Teilnehmer`;
  const phase = document.getElementById("new-proj-phase").value;
  const schedule = document.getElementById("new-proj-schedule").value.trim() || "Termin folgt";
  const description = document.getElementById("new-proj-desc").value.trim() || "Neues LAN-Merch-Projekt.";
  if (!name) return alert("Bitte gib einen Projektnamen ein.");

  const selectedIds = Array.from(document.querySelectorAll(".new-proj-prod-cb:checked")).map((cb) => cb.value);
  const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "projekt"}-${Date.now().toString().slice(-4)}`;
  const imageFolder = normalizeDriveFolderName(folderInput || name);

  const newProj = { id, imageFolder, name, requiredRole: role, phase, schedule, description, offeredProductIds: selectedIds, productOverrides: {} };
  lanProjects.push(newProj);
  adminSelectedProjectId = id;

  ["new-proj-name", "new-proj-folder", "new-proj-role", "new-proj-schedule", "new-proj-desc"].forEach((elId) => {
    document.getElementById(elId).value = "";
  });

  renderProjectsOverview();
  renderAdminArea();

  const provisionResult = await provisionProjectInCloud(newProj);
  const infoLines = [`Projekt „${name}“ wurde angelegt (Rolle: ${role}, Ordner: Shop/${imageFolder}).`];
  if (provisionResult?.driveCreated) infoLines.push("• Google-Drive-Ordner + Hinweisdatei wurden automatisch angelegt.");
  if (provisionResult?.discordRoleCreated) infoLines.push(`• Discord-Rolle „${role}“ wurde auf dem Server angelegt.`);
  alert(infoLines.join("\n"));
});

document.getElementById("admin-products-editor").addEventListener("click", (e) => {
  if (!e.target || e.target.id !== "add-catalog-product-btn") return;
  const name = document.getElementById("new-cat-name").value.trim();
  if (!name) return alert("Bitte gib einen Produktnamen ein.");
  const newId = createCustomCatalogProduct({
    name,
    shortText: document.getElementById("new-cat-short").value.trim() || "Individueller LAN-Artikel.",
    detailsText: document.getElementById("new-cat-details").value.trim() || "Artikel für diese LAN-Kampagne.",
    materialText: document.getElementById("new-cat-material").value.trim() || "Wird von der Druckerei ergänzt",
    hasSizes: document.getElementById("new-cat-has-sizes").checked
  });
  if (!newId) return;
  if (Array.isArray(newProjCheckedIds) && !newProjCheckedIds.includes(newId)) newProjCheckedIds.push(newId);
  const proj = lanProjects.find((p) => p.id === adminSelectedProjectId);
  if (proj && !proj.offeredProductIds.includes(newId)) proj.offeredProductIds.push(newId);
  renderNewProjectProductChecklist();
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
  if (currentProject && currentProject.id === adminSelectedProjectId) renderProducts();
});

document.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
document.getElementById("archive-lightbox-backdrop").addEventListener("click", closeArchiveLightbox);

document.addEventListener("contextmenu", (e) => {
  if (e.target.closest("#archive-glass-window") || e.target.closest("#archive-lightbox-backdrop") || e.target.tagName === "IMG") e.preventDefault();
});

document.addEventListener("dragstart", (e) => {
  if (e.target.tagName === "IMG") e.preventDefault();
});

renderNewProjectProductChecklist();
syncUserUI();
updateCart();
renderHistory();
renderArchiveSlide();
startArchiveAutoplay();
restoreDiscordSessionIfPresent();
