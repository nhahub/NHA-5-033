/* Leaflet map for Serapis.
   Real WGS84 coordinates, era filtering, custom markers and collision-aware
   labels. The map is intentionally a real map of Alexandria, not a diorama. */

import { visibleLandmarks } from "./data.js";
import { t, tr, getLang } from "./i18n.js";

const ALEXANDRIA = [31.2001, 29.9187];
const MAX_BOUNDS = [
  [31.095, 29.735],
  [31.335, 30.115],
];

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";

// Esri's public canvas services do not need an API key and keep the map
// legible behind the dark UI. A separate reference layer adds street names.
const BASEMAPS = {
  dark: {
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    reference: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    referenceMaxZoom: 14,
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors',
    maxZoom: 18,
    maxNativeZoom: 16,
  },
  streets: {
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    reference: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
  },
};

let map = null;
let markerLayer = null;
let tileLayer = null;
let referenceLayer = null;
let currentBase = localStorage.getItem("serapis-base") || "dark";
let currentYear = -250;
let activeId = null;
let onSelect = null;
let labelFrame = 0;
const markers = new Map();

function baseLabel(key) {
  return key === "satellite" ? t("satellite") : key === "streets" ? t("streets") : t("map");
}

function makeMarkerHtml(lm) {
  const name = tr(lm.name);
  const status = lm.status || "extant";
  const era = lm.era || "ptolemaic";
  return `
    <div class="serapis-marker status-${status} era-${era} ${lm.id === activeId ? "is-active" : ""}"
         data-id="${lm.id}" role="button" tabindex="0"
         aria-label="${escapeAttr(name)}">
      <span class="marker-halo" aria-hidden="true"></span>
      <span class="marker-dot" aria-hidden="true"></span>
      <span class="marker-label">
        <span class="marker-name">${escapeHtml(name)}</span>
        <span class="marker-meta">${lm.status === "lost" ? t("lost") : lm.status === "submerged" ? t("submerged") : t("extant")}</span>
      </span>
    </div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/`/g, "&#96;");
}

function createMarker(lm) {
  const icon = L.divIcon({
    className: "serapis-marker-wrap",
    html: makeMarkerHtml(lm),
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  const marker = L.marker([Number(lm.lat), Number(lm.lon)], {
    icon,
    riseOnHover: true,
    keyboard: false,
    title: tr(lm.name),
    alt: tr(lm.name),
    zIndexOffset: (lm.priority || 1) * 100,
  });
  marker.on("click", () => {
    if (onSelect) onSelect(lm.id);
  });
  marker.on("add", () => {
    const el = marker.getElement();
    if (!el) return;
    const target = el.querySelector(".serapis-marker");
    if (!target) return;
    target.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        if (onSelect) onSelect(lm.id);
      }
    });
  });
  return marker;
}

function rebuildMarkers() {
  if (!map) return;
  markerLayer.clearLayers();
  markers.clear();
  const list = visibleLandmarks(currentYear);
  list.forEach((lm) => {
    const marker = createMarker(lm);
    markerLayer.addLayer(marker);
    markers.set(lm.id, { marker, lm });
  });
  scheduleLabelLayout();
}

function measurePanels() {
  return Array.from(document.querySelectorAll(".panel"))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
}

function hideLabel(label) {
  label.style.visibility = "hidden";
}

function layoutLabels() {
  labelFrame = 0;
  if (!map) return;
  const panels = measurePanels();
  const placed = [];
  const list = Array.from(markers.values()).sort((a, b) => {
    if (a.lm.id === activeId) return -1;
    if (b.lm.id === activeId) return 1;
    return (b.lm.priority || 0) - (a.lm.priority || 0);
  });

  list.forEach(({ marker, lm }) => {
    const el = marker.getElement();
    const label = el?.querySelector(".marker-label");
    if (!label) return;
    label.style.visibility = "hidden";
    const r = label.getBoundingClientRect();
    if (!r.width || !r.height) return;

    const underPanel = panels.some(
      (p) => !(r.right < p.left || p.right < r.left || r.bottom < p.top || p.bottom < r.top)
    );
    const atEdge = r.left < 2 || r.right > window.innerWidth - 2;
    const hidden = underPanel || atEdge;
    if (!hidden) {
      const overlaps = placed.some(
        (p) => !(r.right < p.left || p.right < r.left || r.bottom < p.top || p.bottom < r.top)
      );
      if (!overlaps) {
        label.style.visibility = "visible";
        placed.push(r);
      }
    }
    if (hidden) hideLabel(label);
  });
}

function scheduleLabelLayout() {
  if (labelFrame) return;
  labelFrame = requestAnimationFrame(layoutLabels);
}

function createBaseLayer(name) {
  const spec = BASEMAPS[name] || BASEMAPS.dark;
  const group = L.layerGroup();
  L.tileLayer(spec.url, {
    attribution: spec.attribution,
    maxZoom: spec.maxZoom,
    maxNativeZoom: spec.maxNativeZoom || spec.maxZoom,
    crossOrigin: true,
  }).addTo(group);
  referenceLayer = null;
  if (spec.reference) {
    referenceLayer = L.tileLayer(spec.reference, {
      maxZoom: spec.maxZoom,
      maxNativeZoom: spec.maxNativeZoom || spec.maxZoom,
      crossOrigin: true,
      opacity: 0.85,
    });
    referenceLayer._serapisMaxZoom = spec.referenceMaxZoom || spec.maxZoom;
    referenceLayer.addTo(group);
  }
  return group;
}

function updateReferenceVisibility() {
  if (!map || !referenceLayer) return;
  const max = referenceLayer._serapisMaxZoom || 99;
  if (map.getZoom() > max) {
    if (map.hasLayer(referenceLayer)) map.removeLayer(referenceLayer);
  } else if (!map.hasLayer(referenceLayer)) {
    referenceLayer.addTo(map);
  }
}

export function createMap(container, opts = {}) {
  onSelect = opts.onSelect || null;
  map = L.map(container, {
    center: ALEXANDRIA,
    zoom: 13,
    minZoom: 11,
    maxZoom: 18,
    maxBounds: MAX_BOUNDS,
    maxBoundsViscosity: 0.55,
    zoomControl: false,
    attributionControl: false,
    preferCanvas: true,
  });

  L.control
    .attribution({ position: "bottomright", prefix: false })
    .addTo(map);
  L.control.scale({ position: "bottomleft", imperial: false, maxWidth: 90 }).addTo(map);

  tileLayer = createBaseLayer(currentBase).addTo(map);

  markerLayer = L.layerGroup().addTo(map);
  map.on("moveend zoomend resize", scheduleLabelLayout);
  map.on("zoomend", updateReferenceVisibility);
  map.on("click", () => {
    if (opts.onMapClick) opts.onMapClick();
  });

  rebuildMarkers();
  updateReferenceVisibility();
  return map;
}

export function setYear(year) {
  currentYear = Number(year);
  rebuildMarkers();
}

export function setSelected(id) {
  activeId = id || null;
  document.querySelectorAll(".serapis-marker").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.id === activeId);
  });
  scheduleLabelLayout();
}

export function focusLandmark(lm, zoom = 15) {
  if (!map || !lm) return;
  const isMobile = window.matchMedia("(max-width: 760px)").matches;
  const targetZoom = Math.max(map.getZoom(), zoom);
  if (isMobile) {
    map.flyTo([Number(lm.lat), Number(lm.lon)], targetZoom, { duration: 0.85 });
    return;
  }
  // Leave room for the rail and detail drawer.
  const offsetX = window.innerWidth > 1100 ? 120 : 40;
  const point = map.project([Number(lm.lat), Number(lm.lon)], targetZoom);
  point.x += offsetX;
  const target = map.unproject(point, targetZoom);
  map.flyTo(target, targetZoom, { duration: 0.85 });
}

export function resetView() {
  if (!map) return;
  map.flyTo(ALEXANDRIA, 13, { duration: 0.8 });
}

export function setBaseLayer(name) {
  if (!map || !BASEMAPS[name]) return;
  currentBase = name;
  localStorage.setItem("serapis-base", name);
  if (tileLayer) map.removeLayer(tileLayer);
  tileLayer = createBaseLayer(name).addTo(map);
  tileLayer.eachLayer((layer) => {
    if (layer !== referenceLayer && typeof layer.bringToBack === "function") layer.bringToBack();
  });
  updateReferenceVisibility();
  document.querySelectorAll("[data-basemap]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.basemap === name);
    btn.setAttribute("aria-pressed", String(btn.dataset.basemap === name));
  });
}

export function getBaseLayer() {
  return currentBase;
}

export function refreshMapLanguage() {
  rebuildMarkers();
}

export function invalidateMapSize() {
  if (map) setTimeout(() => map.invalidateSize({ animate: false }), 80);
}

export function getMap() {
  return map;
}
