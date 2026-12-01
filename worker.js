// Benötigte Secrets / Variablen im Cloudflare Worker:
// - GOOGLE_DRIVE_SHOP_FOLDER_ID   (ID des Hauptordners "Shop")
// - GOOGLE_SERVICE_ACCOUNT_EMAIL
// - GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
// Optional für automatisches Anlegen der Rolle auf dem Discord-Server:
// - DISCORD_GUILD_ID
// - DISCORD_BOT_TOKEN
// Optional für dauerhafte Speicherung der Projekte über Worker-Neustarts hinweg:
// - SHOP_KV (KV Namespace Binding)

const MEMORY_STATE = {
  projects: null
};

function pemToArrayBuffer(pem) {
  const cleaned = String(pem || "")
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64UrlEncode(input) {
  const bytes = typeof input === "string"
    ? new TextEncoder().encode(input)
    : new Uint8Array(input);
  let str = "";
  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getGoogleDriveAccessToken(env) {
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const keyPem = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !keyPem) {
    throw new Error("Google Service Account Secrets fehlen.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/drive",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));

  const signingInput = `${header}.${claim}`;
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(keyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );

  const jwt = `${signingInput}.${base64UrlEncode(signature)}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-assertion",
      assertion: jwt
    })
  });

  if (!tokenRes.ok) {
    throw new Error(`Google Token Fehler (${tokenRes.status})`);
  }

  const data = await tokenRes.json();
  return data.access_token;
}

function normalizeKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

async function listDriveItems(accessToken, parentId, mimeClause = "") {
  const safeParent = String(parentId || "").replace(/'/g, "\\'");
  const q = [`'${safeParent}' in parents`, "trashed = false"];
  if (mimeClause) q.push(mimeClause);

  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("q", q.join(" and "));
  url.searchParams.set("fields", "files(id,name,mimeType)");
  url.searchParams.set("pageSize", "100");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    throw new Error(`Drive List Fehler (${res.status})`);
  }
  const json = await res.json();
  return Array.isArray(json.files) ? json.files : [];
}

async function ensureDriveFolderAndReadme(accessToken, shopFolderId, folderName, projectName, roleName) {
  const existingFolders = await listDriveItems(
    accessToken,
    shopFolderId,
    "mimeType = 'application/vnd.google-apps.folder'"
  );

  const targetKey = normalizeKey(folderName || projectName);
  let targetFolder = existingFolders.find((f) => normalizeKey(f.name) === targetKey);

  if (!targetFolder) {
    const createRes = await fetch("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: folderName || projectName,
        mimeType: "application/vnd.google-apps.folder",
        parents: [shopFolderId]
      })
    });
    if (!createRes.ok) {
      throw new Error(`Drive Ordner konnte nicht angelegt werden (${createRes.status})`);
    }
    targetFolder = await createRes.json();
  }

  const existingFiles = await listDriveItems(accessToken, targetFolder.id);
  const hasReadme = existingFiles.some((f) => String(f.name || "").toUpperCase() === "HINWEIS.TXT");

  if (!hasReadme) {
    const readmeBody = [
      `Projekt: ${projectName}`,
      `Ordner: Shop/${folderName || projectName}`,
      `Discord-Rolle: ${roleName}`,
      "",
      "Lege hier deine Produktbilder ab (z. B. tshirt.jpg, hoodie.jpg, zipper.jpg, tasse.jpg).",
      "Danach kannst du die Dateien im Admin-Bereich unter 'Produkte & Texte' per Dropdown auswählen."
    ].join("\n");

    const boundary = "efl_boundary_" + Date.now();
    const multipart =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name: "HINWEIS.TXT", parents: [targetFolder.id] })}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: text/plain; charset=UTF-8\r\n\r\n` +
      `${readmeBody}\r\n` +
      `--${boundary}--`;

    await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: multipart
    });
  }

  return targetFolder;
}

async function ensureDiscordRoleIfConfigured(env, roleName) {
  const cleanRole = String(roleName || "").trim();
  if (!cleanRole || !env.DISCORD_GUILD_ID || !env.DISCORD_BOT_TOKEN) {
    return false;
  }

  const guildId = encodeURIComponent(env.DISCORD_GUILD_ID);
  const headers = {
    Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
    "Content-Type": "application/json"
  };

  const rolesRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, { headers });
  if (rolesRes.ok) {
    const roles = await rolesRes.json();
    const exists = Array.isArray(roles) && roles.some(
      (r) => String(r.name || "").toLowerCase() === cleanRole.toLowerCase()
    );
    if (exists) return false;
  }

  const createRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: cleanRole,
      mentionable: false
    })
  });

  return createRes.ok;
}

async function saveProjectsState(env, projects) {
  MEMORY_STATE.projects = projects;
  if (env.SHOP_KV) {
    await env.SHOP_KV.put("projects_v1", JSON.stringify(projects));
  }
}

async function loadProjectsState(env) {
  if (env.SHOP_KV) {
    const raw = await env.SHOP_KV.get("projects_v1");
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (_) {}
    }
  }
  return MEMORY_STATE.projects;
}

async function handleProvisionProject(request, env) {
  const body = await request.json();
  const project = body && body.project;
  if (!project || !project.name) {
    return Response.json({ error: "Ungültige Projektdaten" }, { status: 400 });
  }

  let driveCreated = false;
  let folderId = "";

  if (env.GOOGLE_DRIVE_SHOP_FOLDER_ID) {
    const accessToken = await getGoogleDriveAccessToken(env);
    const folder = await ensureDriveFolderAndReadme(
      accessToken,
      env.GOOGLE_DRIVE_SHOP_FOLDER_ID,
      project.imageFolder || project.name,
      project.name,
      project.requiredRole || project.name
    );
    folderId = folder.id || "";
    driveCreated = Boolean(folderId);
  }

  const discordRoleCreated = await ensureDiscordRoleIfConfigured(env, project.requiredRole);

  const currentProjects = (await loadProjectsState(env)) || [];
  const enrichedProject = {
    ...project,
    driveFolderId: folderId || project.driveFolderId || ""
  };
  const idx = currentProjects.findIndex((p) => p.id === enrichedProject.id);
  if (idx >= 0) {
    currentProjects[idx] = enrichedProject;
  } else {
    currentProjects.push(enrichedProject);
  }
  await saveProjectsState(env, currentProjects);

  return Response.json({
    ok: true,
    project: enrichedProject,
    driveCreated,
    discordRoleCreated
  });
}

async function handleProjectFilesRequest(request, env, url) {
  const shopFolderId = env.GOOGLE_DRIVE_SHOP_FOLDER_ID;
  if (!shopFolderId) {
    return Response.json({ files: [] });
  }

  const folderParam = url.searchParams.get("folder") || "";
  const nameParam = url.searchParams.get("name") || "";
  const accessToken = await getGoogleDriveAccessToken(env);

  const subFolders = await listDriveItems(
    accessToken,
    shopFolderId,
    "mimeType = 'application/vnd.google-apps.folder'"
  );

  const targets = [folderParam, nameParam].filter(Boolean).map(normalizeKey);
  const matched = subFolders.find((f) => targets.includes(normalizeKey(f.name)));
  if (!matched) {
    return Response.json({ files: [] });
  }

  const imageFiles = await listDriveItems(
    accessToken,
    matched.id,
    "mimeType contains 'image/'"
  );

  const origin = new URL(request.url).origin;
  const files = imageFiles
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true }))
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      url: `${origin}/api/drive-image?fileId=${encodeURIComponent(f.id)}`
    }));

  return Response.json({ folderName: matched.name, files });
}

async function handleArchiveFilesRequest(request, env) {
  const shopFolderId = env.GOOGLE_DRIVE_SHOP_FOLDER_ID;
  if (!shopFolderId) {
    return Response.json({ files: [] });
  }

  const accessToken = await getGoogleDriveAccessToken(env);
  const subFolders = await listDriveItems(
    accessToken,
    shopFolderId,
    "mimeType = 'application/vnd.google-apps.folder'"
  );
  const rondellFolder = subFolders.find((f) => normalizeKey(f.name) === "rondell");
  if (!rondellFolder) {
    return Response.json({ files: [] });
  }

  const imageFiles = await listDriveItems(
    accessToken,
    rondellFolder.id,
    "mimeType contains 'image/'"
  );

  const origin = new URL(request.url).origin;
  const files = imageFiles
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true }))
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      url: `${origin}/api/drive-image?fileId=${encodeURIComponent(f.id)}`
    }));

  return Response.json({ files });
}

async function handleDriveImageProxy(env, url) {
  const fileId = url.searchParams.get("fileId") || "";
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return new Response("Ungültige fileId", { status: 400 });
  }

  const accessToken = await getGoogleDriveAccessToken(env);
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=mimeType`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const meta = metaRes.ok ? await metaRes.json() : {};
  const mimeType = meta.mimeType || "application/octet-stream";

  const mediaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!mediaRes.ok) {
    return new Response("Bild nicht gefunden", { status: mediaRes.status });
  }

  return new Response(mediaRes.body, {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*"
    }
  });
}

// In deinem bestehenden Worker-Fetch-Handler verdrahten:
// - POST /api/projects/provision -> handleProvisionProject(request, env)
// - POST /api/projects           -> saveProjectsState(env, (await request.json()).projects || [])
// - GET  /api/project-files      -> handleProjectFilesRequest(request, env, url)
// - GET  /api/archive-files      -> handleArchiveFilesRequest(request, env)
// - GET  /api/drive-image        -> handleDriveImageProxy(env, url)
