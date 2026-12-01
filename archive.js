const placeholderArchiveSlides = [
  { src: "", alt: "Rondell 1 (600×800)" },
  { src: "", alt: "Rondell 2 (600×800)" },
  { src: "", alt: "Rondell 3 (600×800)" },
  { src: "", alt: "Rondell 4 (600×800)" }
];

let lanArchiveSlides = [...placeholderArchiveSlides];
let archiveCenterIdx = 0;
let archiveTimer = null;

async function loadArchiveFromDrive() {
  if (!authToken) return renderArchiveSlide();
  const data = await callWorkerApi("/api/archive-files", "GET");
  if (data && Array.isArray(data.files) && data.files.length > 0) {
    lanArchiveSlides = data.files.map((f, idx) => ({ src: f.url, alt: f.name || `LAN Rückblick ${idx + 1}` }));
    archiveCenterIdx = 0;
  }
  renderArchiveSlide();
}

function getWrappedArchiveItem(offset) {
  const len = lanArchiveSlides.length;
  return lanArchiveSlides[((archiveCenterIdx + offset) % len + len) % len];
}

function renderArchiveTileInner(item) {
  if (!item || !item.src) return `<div class="archive-tile-placeholder"><div>${escapeHtml((item && item.alt) || "Rondell-Platzhalter")}</div></div>`;
  return `
    <img src="${escapeAttr(item.src)}" alt="${escapeAttr(item.alt)}" draggable="false"
         onerror="this.parentElement.innerHTML='<div class=\\'archive-tile-placeholder\\'><div>${escapeJsAttr(item.alt)}</div></div>';"
         oncontextmenu="return false;" />
    <div class="archive-img-shield" oncontextmenu="return false;"></div>
  `;
}

function renderArchiveSlide() {
  const trackEl = document.getElementById("archive-strip-track");
  if (!trackEl || !lanArchiveSlides.length) return;
  const visibleCount = Math.min(4, lanArchiveSlides.length);
  const tiles = [];
  for (let i = 0; i < visibleCount; i++) {
    const item = getWrappedArchiveItem(i);
    tiles.push(`<div class="archive-tile" ${item.src ? `onclick="openArchiveLightbox('${escapeJsAttr(item.src)}', '${escapeJsAttr(item.alt)}')"` : ""}>${renderArchiveTileInner(item)}</div>`);
  }
  trackEl.innerHTML = tiles.join("");
}

function stepArchiveLeft() {
  if (lanArchiveSlides.length <= 1) return;
  archiveCenterIdx = (archiveCenterIdx + 1) % lanArchiveSlides.length;
  renderArchiveSlide();
}

function startArchiveAutoplay() {
  stopArchiveAutoplay();
  archiveTimer = setInterval(() => {
    const archiveWin = document.getElementById("archive-glass-window");
    const backdrop = document.getElementById("archive-lightbox-backdrop");
    const isZoomOpen = backdrop && !backdrop.classList.contains("hide");
    if (!document.hidden && archiveWin && !archiveWin.classList.contains("hide") && !isZoomOpen) stepArchiveLeft();
  }, 3000);
}

function stopArchiveAutoplay() {
  if (archiveTimer) {
    clearInterval(archiveTimer);
    archiveTimer = null;
  }
}

function openArchiveLightbox(imgSrc, imgAlt) {
  if (!imgSrc) return;
  const backdrop = document.getElementById("archive-lightbox-backdrop");
  const lbImg = document.getElementById("archive-lightbox-img");
  if (!backdrop || !lbImg) return;
  lbImg.src = imgSrc;
  lbImg.alt = imgAlt || "Vergrößertes Bild";
  backdrop.classList.remove("hide");
}

function closeArchiveLightbox() {
  document.getElementById("archive-lightbox-backdrop")?.classList.add("hide");
}
