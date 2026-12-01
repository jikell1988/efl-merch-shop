const ADMIN_ROLE_NAME = "Admin";
const DISCORD_WORKER_URL = "https://efl-discord-auth.etienne-k.workers.dev";
const DISCORD_SESSION_STORAGE_KEY = "efl_discord_session_v1";
const AUTH_TOKEN_STORAGE_KEY = "efl_auth_bearer_token_v1";

let authToken = "";
let orderHistory = [];
let isSubmittingOrder = false;

const currentUser = {
  discordName: "Gast_01",
  roles: [],
  nicknames: ["Gast_01"],
  activeNickname: "Gast_01",
  backprintNickname: "",
  backprintLocked: false,
  defaultShirtSize: "L",
  defaultHoodieSize: "L"
};

const PROJECT_PHASES = [
  "Vorbereitung",
  "Bestellphase",
  "Druckerei-Angebot",
  "Preisbestätigung",
  "Produktion",
  "Abgeschlossen"
];

let products = [
  {
    id: "tshirt",
    name: "T-Shirt",
    price: 7.90,
    short: "Community-Shirt mit Front-Nick & Backprint.",
    details: "Robustes, weiches LAN-Shirt.",
    specs: {
      modell: "z. B. Stanley/Stella Creator oder B&C #E190",
      material: "100 % gekämmte, ringgesponnene Bio-Baumwolle",
      gewicht: "180 g/m²",
      passform: "Unisex, normaler Schnitt (Regular Fit)",
      veredelung: "Front-Nickname auf der Brust + gemeinsamer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: ""
  },
  {
    id: "zipper",
    name: "Zipper",
    price: 21.30,
    short: "Zip-Hoodie für lange LAN-Nächte.",
    details: "Bequemer Zip-Hoodie zum Überziehen.",
    specs: {
      modell: "z. B. Heavy Zip-Hoodie (Druckerei-Modell folgt)",
      material: "80 % Baumwolle, 20 % Polyester (innen angeraut)",
      gewicht: "280–320 g/m²",
      passform: "Unisex, bequemer Schnitt mit Metall-Reißverschluss",
      veredelung: "Front-Nickname auf der Brust + großer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: ""
  },
  {
    id: "hoodie",
    name: "Hoodie",
    price: 15.52,
    short: "Schwerer Kapuzenpullover im LAN-Look.",
    details: "Warmer Hoodie mit doppellagiger Kapuze.",
    specs: {
      modell: "z. B. Heavyweight Hoodie (Druckerei-Modell folgt)",
      material: "80 % Baumwolle, 20 % Polyester",
      gewicht: "300–350 g/m²",
      passform: "Unisex, lockerer Schnitt",
      veredelung: "Front-Nickname auf der Brust + großer Backprint"
    },
    sizes: ["S", "M", "L", "XL", "XXL"],
    image: ""
  },
  {
    id: "tasse",
    name: "Tasse",
    price: 16.00,
    short: "Schwarze Keramiktasse mit Nickname.",
    details: "Spülmaschinenfest, 330 ml.",
    specs: {
      modell: "Keramiktasse 330 ml, schwarz matt",
      material: "Steingut / Keramik",
      gewicht: "Fassungsvermögen ca. 330 ml",
      passform: "Standard-Henkelbecher (Höhe ca. 95 mm)",
      veredelung: "LAN-Motiv + persönlicher Nickname (zählt nicht für Backprint)"
    },
    sizes: [],
    image: ""
  }
];

let lanProjects = [
  {
    id: "efl-4",
    imageFolder: "efl-4",
    name: "Escape From Lan 4",
    requiredRole: "Escape From Lan 4",
    phase: "Bestellphase",
    schedule: "LAN: Herbst 2026 · Bestellschluss folgt",
    description: "Exklusiver Event-Merch für Teilnehmer mit Discord-Rolle.",
    offeredProductIds: ["tshirt", "zipper", "hoodie", "tasse"],
    productOverrides: {}
  },
  {
    id: "streamerlan-2027",
    imageFolder: "streamerlan-2027",
    name: "Streamerlan2027",
    requiredRole: "Streamerlan2027",
    phase: "Bestellphase",
    schedule: "LAN: 2027 · Sammelbestellung offen",
    description: "Event-Merch zur Streamerlan 2027.",
    offeredProductIds: ["tshirt", "tasse"],
    productOverrides: {}
  }
];

let currentProject = null;
let adminSelectedProjectId = lanProjects[0].id;
let activeProduct = null;
let lockedConfigurator = false;
let selectedSize = "L";
let cart = [];
let newProjCheckedIds = null;
let activeAdminSubtab = "projects";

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
  return escapeAttr(
    String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
  );
}

async function callWorkerApi(path, method = "GET", bodyObj = null) {
  if (!authToken) return null;
  try {
    const opts = {
      method,
      headers: {
        "Authorization": `Bearer ${authToken}`
      }
    };
    if (bodyObj !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(bodyObj);
    }
    const res = await fetch(`${DISCORD_WORKER_URL.replace(/\/+$/, "")}${path}`, opts);
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function persistProjectsToCloud() {
  await callWorkerApi("/api/projects", "POST", { projects: lanProjects });
}

async function persistBackprintToCloud(backprintName) {
  const targetProjectId = (currentProject && currentProject.id) || (lanProjects[0] && lanProjects[0].id) || "efl-4";
  await callWorkerApi("/api/backprint", "POST", {
    projectId: targetProjectId,
    backprintName
  });
}

async function loadCloudState() {
  const state = await callWorkerApi("/api/state", "GET");
  if (!state) return;

  if (Array.isArray(state.projects) && state.projects.length > 0) {
    lanProjects = state.projects;
    if (!lanProjects.some((p) => p.id === adminSelectedProjectId)) {
      adminSelectedProjectId = lanProjects[0].id;
    }
  }

  if (state.myBackprints && typeof state.myBackprints === "object") {
    const firstBp = Object.values(state.myBackprints).find((v) => typeof v === "string" && v.trim());
    if (firstBp) {
      currentUser.backprintNickname = firstBp.trim();
      currentUser.backprintLocked = true;
    }
  }

  if (Array.isArray(state.myOrders)) {
    orderHistory = state.myOrders;
    renderHistory();
  }

  syncUserUI();
  renderAdminArea();
}

function isAdminUser() {
  return Array.isArray(currentUser.roles) && currentUser.roles.includes(ADMIN_ROLE_NAME);
}

function hasProjectAccess(project) {
  if (isAdminUser()) return true;
  return Array.isArray(currentUser.roles) && currentUser.roles.includes(project.requiredRole);
}

const PRODUCT_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

function getProjectProductFolder(project) {
  if (!project) return "./produkte/allgemein";
  const folderName = (project.imageFolder || project.id || "allgemein").replace(/^\/+|\/+$/g, "");
  return `./produkte/${folderName}`;
}

function getProductImageCandidates(project, product) {
  const candidates = [];
  if (product && product.image) {
    candidates.push(product.image);
  }
  if (project && product) {
    const folder = getProjectProductFolder(project);
    const baseFileId = (product.baseFileId || product.id.replace(/-\d{4}$/, "")).trim();
    for (const ext of PRODUCT_IMAGE_EXTENSIONS) {
      candidates.push(`${folder}/${baseFileId}.${ext}`);
      if (baseFileId !== product.id) {
        candidates.push(`${folder}/${product.id}.${ext}`);
      }
    }
  }
  return Array.from(new Set(candidates));
}

function handleProductThumbError(imgEl) {
  const listRaw = imgEl.dataset.candidates || "";
  const candidates = listRaw ? listRaw.split("|") : [];
  const nextIdx = Number(imgEl.dataset.candIdx || "0") + 1;
  if (nextIdx < candidates.length) {
    imgEl.dataset.candIdx = String(nextIdx);
    imgEl.src = candidates[nextIdx];
    return;
  }
  const thumbBox = imgEl.closest(".product-thumb");
  if (thumbBox) {
    const label = imgEl.dataset.fallbackLabel || "Bild-Platzhalter";
    const hintPath = imgEl.dataset.hintPath || "";
    thumbBox.innerHTML = `
      <div style="text-align:center; padding:12px;">
        <div>Bild-Platzhalter (${escapeHtml(label)})</div>
        ${hintPath ? `<small style="display:block; margin-top:6px; font-size:0.7rem; opacity:0.75;">${escapeHtml(hintPath)}</small>` : ""}
      </div>
    `;
  }
}

function getProjectProduct(project, baseProduct) {
  const override = (project && project.productOverrides && project.productOverrides[baseProduct.id]) || {};
  const resolvedImage = override.image !== undefined ? override.image : baseProduct.image;
  return {
    ...baseProduct,
    image: resolvedImage,
    price: override.price !== undefined ? Number(override.price) : baseProduct.price,
    short: override.short !== undefined ? override.short : baseProduct.short,
    details: override.details !== undefined ? override.details : baseProduct.details,
    specs: {
      ...baseProduct.specs,
      modell: override.modell !== undefined ? override.modell : baseProduct.specs.modell,
      material: override.material !== undefined ? override.material : baseProduct.specs.material,
      gewicht: override.gewicht !== undefined ? override.gewicht : baseProduct.specs.gewicht,
      passform: override.passform !== undefined ? override.passform : baseProduct.specs.passform,
      veredelung: override.veredelung !== undefined ? override.veredelung : baseProduct.specs.veredelung
    }
  };
}

function getOfferedProductsForProject(project) {
  if (!project) return [];
  return products
    .filter((p) => project.offeredProductIds.includes(p.id))
    .map((p) => getProjectProduct(project, p));
}

function closeUserDropdown() {
  if (!userDropdownEl || !userPillBtn) return;
  userDropdownEl.classList.add("hide");
  userPillBtn.setAttribute("aria-expanded", "false");
}

function switchTab(target) {
  if (target === "admin" && !isAdminUser()) {
    alert("Für den Admin-Bereich wird die Admin-Rolle benötigt.");
    return;
  }

  ["projects", "shop", "cart", "history", "admin"].forEach((tab) => {
    const el = document.getElementById("tab-" + tab);
    if (el) el.classList.toggle("hide", tab !== target);
  });

  const navBtn = document.querySelector(".center-nav-btn");
  if (navBtn) {
    if (target === "shop" && currentProject) {
      navBtn.textContent = currentProject.name;
    } else if (target === "admin") {
      navBtn.textContent = "Admin-Bereich";
    } else if (target === "cart") {
      navBtn.textContent = "Warenkorb";
    } else if (target === "history") {
      navBtn.textContent = "Bestellhistorie";
    } else {
      navBtn.textContent = "LAN-Projekte";
    }
    navBtn.classList.toggle("active", target === "projects" || target === "shop");
  }

  const headerAdminBtn = document.getElementById("header-admin-badge");
  if (headerAdminBtn) {
    headerAdminBtn.classList.toggle("active", target === "admin");
  }

  const cartBtn = document.querySelector(".cart-nav-btn");
  if (cartBtn) {
    cartBtn.classList.toggle("active", target === "cart");
  }

  const archiveWin = document.getElementById("archive-glass-window");
  if (archiveWin) {
    archiveWin.classList.toggle("hide", target !== "projects");
  }

  if (target === "admin") {
    renderAdminArea();
  } else if (target === "history") {
    renderHistory();
  } else if (target === "cart") {
    updateCart();
  }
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
  const openAdminBtn = document.getElementById("open-admin-btn");
  if (openAdminBtn) openAdminBtn.classList.toggle("hide", !adminAllowed);

  const headerAdminBtn = document.getElementById("header-admin-badge");
  if (headerAdminBtn) headerAdminBtn.classList.toggle("hide", !adminAllowed);

  if (activeNickSelect) {
    activeNickSelect.innerHTML = currentUser.nicknames.map((nick) => `
      <option value="${escapeAttr(nick)}" ${nick === currentUser.activeNickname ? "selected" : ""}>${escapeHtml(nick)}</option>
    `).join("");
  }

  const editRow = document.getElementById("backprint-edit-row");
  const lockedInfo = document.getElementById("backprint-locked-info");
  const adminBpBox = document.getElementById("admin-backprint-override-box");
  const adminBpInput = document.getElementById("admin-backprint-input");
  const panelBpInput = document.getElementById("admin-panel-bp-input");
  const panelBpStatus = document.getElementById("admin-panel-bp-status");

  if (editRow && lockedInfo) {
    if (currentUser.backprintLocked) {
      editRow.classList.add("hide");
      lockedInfo.classList.remove("hide");
      lockedInfo.textContent = `Festgelegt: ${currentUser.backprintNickname} (nur durch Admin änderbar)`;
    } else {
      editRow.classList.remove("hide");
      lockedInfo.classList.add("hide");
    }
  }

  if (adminBpBox) {
    adminBpBox.classList.toggle("hide", !adminAllowed);
  }
  if (adminBpInput && document.activeElement !== adminBpInput) {
    adminBpInput.value = currentUser.backprintNickname || "";
  }
  if (panelBpInput && document.activeElement !== panelBpInput) {
    panelBpInput.value = currentUser.backprintNickname || "";
  }
  if (panelBpStatus) {
    const bpText = currentUser.backprintNickname ? currentUser.backprintNickname : "nicht festgelegt";
    const lockText = currentUser.backprintLocked ? "gesperrt" : "offen";
    panelBpStatus.textContent = `Aktueller Backprint: ${bpText} (${lockText})`;
  }

  const nickInput = document.getElementById("nick-input");
  if (nickInput) nickInput.value = currentUser.activeNickname;

  renderProjectsOverview();
}

function getProjectProgressInfo(phase) {
  const totalSteps = PROJECT_PHASES.length;
  const idx = Math.max(0, PROJECT_PHASES.indexOf(phase));
  const percent = Math.round(((idx + 1) / totalSteps) * 100);

  const palette = [
    { bar: "linear-gradient(90deg, #6b7280, #9ca3af)", color: "#b8c0ce", glow: "rgba(156, 163, 175, 0.24)" },
    { bar: "linear-gradient(90deg, #ff4d4d, #ff7b7b)", color: "#93c5fd", glow: "rgba(59, 130, 246, 0.36)" },
    { bar: "linear-gradient(90deg, #c7c9d1, #e5e7eb)", color: "#e5e7eb", glow: "rgba(229, 231, 235, 0.28)" },
    { bar: "linear-gradient(90deg, #e05252, #ff7b7b)", color: "#93c5fd", glow: "rgba(59, 130, 246, 0.34)" },
    { bar: "linear-gradient(90deg, #9ca3af, #f3f4f6)", color: "#f3f4f6", glow: "rgba(243, 244, 246, 0.30)" },
    { bar: "linear-gradient(90deg, #d1d5db, #ffffff)", color: "#ffffff", glow: "rgba(255, 255, 255, 0.32)" }
  ];
  const theme = palette[idx] || palette[0];

  return {
    stepIndex: idx,
    totalSteps,
    percent,
    ...theme
  };
}

function getGlitchTimingForIndex(index) {
  const skewDelays = [-1.2, -5.4, -8.1, -2.7, -6.9, -4.1];
  const slice1Delays = [-0.8, -4.3, -6.7, -2.1, -5.8, -3.4];
  const slice2Delays = [-3.6, -1.7, -7.4, -5.2, -1.1, -8.5];

  const skewDurations = [8.8, 10.6, 9.5, 11.4, 8.2, 10.1];
  const slice1Durations = [7.6, 9.2, 8.4, 10.3, 7.1, 8.9];
  const slice2Durations = [9.4, 11.2, 8.7, 10.8, 9.9, 11.8];

  const i = Math.max(0, Number(index) || 0);
  return {
    skewDelay: `${skewDelays[i % skewDelays.length]}s`,
    s1Delay: `${slice1Delays[i % slice1Delays.length]}s`,
    s2Delay: `${slice2Delays[i % slice2Delays.length]}s`,
    skewDur: `${skewDurations[i % skewDurations.length]}s`,
    s1Dur: `${slice1Durations[i % slice1Durations.length]}s`,
    s2Dur: `${slice2Durations[i % slice2Durations.length]}s`
  };
}

function renderProjectsOverview() {
  if (!projectsGridEl) return;
  projectsGridEl.innerHTML = lanProjects.map((proj, projIndex) => {
    const allowed = hasProjectAccess(proj);
    const countProducts = proj.offeredProductIds.length;
    const prog = getProjectProgressInfo(proj.phase);
    const stepLabels = PROJECT_PHASES.map((ph, i) => {
      const cls = i < prog.stepIndex ? "done" : (i === prog.stepIndex ? "current" : "");
      return `<span class="${cls}" title="${escapeAttr(ph)}">${escapeHtml(ph)}</span>`;
    }).join("");

    return `
      <article class="project-card ${allowed ? "unlocked" : "locked"}">
        <div>
          <div class="project-meta">
            <span class="role-badge ${allowed ? "granted" : "denied"}">
              ${allowed
                ? (() => {
                    const t = getGlitchTimingForIndex(projIndex);
                    return `<span class="glitch-text-layer"
                                  data-glitch-text="Zugriff freigeschaltet"
                                  style="--glitch-delay-skew:${t.skewDelay};--glitch-delay-s1:${t.s1Delay};--glitch-delay-s2:${t.s2Delay};--glitch-dur-skew:${t.skewDur};--glitch-dur-s1:${t.s1Dur};--glitch-dur-s2:${t.s2Dur};">Zugriff freigeschaltet</span>`;
                  })()
                : `Keine Rolle: ${escapeHtml(proj.requiredRole)}`}
            </span>
            <span style="color: ${prog.color}; font-weight: 700;">Phase: ${escapeHtml(proj.phase)}</span>
          </div>
          <h3>${escapeHtml(proj.name)}</h3>
          <p>${escapeHtml(proj.description)}</p>
          <div class="project-dates">
            ${escapeHtml(proj.schedule)} · ${countProducts} Produkt${countProducts === 1 ? "" : "e"} aktiv · Rolle: <strong>${escapeHtml(proj.requiredRole)}</strong>
          </div>

          <div class="project-progress-wrap" aria-label="Projektfortschritt: ${prog.percent} %">
            <div class="project-progress-header">
              <span class="project-progress-label">
                Fortschritt · Schritt ${prog.stepIndex + 1} von ${prog.totalSteps} (${escapeHtml(proj.phase)})
              </span>
              <span class="project-progress-percent" style="color: ${prog.color};">${prog.percent} %</span>
            </div>
            <div class="project-progress-track">
              <div class="project-progress-fill"
                   style="width: ${prog.percent}%; background: ${prog.bar}; box-shadow: 0 0 12px ${prog.glow};"></div>
            </div>
            <div class="project-progress-steps">${stepLabels}</div>
          </div>
        </div>
        <button type="button"
                class="btn-project-open"
                ${allowed ? `onclick="openProjectShop('${escapeJsAttr(proj.id)}')"` : "disabled"}>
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
}

function showLoginError(msg) {
  const errEl = document.getElementById("cp-auth-error-msg");
  if (!errEl) return;
  if (msg) {
    errEl.textContent = msg;
    errEl.classList.remove("hide");
  } else {
    errEl.textContent = "";
    errEl.classList.add("hide");
  }
}

function openDiscordLoginModal(prefillName = "", errorMsg = "") {
  const backdrop = document.getElementById("cp-login-backdrop");
  const progressBox = document.getElementById("cp-auth-progress");
  const loginBtn = document.getElementById("cp-discord-login-btn");

  if (prefillName) currentUser.discordName = prefillName;
  if (progressBox) progressBox.classList.add("hide");
  if (loginBtn) loginBtn.disabled = false;
  showLoginError(errorMsg);
  if (backdrop) backdrop.classList.remove("hide");
}

function decodeJwtPayload(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length < 2) return null;
    const b64 = parts[0].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(decodeURIComponent(escape(atob(padded))));
  } catch (_) {
    return null;
  }
}

function buildTokenFromUserData(data) {
  try {
    return btoa(unescape(encodeURIComponent(JSON.stringify({
      id: data.discordId || data.id || data.discordName || "Discord_User",
      username: data.discordName || data.username || "Discord_User",
      roles: Array.isArray(data.roles) ? data.roles : []
    }))));
  } catch (_) {
    return "";
  }
}

function applyAuthenticatedUser(payload, bearerToken = "") {
  const cleanName = String(payload.discordName || payload.username || "Discord_User").trim() || "Discord_User";
  const realRoles = Array.isArray(payload.roles) ? payload.roles : [];

  const resolvedToken = bearerToken || buildTokenFromUserData(payload);
  if (resolvedToken) {
    authToken = resolvedToken;
    try { sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, resolvedToken); } catch (_) {}
  }

  currentUser.discordName = cleanName;
  if (!currentUser.nicknames.includes(cleanName)) {
    currentUser.nicknames.unshift(cleanName);
  }
  currentUser.activeNickname = cleanName;
  currentUser.roles = realRoles;

  syncUserUI();
  renderAdminArea();

  const backdrop = document.getElementById("cp-login-backdrop");
  const progressBox = document.getElementById("cp-auth-progress");
  const bar = document.getElementById("cp-auth-progress-bar");
  const loginBtn = document.getElementById("cp-discord-login-btn");

  if (backdrop) backdrop.classList.add("hide");
  if (progressBox) progressBox.classList.add("hide");
  if (bar) bar.style.width = "0%";
  if (loginBtn) loginBtn.disabled = false;

  if (authToken) {
    loadCloudState();
  }
}

function startRealDiscordLogin() {
  const loginBtn = document.getElementById("cp-discord-login-btn");
  const progressBox = document.getElementById("cp-auth-progress");
  const statusText = document.getElementById("cp-auth-status-text");
  const bar = document.getElementById("cp-auth-progress-bar");

  showLoginError("");
  if (loginBtn) loginBtn.disabled = true;
  if (progressBox) progressBox.classList.remove("hide");
  if (bar) bar.style.width = "55%";
  if (statusText) statusText.textContent = "Leite zu Discord weiter...";

  const cleanPageUrl = window.location.origin && window.location.protocol !== "file:"
    ? (window.location.origin + window.location.pathname)
    : window.location.href.split("#")[0];

  const workerBase = DISCORD_WORKER_URL.replace(/\/+$/, "");
  window.location.href = `${workerBase}/login?return_to=${encodeURIComponent(cleanPageUrl)}`;
}

function consumeDiscordCallbackFromUrl() {
  const hash = window.location.hash || "";

  if (hash.startsWith("#token=")) {
    const rawToken = decodeURIComponent(hash.slice("#token=".length));
    history.replaceState(null, "", window.location.pathname + window.location.search);
    const decoded = decodeJwtPayload(rawToken);
    if (decoded && (decoded.username || decoded.id)) {
      const sessionObj = {
        authenticated: true,
        discordName: decoded.username || "Discord_User",
        roles: Array.isArray(decoded.roles) ? decoded.roles : []
      };
      try {
        sessionStorage.setItem(DISCORD_SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
      } catch (_) {}
      applyAuthenticatedUser(sessionObj, rawToken);
      return true;
    }
  }

  if (!hash.startsWith("#discord_auth=")) return false;

  const encoded = hash.slice("#discord_auth=".length);
  try {
    const jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(encoded))));
    const data = JSON.parse(jsonStr);

    history.replaceState(null, "", window.location.pathname + window.location.search);

    if (data && data.authenticated) {
      try {
        sessionStorage.setItem(DISCORD_SESSION_STORAGE_KEY, JSON.stringify(data));
      } catch (_) {}

      if (data.onServer === false) {
        openDiscordLoginModal(
          data.discordName || "",
          "Dein Discord-Account wurde nicht auf dem Server gefunden. Bitte zuerst dem Discord-Server beitreten."
        );
        return true;
      }

      applyAuthenticatedUser(data, data.token || buildTokenFromUserData(data));
      return true;
    }
  } catch (err) {
    console.error("Discord-Callback konnte nicht gelesen werden:", err);
  }

  history.replaceState(null, "", window.location.pathname + window.location.search);
  return false;
}

function restoreDiscordSessionIfPresent() {
  if (consumeDiscordCallbackFromUrl()) return;

  try {
    const savedToken = sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
    const savedRaw = sessionStorage.getItem(DISCORD_SESSION_STORAGE_KEY);
    if (savedRaw) {
      const saved = JSON.parse(savedRaw);
      if (saved && saved.authenticated && saved.onServer !== false) {
        applyAuthenticatedUser(saved, savedToken || buildTokenFromUserData(saved));
        return;
      }
    }
  } catch (_) {}

  openDiscordLoginModal(currentUser.discordName || "");
}

userPillBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const isOpen = !userDropdownEl.classList.contains("hide");
  userDropdownEl.classList.toggle("hide", isOpen);
  userPillBtn.setAttribute("aria-expanded", String(!isOpen));
});

userDropdownEl.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", closeUserDropdown);

activeNickSelect.addEventListener("change", (e) => {
  currentUser.activeNickname = e.target.value;
  syncUserUI();
});

document.getElementById("save-nick-btn").addEventListener("click", () => {
  const input = document.getElementById("new-nick-input");
  const val = input.value.trim();
  if (!val) return;
  if (!currentUser.nicknames.includes(val)) {
    currentUser.nicknames.push(val);
  }
  currentUser.activeNickname = val;
  input.value = "";
  syncUserUI();
});

function openBackprintLockedPopup(name) {
  const popup = document.getElementById("bp-lock-popup");
  const displayEl = document.getElementById("bp-popup-name-display");
  if (displayEl) displayEl.textContent = name || currentUser.backprintNickname || "-";
  if (popup) popup.classList.remove("hide");
}

function closeBackprintLockedPopup() {
  const popup = document.getElementById("bp-lock-popup");
  if (popup) popup.classList.add("hide");
}

function applyAdminBackprintChange(newName, keepLocked = true) {
  const cleaned = String(newName || "").trim();
  if (!cleaned) {
    alert("Bitte gib einen gültigen Backprint-Namen ein.");
    return;
  }
  currentUser.backprintNickname = cleaned;
  currentUser.backprintLocked = Boolean(keepLocked);
  syncUserUI();
  renderAdminArea();
  persistBackprintToCloud(cleaned);
}

document.getElementById("bp-popup-ok-btn").addEventListener("click", closeBackprintLockedPopup);
document.getElementById("bp-lock-popup").addEventListener("click", (e) => {
  if (e.target && e.target.id === "bp-lock-popup") closeBackprintLockedPopup();
});

document.getElementById("lock-backprint-btn").addEventListener("click", () => {
  const val = document.getElementById("backprint-input").value.trim();
  if (!val) {
    alert("Bitte gib zuerst deinen Backprint-Nickname ein.");
    return;
  }
  currentUser.backprintNickname = val;
  currentUser.backprintLocked = true;
  syncUserUI();
  openBackprintLockedPopup(val);
  persistBackprintToCloud(val);
});

document.getElementById("admin-save-backprint-btn").addEventListener("click", () => {
  if (!isAdminUser()) return;
  applyAdminBackprintChange(document.getElementById("admin-backprint-input").value, true);
});

document.getElementById("admin-unlock-backprint-btn").addEventListener("click", () => {
  if (!isAdminUser()) return;
  currentUser.backprintLocked = false;
  syncUserUI();
  renderAdminArea();
});

document.getElementById("admin-panel-bp-save-btn").addEventListener("click", () => {
  if (!isAdminUser()) return;
  applyAdminBackprintChange(document.getElementById("admin-panel-bp-input").value, true);
});

document.getElementById("admin-panel-bp-unlock-btn").addEventListener("click", () => {
  if (!isAdminUser()) return;
  currentUser.backprintLocked = false;
  syncUserUI();
  renderAdminArea();
});

document.getElementById("default-shirt-size").addEventListener("change", (e) => {
  currentUser.defaultShirtSize = e.target.value;
});

document.getElementById("default-hoodie-size").addEventListener("change", (e) => {
  currentUser.defaultHoodieSize = e.target.value;
});

document.getElementById("open-admin-btn").addEventListener("click", () => {
  switchTab("admin");
  closeUserDropdown();
});

document.getElementById("open-history-btn").addEventListener("click", () => {
  switchTab("history");
  closeUserDropdown();
});

document.getElementById("cp-discord-login-btn").addEventListener("click", (e) => {
  e.preventDefault();
  startRealDiscordLogin();
});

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

document.getElementById("back-to-projects-btn").addEventListener("click", () => {
  switchTab("projects");
});

function renderProducts() {
  const offered = getOfferedProductsForProject(currentProject);
  if (!offered.length) {
    gridEl.innerHTML = `<p style="color: var(--muted);">Für dieses Projekt sind aktuell keine Produkte freigeschaltet.</p>`;
    return;
  }

  gridEl.innerHTML = offered.map((p) => {
    const candidates = getProductImageCandidates(currentProject, p);
    const firstSrc = candidates[0] || "";
    const hintPath = `${getProjectProductFolder(currentProject)}/${(p.baseFileId || p.id.replace(/-\d{4}$/, ""))}.png`;
    return `
      <button type="button" class="product-card ${activeProduct && activeProduct.id === p.id ? "selected" : ""}"
              onmouseenter="previewProduct('${escapeJsAttr(p.id)}')"
              onclick="openConfigurator('${escapeJsAttr(p.id)}')">
        <div class="product-thumb">
          ${firstSrc
            ? `<img src="${escapeAttr(firstSrc)}"
                    alt="${escapeAttr(p.name)}"
                    data-candidates="${escapeAttr(candidates.join("|"))}"
                    data-cand-idx="0"
                    data-fallback-label="${escapeAttr(p.name)}"
                    data-hint-path="${escapeAttr(hintPath)}"
                    onerror="handleProductThumbError(this)">`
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
  const offered = getOfferedProductsForProject(currentProject);
  const p = offered.find((item) => item.id === id);
  if (!p) return;
  const s = p.specs;

  panelEl.innerHTML = `
    <div style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700; margin-bottom:6px;">
      Produktdetails
    </div>
    <h2>${escapeHtml(p.name)}</h2>
    <p>${escapeHtml(p.details)}</p>

    <div style="margin-top:16px; border-top:1px solid rgba(255,255,255,0.1); padding-top:14px; display:grid; gap:10px; font-size:0.88rem;">
      <div>
        <span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Modell</span>
        <strong>${escapeHtml(s.modell)}</strong>
      </div>
      <div>
        <span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Material / Stoff</span>
        <strong>${escapeHtml(s.material)}</strong>
      </div>
      <div>
        <span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Stoffgewicht / Maße</span>
        <strong>${escapeHtml(s.gewicht)}</strong>
      </div>
      <div>
        <span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Passform</span>
        <strong>${escapeHtml(s.passform)}</strong>
      </div>
      <div>
        <span style="color:var(--muted); display:block; font-size:0.75rem; text-transform:uppercase;">Druck / Veredelung</span>
        <strong>${escapeHtml(s.veredelung)}</strong>
      </div>
    </div>

    <p style="font-size:0.83rem; color: var(--accent); margin-top:16px;">
      Anklicken für Größe &amp; Nickname.
    </p>
  `;
}

gridEl.addEventListener("mouseleave", () => {
  if (!lockedConfigurator) renderDefaultPanel();
});

function renderDefaultPanel() {
  panelEl.innerHTML = `
    <div style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700; margin-bottom:6px;">
      Partner &amp; Ablauf
    </div>
    <h2>Unsere Druckerei</h2>
    <p>
      Alle Artikel für <strong>${escapeHtml(currentProject ? currentProject.name : "dieses Projekt")}</strong> werden gesammelt über unsere Partner-Druckerei produziert.
    </p>
    <p>
      <strong>Ablauf:</strong> Produkte &amp; Nicknames sammeln → Druckerei-Angebot einholen → Gesamtpreis bestätigen.
    </p>
    <p style="font-size:0.85rem; color:var(--muted); margin-top:14px;">
      Produkt links anklicken zum Konfigurieren.
    </p>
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

  const offered = getOfferedProductsForProject(currentProject);
  activeProduct = offered.find((item) => item.id === id);
  if (!activeProduct) return;
  lockedConfigurator = true;

  if (!activeProduct.sizes.length) {
    selectedSize = "";
  } else if (activeProduct.id === "tshirt") {
    selectedSize = currentUser.defaultShirtSize;
  } else {
    selectedSize = currentUser.defaultHoodieSize;
  }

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
      <span style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent); font-weight:700;">
        Konfigurator · ${escapeHtml(currentProject.name)}
      </span>
      <button type="button" onclick="closeConfigurator()"
              style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.16); color:var(--muted); padding:5px 10px; border-radius:8px; font-size:0.8rem; cursor:pointer;">
        Schließen ✕
      </button>
    </div>

    <h2>${escapeHtml(p.name)} konfigurieren</h2>
    <p>${escapeHtml(p.details)}</p>

    ${p.sizes.length ? `
      <div class="field">
        <label>Größe</label>
        <div class="sizes">
          ${p.sizes.map((s) => `
            <button type="button" class="${s === selectedSize ? "active" : ""}" onclick="setSize('${escapeJsAttr(s)}')">${escapeHtml(s)}</button>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="field">
      <label>Nickname auf Artikel</label>
      <input type="text" id="nick-input" value="${escapeAttr(currentUser.activeNickname)}" placeholder="Dein Nickname..." />
    </div>

    <div class="field">
      <label>Menge</label>
      <input type="number" id="qty-input" value="1" min="1" max="20" />
    </div>

    <button type="button" class="btn-primary" onclick="addToCart()">In den Warenkorb legen</button>
    <button type="button" class="btn-ghost" onclick="closeConfigurator()">Abbrechen</button>
  `;
}

function addToCart() {
  if (!currentProject || !hasProjectAccess(currentProject)) {
    alert("Du hast keine Berechtigung für dieses LAN-Projekt.");
    return;
  }

  const nick = document.getElementById("nick-input").value.trim();
  const qty = Math.max(1, Number(document.getElementById("qty-input").value) || 1);

  if (!nick) {
    alert("Bitte gib einen Nickname ein.");
    return;
  }

  cart.push({
    projectId: currentProject.id,
    projectName: currentProject.name,
    product: activeProduct.name,
    price: Number(activeProduct.price || 0),
    size: selectedSize,
    nick,
    qty
  });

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

  if (cart.length === 0) {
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
    `
      <div style="margin-top: 18px; padding: 16px; border-radius: 12px; background: rgba(19, 25, 38, 0.55); border: 1px solid rgba(240, 244, 250, 0.14);">
        <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:8px;">
          <span>Artikel gesamt: <strong>${totalItems}</strong></span>
          <span>Backprint-Nick: <strong>${escapeHtml(bpDisplay)}</strong></span>
          <span>Richtwert Rohware: <strong>${totalEstimate.toFixed(2).replace(".", ",")} €</strong></span>
        </div>
        <button type="button" class="btn-primary" id="submit-order-btn" onclick="submitCartOrder()" ${isSubmittingOrder ? "disabled" : ""}>
          ${isSubmittingOrder ? "Sende Bestellung..." : "Verbindlich bestellen & in Tabelle eintragen"}
        </button>
      </div>
    `;
}

async function submitCartOrder() {
  if (!cart.length || isSubmittingOrder) return;
  isSubmittingOrder = true;
  updateCart();

  const bpName = (currentUser.backprintNickname || currentUser.activeNickname || "-").trim();

  const groupedByProject = new Map();
  for (const item of cart) {
    const key = item.projectId || "efl-4";
    if (!groupedByProject.has(key)) {
      groupedByProject.set(key, {
        projectId: key,
        projectName: item.projectName || key,
        items: []
      });
    }
    groupedByProject.get(key).items.push({
      name: item.product,
      size: item.size || "-",
      qty: item.qty,
      nick: item.nick,
      price: Number(item.price || 0)
    });
  }

  const createdOrders = [];
  for (const group of groupedByProject.values()) {
    const payload = {
      projectId: group.projectId,
      projectName: group.projectName,
      backprintName: bpName,
      items: group.items
    };

    const apiResult = await callWorkerApi("/api/orders", "POST", payload);
    if (apiResult && apiResult.order) {
      createdOrders.push(apiResult.order);
    } else {
      createdOrders.push({
        orderId: `ORD-${Date.now().toString(36).toUpperCase()}`,
        createdAt: new Date().toISOString(),
        username: currentUser.activeNickname,
        projectId: group.projectId,
        projectName: group.projectName,
        backprintName: bpName,
        items: group.items
      });
    }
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
    const dateStr = ord.createdAt
      ? new Date(ord.createdAt).toLocaleString("de-DE")
      : "";
    const itemsText = (ord.items || [])
      .map((it) => `${it.qty}× ${escapeHtml(it.name || it.product || "")}${it.size && it.size !== "-" ? ` (${escapeHtml(it.size)})` : ""}${it.nick ? ` · Nick: ${escapeHtml(it.nick)}` : ""}`)
      .join(", ");

    return `
      <div class="history-card">
        <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
          <strong>${escapeHtml(ord.projectName || ord.projectId || "LAN-Projekt")}</strong>
          <span style="font-family: ui-monospace, monospace; font-size:0.78rem; color:#93c5fd;">
            ${escapeHtml(ord.orderId || "")}${dateStr ? ` · ${escapeHtml(dateStr)}` : ""}
          </span>
        </div>
        <div style="font-size:0.9rem; margin-bottom:4px;">${itemsText}</div>
        <small style="color: var(--muted);">Backprint-Nick: ${escapeHtml(ord.backprintName || "-")}</small>
      </div>
    `;
  }).join("");
}

function createCustomCatalogProduct({ name, shortText, detailsText, materialText, hasSizes }) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return null;

  const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "produkt";
  const newId = baseSlug + "-" + Date.now().toString().slice(-4);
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
    image: ""
  });

  return newId;
}

function renderNewProjectProductChecklist() {
  const container = document.getElementById("new-proj-products");
  const existingCbs = Array.from(container.querySelectorAll(".new-proj-prod-cb"));
  if (existingCbs.length) {
    newProjCheckedIds = existingCbs.filter((cb) => cb.checked).map((cb) => cb.value);
  } else if (!newProjCheckedIds) {
    newProjCheckedIds = products.map((p) => p.id);
  }

  container.innerHTML = products.map((p) => {
    const isChecked = newProjCheckedIds.includes(p.id);
    return `
      <div class="check-row">
        <label>
          <input type="checkbox" class="new-proj-prod-cb" value="${escapeAttr(p.id)}" ${isChecked ? "checked" : ""} />
          <span>${escapeHtml(p.name)}</span>
        </label>
        <span style="color: var(--muted); font-size: 0.78rem;">${p.sizes.length ? "Größen + Nick" : "Nick only"}</span>
      </div>
    `;
  }).join("");
}

document.getElementById("inline-add-prod-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("inline-custom-prod-name");
  const modeSelect = document.getElementById("inline-custom-prod-mode");
  const name = nameInput.value.trim();
  if (!name) {
    alert("Bitte gib zuerst einen Produktnamen für das neue Produkt ein.");
    nameInput.focus();
    return;
  }

  const existingCbs = Array.from(document.querySelectorAll(".new-proj-prod-cb"));
  newProjCheckedIds = existingCbs.filter((cb) => cb.checked).map((cb) => cb.value);

  const newId = createCustomCatalogProduct({
    name,
    hasSizes: modeSelect.value === "sizes"
  });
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

function switchAdminSubtab(subtab) {
  activeAdminSubtab = subtab;
  document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.adminSubtab === subtab);
  });
  ["projects", "create", "products"].forEach((key) => {
    const el = document.getElementById("admin-subtab-" + key);
    if (el) el.classList.toggle("hide", key !== subtab);
  });
  if (subtab === "products") {
    renderAdminProductsEditor();
  }
}

document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchAdminSubtab(btn.dataset.adminSubtab));
});

document.getElementById("header-admin-badge").addEventListener("click", () => {
  switchTab("admin");
});

function renderAdminArea() {
  if (!isAdminUser()) return;
  if (!lanProjects.some((p) => p.id === adminSelectedProjectId) && lanProjects.length) {
    adminSelectedProjectId = lanProjects[0].id;
  }

  const listEl = document.getElementById("admin-projects-list");
  listEl.innerHTML = lanProjects.length ? lanProjects.map((proj) => {
    return `
      <div class="admin-project-item">
        <div class="admin-project-top">
          <div>
            <strong>${escapeHtml(proj.name)}</strong><br />
            <small style="color: var(--muted);">Rolle: ${escapeHtml(proj.requiredRole)} · ${proj.offeredProductIds.length} Produkte aktiv</small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-mini" onclick="openProjectInAdminProducts('${escapeJsAttr(proj.id)}')">
              Produkte &amp; Texte →
            </button>
            <button type="button" class="btn-danger-mini" onclick="deleteProject('${escapeJsAttr(proj.id)}')">
              Löschen
            </button>
          </div>
        </div>

        <div class="field" style="margin-top: 8px;">
          <label>Projektphase</label>
          <select onchange="updateProjectPhase('${escapeJsAttr(proj.id)}', this.value)">
            ${PROJECT_PHASES.map((ph) => `
              <option value="${escapeAttr(ph)}" ${ph === proj.phase ? "selected" : ""}>${escapeHtml(ph)}</option>
            `).join("")}
          </select>
        </div>
      </div>
    `;
  }).join("") : `<p style="color: var(--muted);">Noch keine LAN-Projekte vorhanden. Lege über „Neues Projekt“ eines an.</p>`;

  if (activeAdminSubtab === "products") {
    renderAdminProductsEditor();
  }
}

function selectAdminProject(projectId) {
  adminSelectedProjectId = projectId;
  renderAdminProductsEditor();
}

function deleteProject(projectId) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  if (!confirm(`Projekt „${proj.name}“ wirklich löschen?`)) return;

  lanProjects = lanProjects.filter((p) => p.id !== projectId);
  if (currentProject && currentProject.id === projectId) {
    currentProject = null;
    activeProduct = null;
    lockedConfigurator = false;
  }
  if (adminSelectedProjectId === projectId) {
    adminSelectedProjectId = lanProjects.length ? lanProjects[0].id : null;
  }

  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function openProjectInAdminProducts(projectId) {
  adminSelectedProjectId = projectId;
  switchAdminSubtab("products");
  renderAdminArea();
}

function updateProjectPhase(projectId, newPhase) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;
  proj.phase = newPhase;

  if (currentProject && currentProject.id === projectId) {
    document.getElementById("project-phase-tag").textContent = `Phase: ${proj.phase}`;
  }
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function renderAdminProductsEditor() {
  const editorEl = document.getElementById("admin-products-editor");
  const proj = lanProjects.find((p) => p.id === adminSelectedProjectId);
  if (!proj) {
    editorEl.innerHTML = `<p style="color: var(--muted);">Kein Projekt ausgewählt.</p>`;
    return;
  }

  editorEl.innerHTML = `
    <div class="admin-project-picker">
      ${lanProjects.map((p) => `
        <button type="button" class="admin-proj-chip ${p.id === proj.id ? "active" : ""}" onclick="selectAdminProject('${escapeJsAttr(p.id)}')">
          ${escapeHtml(p.name)} (${escapeHtml(p.phase)})
        </button>
      `).join("")}
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
      <h2>Produkte für: ${escapeHtml(proj.name)}</h2>
      <span class="phase-tag">Phase: ${escapeHtml(proj.phase)}</span>
    </div>
    <p class="admin-sub">
      Produktbilder für dieses Projekt liegen im Ordner <code>${escapeHtml(getProjectProductFolder(proj))}/</code> (z. B. <code>tshirt.png</code>, <code>hoodie.png</code>, <code>zipper.png</code>, <code>tasse.png</code>).
    </p>

    <div style="margin-bottom: 18px;">
      ${products.map((baseP) => {
        const checked = proj.offeredProductIds.includes(baseP.id);
        const eff = getProjectProduct(proj, baseP);
        return `
          <div class="admin-prod-row">
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; margin:0;">
              <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleProjectProduct('${escapeJsAttr(proj.id)}', '${escapeJsAttr(baseP.id)}', this.checked)" />
              <strong>${escapeHtml(baseP.name)}</strong>
              <span style="color: var(--muted); font-size: 0.78rem;">(${baseP.sizes.length ? "Größen + Nick" : "Nick only"})</span>
            </label>
            <span style="font-size:0.78rem; color:${checked ? "var(--accent)" : "var(--muted)"};">
              ${checked ? "Aktiv" : "Aus"}
            </span>
          </div>

          <details class="admin-prod-edit-card">
            <summary style="cursor:pointer; font-size:0.86rem; font-weight:600; color:var(--text);">
              Texte &amp; Druckerei-Angaben für ${escapeHtml(baseP.name)} bearbeiten
            </summary>

            <div class="field" style="margin-top: 10px;">
              <label>Bildpfad (optional, Standard: ${escapeHtml(getProjectProductFolder(proj))}/${escapeHtml(baseP.baseFileId || baseP.id)}.png)</label>
              <input type="text" id="ov-image-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.image || "")}" placeholder="${escapeAttr(getProjectProductFolder(proj))}/${escapeAttr(baseP.baseFileId || baseP.id)}.png" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Karten-Kurztext</label>
              <input type="text" id="ov-short-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.short)}" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Ausführliche Beschreibung</label>
              <textarea id="ov-details-${escapeAttr(baseP.id)}">${escapeHtml(eff.details)}</textarea>
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Druckerei · Modell</label>
              <input type="text" id="ov-modell-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.modell)}" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Druckerei · Material / Stoff</label>
              <input type="text" id="ov-material-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.material)}" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Druckerei · Stoffgewicht / Maße</label>
              <input type="text" id="ov-gewicht-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.gewicht)}" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Druckerei · Passform</label>
              <input type="text" id="ov-passform-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.passform)}" />
            </div>

            <div class="field" style="margin-top: 8px;">
              <label>Druckerei · Druck / Veredelung</label>
              <input type="text" id="ov-veredelung-${escapeAttr(baseP.id)}" value="${escapeAttr(eff.specs.veredelung)}" />
            </div>

            <button type="button" class="btn-mini" style="margin-top: 10px;" onclick="saveProjectProductText('${escapeJsAttr(proj.id)}', '${escapeJsAttr(baseP.id)}')">
              Texte &amp; Druckerei speichern
            </button>
          </details>
        `;
      }).join("")}
    </div>

    <details class="admin-prod-edit-card">
      <summary style="cursor:pointer; font-size:0.95rem; font-weight:700; color:var(--accent);">
        + Eigenen Produkttyp anlegen
      </summary>

      <div class="field" style="margin-top: 12px;">
        <label for="new-cat-name">Produktname</label>
        <input type="text" id="new-cat-name" placeholder="z. B. Cap oder Turnbeutel" />
      </div>

      <div class="field">
        <label for="new-cat-short">Karten-Kurztext</label>
        <input type="text" id="new-cat-short" placeholder="Kurzer Satz für die Produktkarte..." />
      </div>

      <div class="field">
        <label for="new-cat-details">Beschreibung</label>
        <textarea id="new-cat-details" placeholder="Details zum neuen Artikel..."></textarea>
      </div>

      <div class="field">
        <label for="new-cat-material">Material / Info</label>
        <input type="text" id="new-cat-material" placeholder="z. B. 100 % Baumwolle / Canvas" />
      </div>

      <div class="field">
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; text-transform:none; letter-spacing:0; color:var(--text);">
          <input type="checkbox" id="new-cat-has-sizes" checked style="width:auto;" />
          <span>Größenauswahl (S–XXL) anbieten</span>
        </label>
      </div>

      <button type="button" class="btn-primary" id="add-catalog-product-btn">Anlegen &amp; in „${escapeHtml(proj.name)}“ aktivieren</button>
    </details>
  `;
}

function toggleProjectProduct(projectId, productId, isOffered) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;

  if (isOffered && !proj.offeredProductIds.includes(productId)) {
    proj.offeredProductIds.push(productId);
  } else if (!isOffered) {
    proj.offeredProductIds = proj.offeredProductIds.filter((id) => id !== productId);
  }

  if (currentProject && currentProject.id === projectId) {
    renderProducts();
  }
  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
}

function saveProjectProductText(projectId, productId) {
  const proj = lanProjects.find((p) => p.id === projectId);
  if (!proj) return;

  const imageVal = document.getElementById(`ov-image-${productId}`).value.trim();
  const shortVal = document.getElementById(`ov-short-${productId}`).value.trim();
  const detailsVal = document.getElementById(`ov-details-${productId}`).value.trim();
  const modellVal = document.getElementById(`ov-modell-${productId}`).value.trim();
  const materialVal = document.getElementById(`ov-material-${productId}`).value.trim();
  const gewichtVal = document.getElementById(`ov-gewicht-${productId}`).value.trim();
  const passformVal = document.getElementById(`ov-passform-${productId}`).value.trim();
  const veredelungVal = document.getElementById(`ov-veredelung-${productId}`).value.trim();

  proj.productOverrides[productId] = {
    ...(proj.productOverrides[productId] || {}),
    image: imageVal || undefined,
    short: shortVal,
    details: detailsVal,
    modell: modellVal,
    material: materialVal,
    gewicht: gewichtVal,
    passform: passformVal,
    veredelung: veredelungVal
  };

  if (currentProject && currentProject.id === projectId) {
    renderProducts();
    if (activeProduct && activeProduct.id === productId) {
      activeProduct = getProjectProduct(proj, products.find((x) => x.id === productId));
      renderConfigurator();
    }
  }
  persistProjectsToCloud();
  alert("Produkttexte und Druckerei-Angaben für das Projekt gespeichert.");
}

document.getElementById("create-project-btn").addEventListener("click", () => {
  const name = document.getElementById("new-proj-name").value.trim();
  const role = document.getElementById("new-proj-role").value.trim() || name;
  const phase = document.getElementById("new-proj-phase").value;
  const schedule = document.getElementById("new-proj-schedule").value.trim() || "Termin folgt";
  const description = document.getElementById("new-proj-desc").value.trim() || "Neues LAN-Merch-Projekt.";

  if (!name) {
    alert("Bitte gib einen Projektnamen ein.");
    return;
  }

  const selectedIds = Array.from(document.querySelectorAll(".new-proj-prod-cb:checked")).map((cb) => cb.value);
  const folderSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "projekt";
  const id = folderSlug + "-" + Date.now().toString().slice(-4);

  lanProjects.push({
    id,
    imageFolder: folderSlug,
    name,
    requiredRole: role,
    phase,
    schedule,
    description,
    offeredProductIds: selectedIds,
    productOverrides: {}
  });

  adminSelectedProjectId = id;
  document.getElementById("new-proj-name").value = "";
  document.getElementById("new-proj-role").value = "";
  document.getElementById("new-proj-schedule").value = "";
  document.getElementById("new-proj-desc").value = "";

  renderProjectsOverview();
  renderAdminArea();
  persistProjectsToCloud();
  alert(`Projekt „${name}“ wurde angelegt.`);
});

document.getElementById("admin-products-editor").addEventListener("click", (e) => {
  if (e.target && e.target.id === "add-catalog-product-btn") {
    const name = document.getElementById("new-cat-name").value.trim();
    const shortText = document.getElementById("new-cat-short").value.trim() || "Individueller LAN-Artikel.";
    const detailsText = document.getElementById("new-cat-details").value.trim() || "Artikel für diese LAN-Kampagne.";
    const materialText = document.getElementById("new-cat-material").value.trim() || "Wird von der Druckerei ergänzt";
    const hasSizes = document.getElementById("new-cat-has-sizes").checked;

    if (!name) {
      alert("Bitte gib einen Produktnamen ein.");
      return;
    }

    const newId = createCustomCatalogProduct({
      name,
      shortText,
      detailsText,
      materialText,
      hasSizes
    });
    if (!newId) return;

    if (Array.isArray(newProjCheckedIds) && !newProjCheckedIds.includes(newId)) {
      newProjCheckedIds.push(newId);
    }

    const proj = lanProjects.find((p) => p.id === adminSelectedProjectId);
    if (proj && !proj.offeredProductIds.includes(newId)) {
      proj.offeredProductIds.push(newId);
    }

    renderNewProjectProductChecklist();
    renderProjectsOverview();
    renderAdminArea();
    persistProjectsToCloud();
    if (currentProject && currentProject.id === adminSelectedProjectId) {
      renderProducts();
    }
  }
});

document.querySelectorAll("[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab);
  });
});

// =========================================================
// BILDER-DURCHLAUF + ZOOM-FENSTER
// =========================================================
const ARCHIVE_FOLDER_PATH = "./bilder/";
const ARCHIVE_MEDIA_EXT_RE = /\.(jpe?g|png|gif|webp|avif)$/i;

const fallbackArchiveSlides = [
  { src: "./bilder/bild-1.jpg", alt: "LAN Rückblick 1" },
  { src: "./bilder/bild-2.gif", alt: "LAN Rückblick 2" },
  { src: "./bilder/bild-3.jpg", alt: "LAN Rückblick 3" },
  { src: "./bilder/bild-4.gif", alt: "LAN Rückblick 4" },
  { src: "./bilder/bild-5.jpg", alt: "LAN Rückblick 5" },
  { src: "./bilder/bild-6.jpg", alt: "LAN Rückblick 6" }
];

let lanArchiveSlides = [...fallbackArchiveSlides];
let archiveCenterIdx = 0;
let archiveTimer = null;

function formatArchiveAltFromUrl(urlStr, fallbackIdx) {
  try {
    const cleanPath = decodeURIComponent(String(urlStr || "").split("?")[0].split("#")[0]);
    const rawName = cleanPath.split("/").pop() || `Rückblick ${fallbackIdx + 1}`;
    const baseName = rawName.replace(ARCHIVE_MEDIA_EXT_RE, "").replace(/[-_]+/g, " ").trim();
    return baseName || `LAN Rückblick ${fallbackIdx + 1}`;
  } catch (_) {
    return `LAN Rückblick ${fallbackIdx + 1}`;
  }
}

function extractMediaUrlsFromHtmlListing(htmlText, baseFolder) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, "text/html");
  const anchors = Array.from(doc.querySelectorAll("a[href]"));
  const found = [];
  const seen = new Set();

  for (const a of anchors) {
    const href = (a.getAttribute("href") || "").trim();
    if (!href || href.startsWith("?") || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("javascript:")) {
      continue;
    }
    const cleanHref = href.split("?")[0].split("#")[0];
    if (cleanHref.endsWith("/")) continue;
    if (!ARCHIVE_MEDIA_EXT_RE.test(cleanHref)) continue;

    let resolvedSrc = cleanHref;
    if (!/^https?:\/\//i.test(cleanHref) && !cleanHref.startsWith("/")) {
      const decodedFile = decodeURIComponent(cleanHref.split("/").pop() || cleanHref);
      resolvedSrc = baseFolder.replace(/\/+$/, "") + "/" + decodedFile;
    }

    if (!seen.has(resolvedSrc)) {
      seen.add(resolvedSrc);
      found.push({
        src: resolvedSrc,
        alt: formatArchiveAltFromUrl(resolvedSrc, found.length)
      });
    }
  }

  found.sort((a, b) => a.src.localeCompare(b.src, "de", { numeric: true, sensitivity: "base" }));
  return found;
}

async function loadArchiveSlidesAutomatically() {
  try {
    if (window.location.protocol === "file:") {
      renderArchiveSlide();
      return;
    }
    const response = await fetch(ARCHIVE_FOLDER_PATH, { cache: "no-store" });
    if (!response.ok) {
      renderArchiveSlide();
      return;
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const bodyText = await response.text();
    if (contentType.includes("text/html") || bodyText.includes("<a ") || bodyText.includes("<A ")) {
      const discovered = extractMediaUrlsFromHtmlListing(bodyText, ARCHIVE_FOLDER_PATH);
      if (discovered.length > 0) {
        lanArchiveSlides = discovered;
        archiveCenterIdx = 0;
      }
    }
  } catch (_) {}
  renderArchiveSlide();
}

function getWrappedArchiveItem(offset) {
  const len = lanArchiveSlides.length;
  const idx = ((archiveCenterIdx + offset) % len + len) % len;
  return lanArchiveSlides[idx];
}

function renderArchiveSlide() {
  const trackEl = document.getElementById("archive-strip-track");
  if (!trackEl || !lanArchiveSlides.length) return;

  const slots = [-2, -1, 0, 1, 2];

  trackEl.innerHTML = slots.map((offset) => {
    const item = getWrappedArchiveItem(offset);
    return `
      <div class="archive-tile"
           onclick="openArchiveLightbox('${escapeJsAttr(item.src)}', '${escapeJsAttr(item.alt)}')">
        <img src="${escapeAttr(item.src)}"
             alt="${escapeAttr(item.alt)}"
             draggable="false"
             onerror="this.closest('.archive-tile')?.classList.add('hide');"
             oncontextmenu="return false;" />
        <div class="archive-img-shield" oncontextmenu="return false;"></div>
      </div>
    `;
  }).join("");
}

function stepArchiveLeft() {
  archiveCenterIdx = (archiveCenterIdx + 1) % lanArchiveSlides.length;
  renderArchiveSlide();
}

function startArchiveAutoplay() {
  stopArchiveAutoplay();
  archiveTimer = setInterval(() => {
    const archiveWin = document.getElementById("archive-glass-window");
    const backdrop = document.getElementById("archive-lightbox-backdrop");
    const isZoomOpen = backdrop && !backdrop.classList.contains("hide");
    if (archiveWin && !archiveWin.classList.contains("hide") && !isZoomOpen) {
      stepArchiveLeft();
    }
  }, 2800);
}

function stopArchiveAutoplay() {
  if (archiveTimer) {
    clearInterval(archiveTimer);
    archiveTimer = null;
  }
}

function openArchiveLightbox(imgSrc, imgAlt) {
  const backdrop = document.getElementById("archive-lightbox-backdrop");
  const lbImg = document.getElementById("archive-lightbox-img");
  if (!backdrop || !lbImg) return;
  lbImg.src = imgSrc;
  lbImg.alt = imgAlt || "Vergrößertes Bild";
  backdrop.classList.remove("hide");
}

function closeArchiveLightbox() {
  const backdrop = document.getElementById("archive-lightbox-backdrop");
  if (!backdrop) return;
  backdrop.classList.add("hide");
}

document.getElementById("archive-lightbox-backdrop").addEventListener("click", () => {
  closeArchiveLightbox();
});

document.addEventListener("contextmenu", (e) => {
  if (
    e.target.closest("#archive-glass-window") ||
    e.target.closest("#archive-lightbox-backdrop") ||
    e.target.tagName === "IMG"
  ) {
    e.preventDefault();
  }
});

document.addEventListener("dragstart", (e) => {
  if (e.target.tagName === "IMG") {
    e.preventDefault();
  }
});

renderNewProjectProductChecklist();
syncUserUI();
updateCart();
renderHistory();
renderArchiveSlide();
loadArchiveSlidesAutomatically();
startArchiveAutoplay();
restoreDiscordSessionIfPresent();
