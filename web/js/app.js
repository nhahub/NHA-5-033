/* =========================================================================
   Serapis — application controller.
   A real Leaflet map of Alexandria, five eras, 20 landmarks, 16 embedded 3D
   reconstructions, comparison slots and a Gemini-powered photo identifier.
   ========================================================================= */

import {
  loadData,
  getData,
  byId,
  personById,
  eventById,
  eraById,
  eraForYear,
  isVisible,
  visibleLandmarks,
  eraPeople,
  eraEvents,
  modelUrl,
} from "./data.js";
import {
  createMap,
  setYear as setMapYear,
  setSelected as setMapSelected,
  focusLandmark,
  resetView,
  setBaseLayer,
  getBaseLayer,
  refreshMapLanguage,
  invalidateMapSize,
} from "./map.js";
import {
  LANGS,
  setLang,
  getLang,
  t,
  tr,
  fmtYear,
  fmtPeriod,
} from "./i18n.js";


const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  lang: localStorage.getItem("serapis-lang") || pickInitialLang(),
  view: localStorage.getItem("serapis-view") === "map" ? "map" : "3d",
  year: -250,
  selected: null,
  tab: "story",
  compare: ["pharos", "qaitbay"],
  compareOpen: false,
  aiOpen: false,
  aiFile: null,
  aiPreviewUrl: null,
  aiBusy: false,
  aiData: null,
  aiEnabled: false,
  aiModel: "",
  aiSample: false,
};

let world = null;
let createWorld = null;
let railSig = "";
let toastTimer = 0;
let aiNoteText = "";

// The supplied HTML models stay as full-page experiences. For the 3D city
// map we use the closest low-poly reconstruction for each landmark.
const WORLD_KINDS = {
  pharos: "lighthouse",
  "old-library": "libraryOld",
  serapeum: "temple",
  pompey: "column",
  theatre: "theatre",
  catacombs: "catacombs",
  cisterns: "catacombs",
  "mustafa-kamel": "catacombs",
  heptastadion: "heptastadion",
  qaitbay: "citadel",
  "abu-abbas": "mosque",
  "ras-eltin": "palace",
  montaza: "montaza",
  "graeco-museum": "museum",
  "new-library": "libraryNew",
  "national-museum": "museum",
  "cleopatra-palace": "palace",
  "sunken-city": "temple",
  stanley: "heptastadion",
  "royal-jewellery": "palace",
};

/* ------------------------------------------------------------------ utils */
function pickInitialLang() {
  const stored = localStorage.getItem("serapis-lang");
  if (stored && LANGS.some((l) => l.id === stored)) return stored;
  const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
  return LANGS.some((l) => l.id === nav) ? nav : "en";
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function escAttr(value) {
  return esc(value).replace(/`/g, "&#96;");
}

function showToast(message, ms = 4200) {
  const toast = $("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), ms);
}

function featureLabel(feature) {
  const key = "feat" + String(feature)
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  return t(key);
}

function firstChar(value) {
  return Array.from(String(value || "·"))[0] || "·";
}

function yearForLandmark(lm) {
  if (!lm) return state.year;
  if (isVisible(lm, state.year)) return state.year;
  if (state.year < lm.from) return lm.from;
  if (lm.to != null && state.year > lm.to) return lm.to;
  return state.year;
}

function wikiFor(lm) {
  const wiki = lm?.wiki || {};
  return wiki[state.lang] || wiki.en || wiki.ar || "";
}

function worldLandmarks() {
  return (getData()?.landmarks || []).map((lm) => ({
    ...lm,
    kind: WORLD_KINDS[lm.id] || "museum",
  }));
}

function updateWorldLabels() {
  if (!world) return;
  world.updateLabels((id) => tr(byId(id)?.name || ""));
}

function setView(mode) {
  state.view = mode === "map" ? "map" : "3d";
  localStorage.setItem("serapis-view", state.view);
  document.body.classList.toggle("view-3d", state.view === "3d");
  document.body.classList.toggle("view-2d", state.view === "map");
  $$("[data-view]").forEach((btn) => {
    const active = btn.dataset.view === state.view;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  if (state.view === "3d") {
    if (world) {
      world.resize();
      world.setYear(state.year);
      updateWorldLabels();
      setTimeout(() => world?.resize(), 90);
    }
  } else {
    invalidateMapSize();
  }
}

function resetMapView() {
  if (state.view === "3d") world?.clearFocus();
  else resetView();
}

/* The supplied models are designed as full-screen pages with their own HUD.
   Inside the 250px drawer that HUD would cover the monument, so the inline
   viewer hides it; the full-screen button opens the untouched model with all
   its modes and controls. */
function applyEmbedStyle(iframe) {
  if (!iframe) return;
  const inject = () => {
    try {
      const doc = iframe.contentDocument;
      if (!doc || !doc.head || doc.getElementById("serapis-embed-style")) return;
      const style = doc.createElement("style");
      style.id = "serapis-embed-style";
      style.textContent = `
        #panel, #hint, #title, #ctl, #info, #bar, #hd, #tabs, #ui,
        header, .header-bar, .hud-panel, .hint-pill, #info-card, #info-modal,
        body > div.fixed:not(#hotspots-layer):not(#canvas-container) {
          display: none !important;
        }
        html, body { background: #071018 !important; }
        /* Several supplied pages reserve a full-screen minimum height. Inside
           the drawer that pushes the model below the visible crop. */
        #app, #canvas-container, #viewport {
          min-height: 0 !important;
          height: 100% !important;
        }
      `;
      doc.head.appendChild(style);
      iframe.contentWindow?.dispatchEvent(new Event("resize"));
    } catch {
      /* Cross-origin models are left untouched. */
    }
  };
  iframe.addEventListener("load", inject, { once: true });
  inject();
}

function osmLink(lm) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lm.lat)}&mlon=${encodeURIComponent(lm.lon)}#map=17/${encodeURIComponent(lm.lat)}/${encodeURIComponent(lm.lon)}`;
}

/* --------------------------------------------------------------- language */
function applyStatic() {
  $$("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    const value = t(key);
    if (value) el.textContent = value;
  });
  document.title = `${t("brand")} — ${t("tagline")}`;
  const brand = $("brandHome");
  if (brand) brand.setAttribute("aria-label", `${t("brand")} — ${t("tagline")}`);
  const drop = $("aiDrop");
  if (drop) drop.setAttribute("aria-label", t("aiBrowse"));
  const slider = $("yearSlider");
  if (slider) slider.setAttribute("aria-label", t("period"));
  const close = $("aiClose");
  if (close) close.setAttribute("aria-label", t("close"));
  const compareClose = $("compareClose");
  if (compareClose) compareClose.setAttribute("aria-label", t("close"));
  updateAINote();
}

function renderLangs() {
  const top = LANGS.map(
    (l) =>
      `<button type="button" class="lang-btn ${l.id === state.lang ? "active" : ""}" data-lang="${l.id}" aria-pressed="${l.id === state.lang}">${l.label}</button>`
  ).join("");
  const intro = LANGS.map(
    (l) =>
      `<button type="button" class="intro-lang ${l.id === state.lang ? "active" : ""}" data-lang="${l.id}" aria-pressed="${l.id === state.lang}">${esc(l.name)}</button>`
  ).join("");
  $("langs").innerHTML = top;
  $("introLangs").innerHTML = intro;
}

function changeLanguage(lang) {
  state.lang = setLang(lang);
  localStorage.setItem("serapis-lang", state.lang);
  applyStatic();
  renderLangs();
  renderEraChips();
  renderEraPanel();
  renderRail(true);
  refreshMapLanguage();
  updateWorldLabels();

  if (state.selected) openDetail(state.selected);
  if (state.compareOpen) renderCompare();
  if (state.aiData) {
    if (state.aiData.demo) {
      state.aiData = demoAIResult();
      setAIStatus(t("aiDemo"));
    }
    renderAIResult(state.aiData);
  }
  updateAINote();
}

/* ------------------------------------------------------------------- year */
function renderEraChips() {
  const data = getData();
  if (!data) return;
  $("eraChips").innerHTML = data.eras.map((era) => {
    const representative = era.year ?? (era.from + Math.round((era.to - era.from) / 2));
    return `<button type="button" class="era-chip" data-era="${escAttr(era.id)}" data-year="${representative}">${esc(tr(era.short))}</button>`;
  }).join("");
}

function renderEraPanel() {
  const data = getData();
  const era = eraForYear(state.year);
  if (!data || !era) return;

  $("eraName").textContent = tr(era.name);
  $("yearValue").textContent = String(Math.abs(state.year));
  $("yearSuffix").textContent = state.year < 0 ? t("bce") : t("ce");
  $("sliderStart").textContent = fmtYear(-305);
  $("sliderEnd").textContent = `${fmtYear(2026)} ${t("ce")}`;
  $("eraDesc").textContent = tr(era.desc);
  $("eraLife").textContent = tr(era.life);

  const slider = $("yearSlider");
  slider.value = String(state.year);
  const pct = ((state.year + 305) / (2026 + 305)) * 100;
  slider.style.setProperty("--p", `${pct}%`);

  $$(".era-chip").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.era === era.id);
    btn.setAttribute("aria-pressed", String(btn.dataset.era === era.id));
  });

  const n = visibleLandmarks(state.year).length;
  $("railCount").textContent = String(n);
  $("eraMeta").textContent = `${n} ${t("countLandmarks")} · ${eraPeople(era.id).length} ${t("countPeople")} · ${eraEvents(era.id).length} ${t("countEvents")}`;
  document.body.dataset.era = era.id;
}

function applyYear(year) {
  const next = Math.max(-305, Math.min(2026, Number(year)));
  state.year = next;
  setMapYear(next);
  world?.setYear(next);
  renderEraPanel();
  renderRail(true);

  if (state.selected) {
    const lm = byId(state.selected);
    if (lm && !isVisible(lm, next)) closeDetail();
  }
}

/* ------------------------------------------------------------------- rail */
function renderRail(force = false) {
  const list = visibleLandmarks(state.year).slice().sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from;
    return (b.priority || 0) - (a.priority || 0);
  });
  const sig = `${list.map((l) => l.id).join("|")}|${state.selected}|${state.lang}|${list.length}`;
  if (!force && sig === railSig) return;
  railSig = sig;

  $("railCount").textContent = String(list.length);
  const host = $("railList");
  if (!list.length) {
    host.innerHTML = `<div class="rail-empty">${esc(t("noResults"))}</div>`;
    return;
  }

  host.innerHTML = list.map((lm) => {
    const name = tr(lm.name);
    return `
      <button type="button" class="lm-card ${state.selected === lm.id ? "active" : ""}"
              data-id="${escAttr(lm.id)}" aria-pressed="${state.selected === lm.id}" title="${escAttr(name)}">
        <span class="lm-thumb" aria-hidden="true"><span>${esc(firstChar(name))}</span></span>
        <span class="lm-info">
          <span class="lm-name">${esc(name)}</span>
          <span class="lm-years">${esc(fmtPeriod(lm.from, lm.to))}</span>
        </span>
        <span class="lm-dot status-${escAttr(lm.status)}" aria-hidden="true"></span>
      </button>`;
  }).join("");
}

/* ----------------------------------------------------------------- detail */
function personHTML(person) {
  const name = tr(person.name);
  return `
    <div class="person">
      <span class="avatar">${esc(firstChar(name))}</span>
      <span>
        <span class="person-name">${esc(name)}</span>
        <span class="person-role">${esc(tr(person.role))}</span>
      </span>
    </div>`;
}

function eventHTML(ev) {
  return `
    <div class="event-row">
      <span class="event-year">${esc(fmtYear(ev.year))}</span>
      <span class="event-title">${esc(tr(ev.title))}</span>
    </div>`;
}

function tabButton(key, label) {
  return `<button type="button" class="tab ${state.tab === key ? "active" : ""}" data-tab="${key}" role="tab" aria-selected="${state.tab === key}">${esc(label)}</button>`;
}

function openDetail(id) {
  const lm = byId(id);
  if (!lm) return;
  state.selected = id;
  setMapSelected(id);

  const era = eraById(lm.era);
  const model = modelUrl(lm, state.lang);
  const features = (lm.features || []).map(
    (f) => `<span class="feature-chip">${esc(featureLabel(f))}</span>`
  ).join("");
  const wiki = wikiFor(lm);
  const detail = $("detail");

  detail.innerHTML = `
    <button type="button" class="icon-btn detail-close" id="detailClose" aria-label="${escAttr(t("close"))}">×</button>
    <div class="detail-scroll">
      <div class="detail-head">
        <div>
          <span class="detail-kicker">${esc(t("eraLabel"))} · ${esc(tr(era.name))}</span>
          <h2>${esc(tr(lm.name))}</h2>
          <p class="detail-sub">${esc(tr(lm.builder))}</p>
        </div>
      </div>

      <div class="detail-viewer" id="detailViewer">
        <div class="viewer-loading" id="viewerLoading">${esc(t("loadingModel"))}</div>
        <iframe src="${escAttr(model)}" title="${escAttr(tr(lm.name))} · ${escAttr(t("model3d"))}"
                loading="eager" allow="fullscreen" referrerpolicy="no-referrer"></iframe>
        <div class="viewer-overlay" aria-hidden="true"></div>
        <div class="viewer-tools">
          <button type="button" class="icon-btn" data-action="fullscreen" aria-label="${escAttr(t("openFullscreen"))}" title="${escAttr(t("openFullscreen"))}">⛶</button>
          <a class="icon-btn" href="${escAttr(model)}" target="_blank" rel="noopener" aria-label="${escAttr(t("openNew"))}" title="${escAttr(t("openNew"))}">↗</a>
        </div>
        <span class="viewer-badge">${esc(t("model3d"))}</span>
      </div>

      <div class="detail-meta">
        <span class="meta-chip">${esc(fmtPeriod(lm.from, lm.to))}</span>
        <span class="meta-chip status-${escAttr(lm.status)}">${esc(t(lm.status))}</span>
        <span class="meta-chip">${esc(tr(era.short))}</span>
        <span class="meta-chip">${esc(t("coordinates"))} <span dir="ltr">${Number(lm.lat).toFixed(4)}, ${Number(lm.lon).toFixed(4)}</span></span>
      </div>

      <div class="feature-chips">${features}</div>

      <div class="tabs" role="tablist">
        ${tabButton("story", t("story"))}
        ${tabButton("life", t("dailyLife"))}
        ${tabButton("people", t("peopleEvents"))}
      </div>

      <div class="tab-panel" id="tabPanel"></div>

      <div class="detail-actions">
        <button type="button" class="primary-btn" data-action="compare">${esc(t("openCompare"))}</button>
      </div>

      ${wiki ? `<a class="wiki-link" href="${escAttr(wiki)}" target="_blank" rel="noopener">${esc(t("openWiki"))} ↗</a>` : ""}
      <div class="detail-coords">
        <a href="${escAttr(osmLink(lm))}" target="_blank" rel="noopener">${esc(t("coordinates"))}</a>
        · ${esc(lm.coordsNote || t("sourceNote"))}
      </div>
    </div>`;

  detail.classList.add("open");
  detail.setAttribute("aria-hidden", "false");
  detail.scrollTop = 0;
  renderTab();

  const iframe = detail.querySelector("iframe");
  const loading = $("viewerLoading");
  if (iframe) {
    applyEmbedStyle(iframe);
    iframe.addEventListener("load", () => loading?.remove(), { once: true });
    setTimeout(() => loading?.remove(), 9000);
  }
  renderRail(true);
}

function renderTab() {
  const lm = byId(state.selected);
  const panel = $("tabPanel");
  if (!lm || !panel) return;
  const era = eraById(lm.era);

  $$("#detail .tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.tab);
    btn.setAttribute("aria-selected", String(btn.dataset.tab === state.tab));
  });

  if (state.tab === "life") {
    panel.innerHTML = `
      <p class="lead">${esc(tr(era.life))}</p>
      <p>${esc(tr(era.desc))}</p>
      <p><em>${esc(tr(era.tagline))}</em></p>`;
    return;
  }

  if (state.tab === "people") {
    const lmPeople = (lm.people || []).map(personById).filter(Boolean);
    const lmEvents = (lm.events || []).map(eventById).filter(Boolean);
    const people = lmPeople.length ? lmPeople : eraPeople(era.id).slice(0, 4);
    const events = lmEvents.length ? lmEvents : eraEvents(era.id).slice(0, 4);
    panel.innerHTML = `
      <div class="tab-section">
        <span class="tab-section-title">${esc(lmPeople.length ? t("peopleEvents") : t("eraPeople"))}</span>
        <div class="people-list">${people.length ? people.map(personHTML).join("") : `<p>${esc(t("noPeople"))}</p>`}</div>
      </div>
      <div class="tab-section">
        <span class="tab-section-title">${esc(lmEvents.length ? t("peopleEvents") : t("eraEvents"))}</span>
        <div class="events-list">${events.length ? events.map(eventHTML).join("") : `<p>${esc(t("noEvents"))}</p>`}</div>
      </div>`;
    return;
  }

  panel.innerHTML = `
    <p class="lead">${esc(tr(lm.story))}</p>
    <div class="fact-grid">
      <div class="fact"><dt>${esc(t("builtBy"))}</dt><dd>${esc(tr(lm.builder))}</dd></div>
      <div class="fact"><dt>${esc(t("period"))}</dt><dd>${esc(fmtPeriod(lm.from, lm.to))}</dd></div>
      <div class="fact"><dt>${esc(t("eraLabel"))}</dt><dd>${esc(tr(era.name))}</dd></div>
      <div class="fact"><dt>${esc(t("status"))}</dt><dd>${esc(t(lm.status))}</dd></div>
    </div>
    <p class="detail-sub">${esc(t("sourceNote"))}</p>`;
}

function closeDetail() {
  const detail = $("detail");
  if (!detail) return;
  detail.classList.remove("open");
  detail.setAttribute("aria-hidden", "true");
  state.selected = null;
  setMapSelected(null);
  world?.clearFocus();
  renderRail(true);
  setTimeout(() => {
    if (!detail.classList.contains("open")) detail.innerHTML = "";
  }, 500);
}

function selectLandmark(id) {
  const lm = byId(id);
  if (!lm) return;
  if (!isVisible(lm, state.year)) applyYear(yearForLandmark(lm));
  state.selected = id;
  state.tab = "story";
  setMapSelected(id);
  if (state.view === "3d" && world) world.focus(id);
  else focusLandmark(lm);
  openDetail(id);
  renderRail(true);
}

/* ---------------------------------------------------------------- compare */
function optionsFor(selectedId) {
  const data = getData();
  if (!data) return "";
  return data.eras.map((era) => {
    const items = data.landmarks.filter((l) => l.era === era.id);
    if (!items.length) return "";
    return `<optgroup label="${escAttr(tr(era.name))}">${items.map(
      (l) => `<option value="${escAttr(l.id)}" ${l.id === selectedId ? "selected" : ""}>${esc(tr(l.name))}</option>`
    ).join("")}</optgroup>`;
  }).join("");
}

function pairLabel(pair) {
  const a = byId(pair.a);
  const b = byId(pair.b);
  return `${tr(a.name)} ↔ ${tr(b.name)}`;
}

function renderPairChips() {
  const data = getData();
  if (!data) return;
  const activeKey = state.compare.join("|");
  $("pairChips").innerHTML = data.pairs.map((pair) => {
    const key = `${pair.a}|${pair.b}`;
    return `<button type="button" class="pair-chip ${key === activeKey ? "active" : ""}" data-a="${escAttr(pair.a)}" data-b="${escAttr(pair.b)}">${esc(pairLabel(pair))}</button>`;
  }).join("");
}

function slotPeople(lm, era) {
  const people = (lm.people || []).map(personById).filter(Boolean);
  const list = people.length ? people : eraPeople(era.id).slice(0, 4);
  return list.map((p) => tr(p.name)).join(" · ");
}

function slotEvents(lm, era) {
  const events = (lm.events || []).map(eventById).filter(Boolean);
  const list = events.length ? events : eraEvents(era.id).slice(0, 3);
  return list.map((e) => `${fmtYear(e.year)} — ${tr(e.title)}`).join(" · ");
}

function renderSlot(i) {
  const lm = byId(state.compare[i]);
  if (!lm) return;
  const era = eraById(lm.era);
  const model = modelUrl(lm, state.lang);
  const viewer = $(`compareViewer${i === 0 ? "A" : "B"}`);
  const facts = $(`compareFacts${i === 0 ? "A" : "B"}`);
  const eraLabel = $(`compareEra${i === 0 ? "A" : "B"}`);

  if (eraLabel) eraLabel.textContent = tr(era.name);
  if (viewer) {
    viewer.innerHTML = `
      <div class="viewer-loading">${esc(t("loadingModel"))}</div>
      <iframe src="${escAttr(model)}" title="${escAttr(tr(lm.name))} · ${escAttr(t("model3d"))}"
              loading="lazy" allow="fullscreen" referrerpolicy="no-referrer"></iframe>`;
    const iframe = viewer.querySelector("iframe");
    const loading = viewer.querySelector(".viewer-loading");
    if (iframe) {
      applyEmbedStyle(iframe);
      iframe.addEventListener("load", () => loading?.remove(), { once: true });
      setTimeout(() => loading?.remove(), 9000);
    }
  }

  if (facts) {
    const people = slotPeople(lm, era);
    const events = slotEvents(lm, era);
    const features = (lm.features || []).map((f) => `<span class="slot-chip">${esc(featureLabel(f))}</span>`).join("");
    facts.innerHTML = `
      <span class="slot-era">${esc(tr(era.name))} · ${esc(fmtPeriod(lm.from, lm.to))}</span>
      <h3>${esc(tr(lm.name))}</h3>
      <p class="slot-story">${esc(tr(lm.story))}</p>
      <div class="slot-chips">
        <span class="slot-chip status-${escAttr(lm.status)}">${esc(t(lm.status))}</span>
        ${features}
      </div>
      <div class="slot-people">
        <strong>${esc(t("peopleEvents"))}</strong><br>
        ${esc(people || t("noPeople"))}
        ${events ? `<br>${esc(events)}` : ""}
      </div>`;
  }
}

function renderCompare() {
  const first = byId(state.compare[0]);
  const second = byId(state.compare[1]);
  if (!first || !second) return;

  $("compareA").innerHTML = optionsFor(state.compare[0]);
  $("compareB").innerHTML = optionsFor(state.compare[1]);
  $("compareA").value = state.compare[0];
  $("compareB").value = state.compare[1];
  renderPairChips();
  renderSlot(0);
  renderSlot(1);
}

function openCompare(a, b) {
  let first = byId(a) ? a : state.selected || "pharos";
  let second = byId(b) ? b : (byId(first)?.pair || "qaitbay");
  if (first === second) {
    const alt = getData()?.landmarks.find((l) => l.id !== first);
    second = alt?.id || "qaitbay";
  }
  state.compare = [first, second];
  state.compareOpen = true;
  const modal = $("compareModal");
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  renderCompare();
  setTimeout(() => $("compareClose")?.focus(), 80);
}

function closeCompare() {
  const modal = $("compareModal");
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  state.compareOpen = false;
}

/* --------------------------------------------------------------------- AI */
function updateAINote() {
  const note = $("aiNote");
  if (!note) return;
  note.textContent = state.aiEnabled
    ? `${t("aiPowered")}${state.aiModel ? ` · ${state.aiModel}` : ""}`
    : t("aiDisabled");
  note.style.color = state.aiEnabled ? "" : "#d6a68e";
}

async function loadConfig() {
  try {
    const res = await fetch("/api/config", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const cfg = await res.json();
    state.aiEnabled = Boolean(cfg.ai_enabled);
    state.aiModel = cfg.model || "";
  } catch {
    state.aiEnabled = false;
    state.aiModel = "";
  }
  updateAINote();
}

function setAIStatus(message, kind = "") {
  const el = $("aiStatus");
  if (!el) return;
  el.textContent = message;
  el.className = `ai-status${kind ? ` ${kind}` : ""}`;
}

function resetAI(keepStatus = false) {
  if (state.aiPreviewUrl) URL.revokeObjectURL(state.aiPreviewUrl);
  state.aiPreviewUrl = null;
  state.aiFile = null;
  state.aiSample = false;
  state.aiData = null;
  state.aiBusy = false;
  const preview = $("aiPreview");
  if (preview) {
    preview.src = "";
    preview.classList.remove("show");
  }
  const drop = $("aiDrop");
  if (drop) drop.classList.remove("has-image", "dragover");
  const input = $("aiFile");
  if (input) input.value = "";
  const result = $("aiResult");
  if (result) {
    result.classList.remove("show");
    result.innerHTML = "";
  }
  const run = $("aiRun");
  if (run) run.disabled = true;
  if (!keepStatus) setAIStatus("");
}

function setAIFile(file, isSample = false) {
  if (!file) return;
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (file.type && !allowed.includes(file.type)) {
    setAIStatus(t("aiBadType"), "error");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    setAIStatus(t("aiFileTooLarge"), "error");
    return;
  }

  if (state.aiPreviewUrl) URL.revokeObjectURL(state.aiPreviewUrl);
  state.aiFile = file;
  state.aiSample = isSample;
  state.aiData = null;
  state.aiPreviewUrl = URL.createObjectURL(file);

  const preview = $("aiPreview");
  if (preview) {
    preview.src = state.aiPreviewUrl;
    preview.alt = file.name || "photo";
    preview.classList.add("show");
  }
  const drop = $("aiDrop");
  if (drop) drop.classList.add("has-image");
  const run = $("aiRun");
  if (run) run.disabled = false;
  const result = $("aiResult");
  if (result) {
    result.classList.remove("show");
    result.innerHTML = "";
  }
  setAIStatus(file.name || "", "");
}

async function loadSamplePhoto() {
  try {
    setAIStatus(t("loading"), "busy");
    const res = await fetch("assets/samples/qaitbay.jpg", { cache: "force-cache" });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const file = new File([blob], "qaitbay.jpg", { type: blob.type || "image/jpeg" });
    setAIFile(file, true);
  } catch {
    setAIStatus(t("aiError"), "error");
  }
}

function demoAIResult() {
  const lm = byId("qaitbay");
  const era = eraById(lm.era);
  const people = slotPeople(lm, era);
  const events = slotEvents(lm, era);
  return {
    matched: true,
    landmark_id: lm.id,
    confidence: 0.94,
    reason: (() => {
      const first = tr(lm.story).split(". ")[0];
      return /[.!?]$/.test(first) ? first : `${first}.`;
    })(),
    demo: true,
    analysis: {
      summary: tr(lm.story),
      daily_life: tr(era.life),
      people_events: `${people}${events ? ` — ${events}` : ""}`,
    },
  };
}

async function runAI() {
  if (!state.aiFile || state.aiBusy) return;
  state.aiBusy = true;
  const run = $("aiRun");
  if (run) run.disabled = true;
  const result = $("aiResult");
  if (result) {
    result.classList.remove("show");
    result.innerHTML = "";
  }

  // The bundled sample can demonstrate the result UI without a key, clearly
  // labelled as a demo. Live photos always require the server-side Gemini key.
  if (!state.aiEnabled && state.aiSample) {
    setAIStatus(t("aiAnalyzing"), "busy");
    setTimeout(() => {
      state.aiBusy = false;
      if (run) run.disabled = false;
      const data = demoAIResult();
      state.aiData = data;
      setAIStatus(t("aiDemo"));
      renderAIResult(data);
    }, 650);
    return;
  }

  if (!state.aiEnabled) {
    state.aiBusy = false;
    if (run) run.disabled = false;
    setAIStatus(t("aiDisabled"), "error");
    return;
  }

  setAIStatus(t("aiAnalyzing"), "busy");
  const form = new FormData();
  form.append("file", state.aiFile, state.aiFile.name || "photo.jpg");
  form.append("lang", state.lang);

  try {
    const res = await fetch("/api/identify", { method: "POST", body: form });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 503) {
      setAIStatus(t("aiDisabled"), "error");
      return;
    }
    if (!res.ok) {
      setAIStatus(payload.detail || t("aiError"), "error");
      return;
    }
    if (!payload.matched) {
      setAIStatus(`${t("aiUnknown")} — ${t("aiUnknownBody")}`, "error");
      return;
    }
    state.aiData = payload;
    setAIStatus(t("aiResult"));
    renderAIResult(payload);
  } catch {
    setAIStatus(t("aiError"), "error");
  } finally {
    state.aiBusy = false;
    if (run) run.disabled = !state.aiFile;
  }
}

function renderAIResult(data) {
  const lm = byId(data?.landmark_id || data?.landmark?.id);
  const host = $("aiResult");
  if (!lm || !host) {
    setAIStatus(t("aiUnknown"), "error");
    return;
  }
  const era = eraById(lm.era);
  const confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0));
  const pct = Math.round(confidence * 100);
  const analysis = data.analysis || {};
  const summary = analysis.summary || tr(lm.story);
  const daily = analysis.daily_life || tr(era.life);
  const peopleEvents = analysis.people_events || `${slotPeople(lm, era)}${slotEvents(lm, era) ? ` — ${slotEvents(lm, era)}` : ""}`;
  const reason = data.reason || "";

  host.innerHTML = `
    <div class="ai-result-head">
      <div>
        <span class="ai-result-era">${esc(tr(era.name))} · ${esc(t(lm.status))}</span>
        <div class="ai-result-name">${esc(tr(lm.name))}</div>
      </div>
      <div class="ai-confidence">
        <strong>${pct}%</strong>
        <span>${esc(t("aiConfidence"))}</span>
      </div>
    </div>
    <div class="ai-bar"><i style="width:${pct}%"></i></div>
    ${data.demo ? `<span class="ai-demo">${esc(t("aiDemo"))}</span>` : ""}
    ${reason ? `<p><strong>${esc(t("aiReason"))}:</strong> ${esc(reason)}</p>` : ""}
    <p>${esc(summary)}</p>
    <p><strong>${esc(t("dailyLife"))}:</strong> ${esc(daily)}</p>
    <p><strong>${esc(t("peopleEvents"))}:</strong> ${esc(peopleEvents)}</p>
    <div class="detail-actions">
      <button type="button" class="primary-btn" data-ai-action="open">${esc(t("aiOpen"))}</button>
      <button type="button" class="ghost-btn" data-ai-action="compare">${esc(t("aiCompare"))}</button>
    </div>
    ${data.demo ? `<div class="ai-note">${esc(t("aiDemoNote"))}</div>` : ""}`;
  host.classList.add("show");
  setTimeout(() => host.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
}

function openAI() {
  const modal = $("aiModal");
  if (!modal) return;
  state.aiOpen = true;
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  updateAINote();
  if (!state.aiFile) setAIStatus("");
  setTimeout(() => $("aiClose")?.focus(), 80);
}

function closeAI() {
  const modal = $("aiModal");
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  state.aiOpen = false;
}

/* ------------------------------------------------------------------- bind */
function bind() {
  $("yearSlider").addEventListener("input", (e) => applyYear(Number(e.target.value)));

  $("eraChips").addEventListener("click", (e) => {
    const btn = e.target.closest(".era-chip");
    if (!btn) return;
    applyYear(Number(btn.dataset.year));
  });

  $("railList").addEventListener("click", (e) => {
    const card = e.target.closest(".lm-card");
    if (card) selectLandmark(card.dataset.id);
  });

  $("detail").addEventListener("click", (e) => {
    if (e.target.closest("#detailClose")) return closeDetail();
    const tab = e.target.closest(".tab");
    if (tab) {
      state.tab = tab.dataset.tab;
      renderTab();
      return;
    }
    if (e.target.closest('[data-action="compare"]')) {
      openCompare(state.selected, null);
      return;
    }
    if (e.target.closest('[data-action="fullscreen"]')) {
      const lm = byId(state.selected);
      if (lm) window.open(modelUrl(lm, state.lang), "_blank", "noopener");
    }
  });

  $("compareBtn").addEventListener("click", () => openCompare(state.selected, null));
  $("compareClose").addEventListener("click", closeCompare);
  $("compareDone").addEventListener("click", closeCompare);
  $("compareModal").addEventListener("click", (e) => {
    if (e.target === $("compareModal")) closeCompare();
  });

  $("compareA").addEventListener("change", (e) => {
    state.compare[0] = e.target.value;
    renderSlot(0);
    renderPairChips();
  });
  $("compareB").addEventListener("change", (e) => {
    state.compare[1] = e.target.value;
    renderSlot(1);
    renderPairChips();
  });
  $("compareSwap").addEventListener("click", () => {
    state.compare.reverse();
    $("compareA").value = state.compare[0];
    $("compareB").value = state.compare[1];
    renderSlot(0);
    renderSlot(1);
    renderPairChips();
  });
  $("pairChips").addEventListener("click", (e) => {
    const chip = e.target.closest(".pair-chip");
    if (!chip) return;
    state.compare = [chip.dataset.a, chip.dataset.b];
    $("compareA").value = state.compare[0];
    $("compareB").value = state.compare[1];
    renderSlot(0);
    renderSlot(1);
    renderPairChips();
  });

  $("langs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lang]");
    if (btn) changeLanguage(btn.dataset.lang);
  });
  $("introLangs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lang]");
    if (btn) changeLanguage(btn.dataset.lang);
  });

  $("introEnter").addEventListener("click", () => {
    $("intro").classList.add("gone");
    invalidateMapSize();
    setTimeout(() => world?.resize(), 120);
  });

  $("brandHome").addEventListener("click", () => {
    closeDetail();
    resetMapView();
  });

  $("resetMap").addEventListener("click", resetMapView);

  $("viewSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) setView(btn.dataset.view);
  });

  $("basemapSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-basemap]");
    if (btn) setBaseLayer(btn.dataset.basemap);
  });

  // AI dialog
  $("aiBtn").addEventListener("click", openAI);
  $("aiClose").addEventListener("click", closeAI);
  $("aiModal").addEventListener("click", (e) => {
    if (e.target === $("aiModal")) closeAI();
  });

  const fileInput = $("aiFile");
  const drop = $("aiDrop");
  const browse = $("aiBrowse");
  const sample = $("aiSample");

  if (browse) {
    browse.addEventListener("click", (e) => {
      e.stopPropagation();
      fileInput.click();
    });
  }
  if (sample) {
    sample.addEventListener("click", (e) => {
      e.stopPropagation();
      loadSamplePhoto();
    });
  }
  if (drop) {
    drop.addEventListener("click", (e) => {
      if (e.target.closest("button, a, input")) return;
      fileInput.click();
    });
    drop.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.target.closest("button, a, input")) {
        e.preventDefault();
        fileInput.click();
      }
    });
    ["dragenter", "dragover"].forEach((name) => {
      drop.addEventListener(name, (e) => {
        e.preventDefault();
        drop.classList.add("dragover");
      });
    });
    ["dragleave", "dragend"].forEach((name) => {
      drop.addEventListener(name, () => drop.classList.remove("dragover"));
    });
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file) setAIFile(file);
    });
  }
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) setAIFile(file);
  });

  $("aiRun").addEventListener("click", runAI);
  $("aiResult").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ai-action]");
    if (!btn) return;
    const id = state.aiData?.landmark_id || state.aiData?.landmark?.id;
    if (!id) return;
    if (btn.dataset.aiAction === "open") {
      closeAI();
      selectLandmark(id);
    } else if (btn.dataset.aiAction === "compare") {
      closeAI();
      openCompare(id, byId(id)?.pair);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (state.aiOpen) closeAI();
    else if (state.compareOpen) closeCompare();
    else if (state.selected) closeDetail();
  });

  window.addEventListener("resize", () => {
    invalidateMapSize();
    world?.resize();
  });
}

/* ------------------------------------------------------------------- init */
async function init() {
  try {
    await loadData();
    state.lang = setLang(state.lang);
    applyStatic();
    renderLangs();
    renderEraChips();
    renderEraPanel();

    createMap("map", {
      onSelect: selectLandmark,
      onMapClick: () => {
        if (state.selected) closeDetail();
      },
    });

    try {
      ({ createWorld } = await import("./world.js"));
      world = createWorld($("world"), worldLandmarks(), { onSelect: selectLandmark });
      updateWorldLabels();
    } catch (err) {
      console.warn("3D map unavailable, using the real map.", err);
      state.view = "map";
    }

    applyYear(-250);
    setView(state.view);
    renderRail(true);
    bind();
    loadConfig();

    $("loader").classList.add("gone");
    setTimeout(() => invalidateMapSize(), 120);

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        refreshMapLanguage();
        updateWorldLabels();
        invalidateMapSize();
        world?.resize();
      });
    }
  } catch (err) {
    console.error(err);
    const loader = $("loader");
    if (loader) {
      loader.innerHTML = `<div style="max-width:560px;padding:24px;text-align:center;line-height:1.7;text-transform:none;letter-spacing:0">${esc(err.message || "Could not load the city.")}<br><small style="color:#8fa1ae">Run the FastAPI server from the project folder: <code>uvicorn app.main:app --reload</code></small></div>`;
    }
  }
}

init();
