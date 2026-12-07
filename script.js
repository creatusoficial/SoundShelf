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
            tracks: Array
