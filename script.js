const STORAGE_KEY = "soundshelf_library_v1";

const ownerInput = document.getElementById("owner-input");
const displayOwner = document.getElementById("display-owner");
const shelfCount = document.getElementById("shelf-count");
const addItemForm = document.getElementById("add-item-form");
const itemType = document.getElementById("item-type");
const itemShelf = document.getElementById("item-shelf");
const itemTitle = document.getElementById("item-title");
const itemArtist = document.getElementById("item-artist");
const itemRating = document.getElementById("item-rating");
const itemCoverFile = document.getElementById("item-cover-file");
const fileStatus = document.getElementById("file-status");
const itemNote = document.getElementById("item-note");
const demoShelfBtn = document.getElementById("demo-shelf-btn");
const shareShelfBtn = document.getElementById("share-shelf-btn");
const shareStatus = document.getElementById("share-status");
const shelfGrid = document.getElementById("shelf-grid");
const filterTabs = document.querySelectorAll(".tab");
const editorPanel = document.getElementById("editor-panel");
const sharedBanner = document.getElementById("shared-banner");
const exitSharedBtn = document.getElementById("exit-shared-btn");
const howItWorksBtn = document.getElementById("how-it-works-btn");
const howItWorksPanel = document.getElementById("how-it-works-panel");

const SAMPLE_ITEMS = [
  {
    id: "demo-1",
    type: "Canción",
    shelf: "Favoritos",
    title: "Sucker",
    artist: "Jonas Brothers",
    rating: 5,
    note: "Infaltable para levantar el ánimo.",
    cover: "",
    previewUrl: "",
    tracks: []
  },
  {
    id: "demo-2",
    type: "Álbum",
    shelf: "Escuchando",
    title: "Greetings from Your Hometown",
    artist: "Jonas Brothers",
    rating: 5,
    note: "Lo estoy escuchando entero esta semana.",
    cover: "",
    previewUrl: "",
    tracks: []
  },
  {
    id: "demo-3",
    type: "Canción",
    shelf: "Escuchado",
    title: "Adiós",
    artist: "Gustavo Cerati",
    rating: 5,
    note: "Clásico total.",
    cover: "",
    previewUrl: "",
    tracks: []
  },
  {
    id: "demo-4",
    type: "Canción",
    shelf: "Pendientes",
    title: "Tú sin yo",
    artist: "María Becerra",
    rating: 4,
    note: "Guardar para escuchar tranquila.",
    cover: "",
    previewUrl: "",
    tracks: []
  }
];

let state = { owner: "", items: [] };
let activeFilter = "Todos";
let pendingUploadedCover = "";
let isSharedView = false;
const expandedAlbums = new Set();
const audioPlayer = new Audio();
let activeAudioKey = null;

function resetAllPlayButtons() {
  document.querySelectorAll(".play-btn, .track-play-btn").forEach((btn) => {
    btn.classList.remove("playing");
    btn.textContent = "▶ 30s";
  });
}

function stopCurrentAudio() {
  audioPlayer.pause();
  audioPlayer.currentTime = 0;
  activeAudioKey = null;
  resetAllPlayButtons();
}

audioPlayer.addEventListener("ended", stopCurrentAudio);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderStars(rating) {
  const n = Math.max(0, Math.min(5, Number(rating) || 0));
  return n ? "★".repeat(n) + "☆".repeat(5 - n) : "";
}

function buildYouTubeSearchUrl(item) {
  const q = [item.title, item.artist, item.type === "Álbum" ? "album" : ""]
    .filter(Boolean)
    .join(" ")
    .trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

async function lookupTrackMedia(item) {
  const titleText = (item.title || "").trim();
  const artistText = (item.artist || "").trim();
  const queryText = [titleText, artistText].filter(Boolean).join(" ").trim();
  if (!queryText) return { cover: "", previewUrl: "", tracks: [] };

  try {
    if (item.type === "Álbum") {
      const albumData = await fetchJson(
        `https://itunes.apple.com/search?term=${encodeURIComponent(queryText)}&entity=album&limit=3`
      );
      const albumResults = Array.isArray(albumData?.results) ? albumData.results : [];
      const exactAlbum =
        albumResults.find((a) =>
          String(a.collectionName || "").toLowerCase().includes(titleText.toLowerCase())
        ) || albumResults[0];

      const cover = exactAlbum?.artworkUrl100
        ? exactAlbum.artworkUrl100.replace("100x100bb", "600x600bb")
        : "";

      let tracks = [];
      if (exactAlbum?.collectionId) {
        const lookupData = await fetchJson(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(exactAlbum.collectionId)}&entity=song`
        );
        const rows = Array.isArray(lookupData?.results) ? lookupData.results : [];
        tracks = rows
          .filter((r) => r.wrapperType === "track" && r.trackName)
          .sort((a, b) => (a.trackNumber || 0) - (b.trackNumber || 0))
          .map((t, index) => ({
            number: t.trackNumber || index + 1,
            title: t.trackName,
            previewUrl: t.previewUrl || ""
          }));
      }

      const firstPreview = tracks.find((t) => t.previewUrl)?.previewUrl || "";
      return { cover, previewUrl: firstPreview, tracks };
    }

    const songData = await fetchJson(
      `https://itunes.apple.com/search?term=${encodeURIComponent(queryText)}&entity=song&limit=1`
    );
    const first = songData?.results?.[0];
    const cover = first?.artworkUrl100
      ? first.artworkUrl100.replace("100x100bb", "600x600bb")
      : "";
    return { cover, previewUrl: first?.previewUrl || "", tracks: [] };
  } catch {
    return { cover: "", previewUrl: "", tracks: [] };
  }
}

function saveLocalState() {
  if (isSharedView) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.owner = parsed.owner || "";
      state.items = Array.isArray(parsed.items)
        ? parsed.items.map((it) => ({
            ...it,
            tracks: Array.isArray(it.tracks) ? it.tracks : []
          }))
        : [];
    }
  } catch {}
}

function readSharedFromHash() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#shelf=")) return false;
  try {
    const encoded = hash.slice(7);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (parsed && Array.isArray(parsed.items)) {
      state = {
        owner: parsed.owner || "Biblioteca compartida",
        items: parsed.items.map((it, idx) => ({
          id: `shared-${idx}`,
          ...it,
          tracks: Array.isArray(it.tracks) ? it.tracks : []
        }))
      };
      isSharedView = true;
      return true;
    }
  } catch {}
  return false;
}

function createShareLink() {
  const compactPayload = {
    owner: state.owner || "Mi Biblioteca",
    items: state.items.map((item) => ({
      type: item.type,
      shelf: item.shelf,
      title: item.title,
      artist: item.artist,
      rating: item.rating,
      note: item.note,
      cover: item.cover && item.cover.startsWith("http") ? item.cover : "",
      previewUrl: item.previewUrl && item.previewUrl.startsWith("http") ? item.previewUrl : ""
    }))
  };
  const json = JSON.stringify(compactPayload);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = btoa(binary);
  return `${window.location.href.split("#")[0]}#shelf=${encoded}`;
}

function toggleAudioPlayback(key, url, buttonEl) {
  if (!url) return;
  if (activeAudioKey === key && !audioPlayer.paused) {
    stopCurrentAudio();
    return;
  }
  stopCurrentAudio();
  audioPlayer.src = url;
  activeAudioKey = key;
  buttonEl.classList.add("playing");
  buttonEl.textContent = "⏸ Pausar";
  audioPlayer.play().catch(stopCurrentAudio);
}

function renderShelf() {
  if (displayOwner) {
    displayOwner.textContent = state.owner.trim()
      ? `SoundShelf de ${state.owner.trim()}`
      : "Mi Biblioteca";
  }

  const filtered =
    activeFilter === "Todos"
      ? state.items
      : state.items.filter((item) => item.shelf === activeFilter);

  if (shelfCount) {
    shelfCount.textContent = `${filtered.length} ${filtered.length === 1 ? "guardado" : "guardados"}`;
  }

  if (!shelfGrid) return;
  shelfGrid.innerHTML = "";

  if (!filtered.length) {
    shelfGrid.innerHTML = `
      <div class="empty-state">
        Todavía no hay canciones ni álbumes en esta estantería.<br />
        Agregá uno arriba o tocá <strong>Cargar ejemplos</strong>.
      </div>
    `;
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "shelf-card";

    const isAlbum = item.type === "Álbum";
    const isExpanded = isAlbum && expandedAlbums.has(item.id);
    const tracks = Array.isArray(item.tracks) ? item.tracks : [];

    const coverHtml = item.cover
      ? `<img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)}" class="shelf-cover ${isAlbum ? "album-clickable" : ""}" />`
      : `<div class="shelf-cover-fallback ${isAlbum ? "album-clickable" : ""}">${isAlbum ? "ALB" : "♪"}</div>`;

    const starsText = renderStars(item.rating);
    const songKey = `song-${item.id}`;
    const isPlayingSong = activeAudioKey === songKey && !audioPlayer.paused;

    const songPlayHtml =
      !isAlbum && item.previewUrl
        ? `<button type="button" class="play-btn ${isPlayingSong ? "playing" : ""}">${isPlayingSong ? "⏸ Pausar" : "▶ 30s"}</button>`
        : "";

    const albumToggleHtml = isAlbum
      ? `<button type="button" class="album-toggle-btn">${
          isExpanded ? "Ocultar temas" : tracks.length ? `Ver temas (${tracks.length})` : "Ver temas"
        }</button>`
      : "";

    let tracklistHtml = "";
    if (isAlbum && isExpanded) {
      if (tracks.length) {
        tracklistHtml = `<div class="tracklist-box">${tracks
          .map((t, idx) => {
            const trackKey = `album-${item.id}-track-${idx}`;
            const isPlayingTrack = activeAudioKey === trackKey && !audioPlayer.paused;
            const controlHtml = t.previewUrl
              ? `<button type="button" class="track-play-btn ${isPlayingTrack ? "playing" : ""}" data-track-idx="${idx}">${isPlayingTrack ? "⏸ Pausar" : "▶ 30s"}</button>`
              : `<span class="track-no-preview">Sin audio</span>`;
            return `
              <div class="track-row">
                <div class="track-info">
                  <span class="track-num">${escapeHtml(t.number)}.</span>
                  <span class="track-name">${escapeHtml(t.title)}</span>
                </div>
                ${controlHtml}
              </div>
            `;
          })
          .join("")}</div>`;
      } else {
        tracklistHtml = `<div class="tracklist-box"><span class="preview-note">Buscando canciones del álbum...</span></div>`;
      }
    }

    card.innerHTML = `
      ${coverHtml}
      <div class="shelf-body">
        <div class="badges-row">
          <span class="badge badge-type">${escapeHtml(item.type)}</span>
          <span class="badge badge-shelf">${escapeHtml(item.shelf)}</span>
        </div>
        <h3 class="shelf-title ${isAlbum ? "album-clickable" : ""}">${escapeHtml(item.title)}</h3>
        <p class="shelf-artist">${escapeHtml(item.artist)}</p>
        ${starsText ? `<div class="shelf-stars">${starsText}</div>` : ""}
        ${item.note ? `<p class="shelf-note">${escapeHtml(item.note)}</p>` : ""}
        <div class="card-actions">
          ${songPlayHtml}
          ${albumToggleHtml}
          <a href="${buildYouTubeSearchUrl(item)}" target="_blank" rel="noopener noreferrer" class="yt-mini-link">
            YouTube →
          </a>
          ${!isSharedView ? `<button type="button" class="delete-btn" data-id="${escapeHtml(item.id)}">Quitar</button>` : ""}
        </div>
        ${!isAlbum && item.previewUrl ? `<span class="preview-note">Muestra de audio (30s)</span>` : ""}
        ${tracklistHtml}
      </div>
    `;

    const songPlayBtn = card.querySelector(".play-btn");
    if (songPlayBtn) {
      songPlayBtn.addEventListener("click", () => toggleAudioPlayback(songKey, item.previewUrl, songPlayBtn));
    }

    if (isAlbum) {
      const toggleAlbum = async () => {
        if (expandedAlbums.has(item.id)) {
          expandedAlbums.delete(item.id);
          renderShelf();
          return;
        }
        expandedAlbums.add(item.id);
        renderShelf();
        if (!tracks.length) {
          const media = await lookupTrackMedia(item);
          if (media.cover && !item.cover) item.cover = media.cover;
          if (media.tracks && media.tracks.length) {
            item.tracks = media.tracks;
            saveLocalState();
            renderShelf();
          }
        }
      };

      card.querySelector(".album-toggle-btn")?.addEventListener("click", toggleAlbum);
      card.querySelectorAll(".album-clickable").forEach((el) => el.addEventListener("click", toggleAlbum));
      card.querySelectorAll(".track-play-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.trackIdx);
          const track = tracks[idx];
          if (track?.previewUrl) toggleAudioPlayback(`album-${item.id}-track-${idx}`, track.previewUrl, btn);
        });
      });
    }

    card.querySelector(".delete-btn")?.addEventListener("click", () => {
      if (activeAudioKey && activeAudioKey.includes(item.id)) stopCurrentAudio();
      expandedAlbums.delete(item.id);
      state.items = state.items.filter((x) => x.id !== item.id);
      saveLocalState();
      renderShelf();
    });

    shelfGrid.appendChild(card);

    const needsCover = !item.cover;
    const needsSongPreview = !isAlbum && !item.previewUrl;
    const needsAlbumTracks = isAlbum && !tracks.length;

    if (needsCover || needsSongPreview || needsAlbumTracks) {
      lookupTrackMedia(item).then((media) => {
        let changed = false;
        if (needsCover && media.cover) {
          item.cover = media.cover;
          changed = true;
        }
        if (needsSongPreview && media.previewUrl) {
          item.previewUrl = media.previewUrl;
          changed = true;
        }
        if (needsAlbumTracks && media.tracks?.length) {
          item.tracks = media.tracks;
          changed = true;
        }
        if (changed) {
          saveLocalState();
          renderShelf();
        }
      });
    }
  });
}

if (howItWorksBtn && howItWorksPanel) {
  howItWorksBtn.addEventListener("click", () => {
    const isHidden = howItWorksPanel.classList.contains("hidden");
    howItWorksPanel.classList.toggle("hidden", !isHidden);
    howItWorksBtn.setAttribute("aria-expanded", String(isHidden));
  });
}

if (ownerInput) {
  ownerInput.addEventListener("input", () => {
    state.owner = ownerInput.value;
    saveLocalState();
    renderShelf();
  });
}

if (itemCoverFile) {
  itemCoverFile.addEventListener("change", () => {
    const file = itemCoverFile.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      pendingUploadedCover = String(reader.result || "");
      if (fileStatus) fileStatus.textContent = "Foto lista ✓";
    };
    reader.readAsDataURL(file);
  });
}

if (addItemForm) {
  addItemForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = itemTitle.value.trim();
    const artist = itemArtist.value.trim();
    if (!title || !artist) return;

    const newItem = {
      id: `item-${Date.now()}`,
      type: itemType.value,
      shelf: itemShelf.value,
      title,
      artist,
      rating: Number(itemRating.value) || 0,
      note: itemNote.value.trim(),
      cover: pendingUploadedCover,
      previewUrl: "",
      tracks: []
    };

    const media = await lookupTrackMedia(newItem);
    if (!newItem.cover && media.cover) newItem.cover = media.cover;
    if (media.previewUrl) newItem.previewUrl = media.previewUrl;
    if (media.tracks?.length) newItem.tracks = media.tracks;

    state.items.unshift(newItem);
    saveLocalState();

    itemTitle.value = "";
    itemArtist.value = "";
    itemNote.value = "";
    pendingUploadedCover = "";
    if (itemCoverFile) itemCoverFile.value = "";
    if (fileStatus) fileStatus.textContent = "Subir foto";
    renderShelf();
  });
}

if (demoShelfBtn) {
  demoShelfBtn.addEventListener("click", () => {
    const existingKeys = new Set(
      state.items.map(
        (it) =>
          `${String(it.type).toLowerCase()}|${String(it.title).trim().toLowerCase()}|${String(it.artist).trim().toLowerCase()}`
      )
    );

    const missingSamples = SAMPLE_ITEMS.filter((sample) => {
      const key = `${sample.type.toLowerCase()}|${sample.title.trim().toLowerCase()}|${sample.artist.trim().toLowerCase()}`;
      return !existingKeys.has(key);
    }).map((item, idx) => ({
      ...item,
      id: `demo-${Date.now()}-${idx}`,
      tracks: []
    }));

    activeFilter = "Todos";
    filterTabs.forEach((t) => t.classList.toggle("active", (t.dataset.filter || "Todos") === "Todos"));

    if (!missingSamples.length) {
      if (shareStatus) shareStatus.textContent = "Los ejemplos ya están cargados en tu biblioteca.";
      renderShelf();
      return;
    }

    state.items = [...missingSamples, ...state.items];
    saveLocalState();
    if (shareStatus) shareStatus.textContent = `Se cargaron ${missingSamples.length} ejemplos.`;
    renderShelf();
  });
}

filterTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    filterTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter = tab.dataset.filter || "Todos";
    renderShelf();
  });
});

if (shareShelfBtn) {
  shareShelfBtn.addEventListener("click", async () => {
    if (!state.items.length) {
      if (shareStatus) shareStatus.textContent = "Agregá al menos una canción o álbum antes de compartir.";
      return;
    }
    const link = createShareLink();
    try {
      await navigator.clipboard.writeText(link);
      if (shareStatus) shareStatus.textContent = "Link de tu biblioteca copiado. Cualquiera que lo abra podrá verla.";
    } catch {
      if (shareStatus) shareStatus.textContent = "No se pudo copiar automático. Probá desde GitHub Pages.";
    }
  });
}

if (exitSharedBtn) {
  exitSharedBtn.addEventListener("click", () => {
    stopCurrentAudio();
    expandedAlbums.clear();
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      window.location.hash = "";
    }
    isSharedView = false;
    state = { owner: "", items: [] };
    loadLocalState();
    if (editorPanel) editorPanel.classList.remove("hidden");
    if (sharedBanner) sharedBanner.classList.add("hidden");
    if (ownerInput) ownerInput.value = state.owner;
    renderShelf();
  });
}

if (readSharedFromHash()) {
  if (editorPanel) editorPanel.classList.add("hidden");
  if (sharedBanner) sharedBanner.classList.remove("hidden");
} else {
  loadLocalState();
}

if (ownerInput) {
  ownerInput.value = state.owner;
}

renderShelf();
