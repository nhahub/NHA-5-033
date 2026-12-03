/* Serapis data access layer.
   The gold dataset is produced by scripts/build_dataset.py and served from
   web/data/landmarks.json. Keeping it as data (not hard-coded JS) means the
   same file can feed the map, the AI index and the documentation. */

const DATA_URL = new URL("../data/landmarks.json", import.meta.url);
let cache = null;

export async function loadData() {
  if (cache) return cache;
  const res = await fetch(DATA_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Could not load landmarks.json (${res.status})`);
  cache = await res.json();
  return cache;
}

export function getData() {
  return cache;
}

export function byId(id) {
  return cache?.landmarks.find((l) => l.id === id) || null;
}

export function personById(id) {
  return cache?.people.find((p) => p.id === id) || null;
}

export function eventById(id) {
  return cache?.events.find((e) => e.id === id) || null;
}

export function eraById(id) {
  return cache?.eras.find((e) => e.id === id) || null;
}

export function eraForYear(year) {
  const eras = cache?.eras || [];
  if (!eras.length) return null;
  if (year < eras[0].from) return eras[0];
  for (let i = eras.length - 1; i >= 0; i -= 1) {
    if (year >= eras[i].from) return eras[i];
  }
  return eras[0];
}

export function isVisible(lm, year) {
  return lm.from <= year && (lm.to === null || lm.to === undefined || year <= lm.to);
}

export function visibleLandmarks(year) {
  return (cache?.landmarks || [])
    .filter((l) => isVisible(l, year))
    .sort((a, b) => (a.from - b.from) || (b.priority || 0) - (a.priority || 0));
}

export function eraPeople(eraId) {
  return (cache?.people || []).filter((p) => p.era === eraId);
}

export function eraEvents(eraId) {
  return (cache?.events || []).filter((e) => e.era === eraId);
}

export function pairFor(lm) {
  if (!lm?.pair) return null;
  return byId(lm.pair);
}

export function aiCandidates() {
  return (cache?.landmarks || []).filter((l) => l.ai);
}

export function modelUrl(lm, lang = "en") {
  if (!lm?.model) return "";
  if (lm.modelType === "procedural") {
    const kind = lm.model.replace("procedural:", "");
    return `models/procedural.html?kind=${encodeURIComponent(kind)}&lang=${encodeURIComponent(lang)}`;
  }
  return lm.model;
}
