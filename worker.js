// Erwartete Secrets in Cloudflare Worker:
// - GOOGLE_DRIVE_SHOP_FOLDER_ID (ID des Hauptordners "Shop")
// - GOOGLE_DRIVE_RONDELL_FOLDER_ID (ID des Unterordners "Rondell" – optional, wird sonst automatisch unter "Shop" gesucht)
// - GOOGLE_SERVICE_ACCOUNT_EMAIL
// - GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY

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
    scope: "https://www.googleapis.com/auth/drive.readonly",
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

  const targets = [folderParam, nameParam]
    .filter(Boolean)
    .map((v) => normalizeKey(v));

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
  if (!shopFolderId && !env.GOOGLE_DRIVE_RONDELL_FOLDER_ID) {
    return Response.json({ files: [] });
  }

  const accessToken = await getGoogleDriveAccessToken(env);
  let rondellFolderId = env.GOOGLE_DRIVE_RONDELL_FOLDER_ID || "";

  if (!rondellFolderId && shopFolderId) {
    const subFolders = await listDriveItems(
      accessToken,
      shopFolderId,
      "mimeType = 'application/vnd.google-apps.folder'"
    );
    const found = subFolders.find((f) => normalizeKey(f.name) === "rondell");
    if (found) rondellFolderId = found.id;
  }

  if (!rondellFolderId) {
    return Response.json({ files: [] });
  }

  const imageFiles = await listDriveItems(
    accessToken,
    rondellFolderId,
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

// In deinem bestehenden Worker-Fetch-Handler aufrufen:
// - /api/project-files -> handleProjectFilesRequest(request, env, url)
// - /api/archive-files -> handleArchiveFilesRequest(request, env)
// - /api/drive-image   -> handleDriveImageProxy(env, url)
