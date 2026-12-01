async function callWorkerApi(path, method = "GET", bodyObj = null) {
  if (!authToken) return null;
  try {
    const opts = { method, headers: { Authorization: `Bearer ${authToken}` } };
    if (bodyObj !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(bodyObj);
    }
    const res = await fetch(`${DISCORD_WORKER_URL.replace(/\/+$/, "")}${path}`, opts);
    return res.ok ? await res.json() : null;
  } catch (_) {
    return null;
  }
}

async function persistProjectsToCloud() {
  await callWorkerApi("/api/projects", "POST", { projects: lanProjects });
}

async function provisionProjectInCloud(projectObj) {
  const res = await callWorkerApi("/api/projects/provision", "POST", { project: projectObj });
  if (res && res.project) return res;
  await persistProjectsToCloud();
  return { project: projectObj, driveCreated: false, discordRoleCreated: false };
}

async function persistBackprintToCloud(backprintName) {
  const targetProjectId = (currentProject && currentProject.id) || (lanProjects[0] && lanProjects[0].id) || "efl-5";
  await callWorkerApi("/api/backprint", "POST", { projectId: targetProjectId, backprintName });
}

async function loadCloudState() {
  const state = await callWorkerApi("/api/state", "GET");
  if (!state) return;

  if (Array.isArray(state.projects) && state.projects.length > 0) {
    let hadLegacyFolder = false;
    lanProjects = state.projects.map((p) => {
      const normalized = normalizeDriveFolderName(p.imageFolder || p.name);
      if (normalized !== (p.imageFolder || p.name)) hadLegacyFolder = true;
      return { ...p, imageFolder: normalized };
    });
    if (!lanProjects.some((p) => p.id === adminSelectedProjectId)) {
      adminSelectedProjectId = lanProjects[0].id;
    }
    if (hadLegacyFolder) persistProjectsToCloud();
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

function getProjectProductFolder(project) {
  if (!project) return "./produkte/allgemein";
  const folderName = normalizeDriveFolderName(project.imageFolder || project.id || "allgemein").replace(/^\/+|\/+$/g, "");
  return `./produkte/${folderName}`;
}

function getFolderCacheKey(project) {
  if (!project) return "default";
  const folder = normalizeDriveFolderName(project.imageFolder || project.name || "");
  return `${folder}::${project.name || ""}::${project.id || ""}`;
}

async function loadDriveFilesForProject(project) {
  if (!project || !authToken) return [];
  const key = getFolderCacheKey(project);
  if (Array.isArray(driveFolderFilesCache[key])) return driveFolderFilesCache[key];

  const normalizedFolder = normalizeDriveFolderName(project.imageFolder || project.name || "");
  const params = new URLSearchParams({ projectId: project.id || "", folder: normalizedFolder, name: project.name || "" });
  const data = await callWorkerApi(`/api/project-files?${params.toString()}`, "GET");
  const files = data && Array.isArray(data.files) ? data.files : [];
  driveFolderFilesCache[key] = files;

  if (currentProject && currentProject.id === project.id) renderProducts();
  if (isAdminUser() && activeAdminSubtab === "products" && adminSelectedProjectId === project.id) renderAdminProductsEditor();
  return files;
}

function resolveDriveFileUrl(project, selectedDriveFile) {
  if (!selectedDriveFile) return "";
  if (/^https?:\/\//i.test(selectedDriveFile)) return selectedDriveFile;
  const files = driveFolderFilesCache[getFolderCacheKey(project)] || [];
  const match = files.find((f) => f.name === selectedDriveFile || f.id === selectedDriveFile);
  return match ? match.url : "";
}

function getProductImageCandidates(project, product) {
  const candidates = [];
  if (product && product.driveImage) {
    const driveUrl = resolveDriveFileUrl(project, product.driveImage);
    if (driveUrl) candidates.push(driveUrl);
  }
  if (product && product.image) candidates.push(product.image);
  if (project && product) {
    const folder = getProjectProductFolder(project);
    const baseFileId = (product.baseFileId || product.id.replace(/-\d{4}$/, "")).trim();
    for (const ext of PRODUCT_IMAGE_EXTENSIONS) {
      candidates.push(`${folder}/${baseFileId}.${ext}`);
      if (baseFileId !== product.id) candidates.push(`${folder}/${product.id}.${ext}`);
    }
  }
  return Array.from(new Set(candidates));
}

function handleProductThumbError(imgEl) {
  const candidates = imgEl.dataset.candidates ? imgEl.dataset.candidates.split("|") : [];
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
    thumbBox.innerHTML = `<div style="text-align:center; padding:12px;"><div>Bild-Platzhalter (${escapeHtml(label)})</div>${hintPath ? `<small style="display:block; margin-top:6px; font-size:0.7rem; opacity:0.75;">${escapeHtml(hintPath)}</small>` : ""}</div>`;
  }
}

function showLoginError(msg) {
  const errEl = document.getElementById("cp-auth-error-msg");
  if (!errEl) return;
  errEl.textContent = msg || "";
  errEl.classList.toggle("hide", !msg);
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
    const firstPart = String(token || "").split(".")[0];
    if (!firstPart) return null;
    const b64 = firstPart.replace(/-/g, "+").replace(/_/g, "/");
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
  const resolvedToken = bearerToken || buildTokenFromUserData(payload);
  if (resolvedToken) {
    authToken = resolvedToken;
    try { sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, resolvedToken); } catch (_) {}
  }

  currentUser.discordName = cleanName;
  if (!currentUser.nicknames.includes(cleanName)) currentUser.nicknames.unshift(cleanName);
  currentUser.activeNickname = cleanName;
  currentUser.roles = Array.isArray(payload.roles) ? payload.roles : [];

  syncUserUI();
  renderAdminArea();
  loadArchiveFromDrive();

  const backdrop = document.getElementById("cp-login-backdrop");
  const progressBox = document.getElementById("cp-auth-progress");
  const bar = document.getElementById("cp-auth-progress-bar");
  const loginBtn = document.getElementById("cp-discord-login-btn");
  if (backdrop) backdrop.classList.add("hide");
  if (progressBox) progressBox.classList.add("hide");
  if (bar) bar.style.width = "0%";
  if (loginBtn) loginBtn.disabled = false;

  if (authToken) loadCloudState();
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

  window.location.href = `${DISCORD_WORKER_URL.replace(/\/+$/, "")}/login?return_to=${encodeURIComponent(cleanPageUrl)}`;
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
      try { sessionStorage.setItem(DISCORD_SESSION_STORAGE_KEY, JSON.stringify(sessionObj)); } catch (_) {}
      applyAuthenticatedUser(sessionObj, rawToken);
      return true;
    }
  }

  if (!hash.startsWith("#discord_auth=")) return false;
  try {
    const jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(hash.slice("#discord_auth=".length)))));
    const data = JSON.parse(jsonStr);
    history.replaceState(null, "", window.location.pathname + window.location.search);
    if (data && data.authenticated) {
      try { sessionStorage.setItem(DISCORD_SESSION_STORAGE_KEY, JSON.stringify(data)); } catch (_) {}
      if (data.onServer === false) {
        openDiscordLoginModal(data.discordName || "", "Dein Discord-Account wurde nicht auf dem Server gefunden. Bitte zuerst dem Discord-Server beitreten.");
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
