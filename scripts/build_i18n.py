"""Build web/js/i18n.js from the editable UI strings in data/curated/i18n.json."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "curated" / "i18n.json"
OUT = ROOT / "web" / "js" / "i18n.js"

LANGS = [
    {"id": "en", "label": "EN", "name": "English"},
    {"id": "ar", "label": "AR", "name": "العربية"},
    {"id": "fr", "label": "FR", "name": "Français"},
    {"id": "de", "label": "DE", "name": "Deutsch"},
]


def main() -> None:
    strings = json.loads(SOURCE.read_text(encoding="utf-8"))
    missing = [lang for lang in ("en", "ar", "fr", "de") if lang not in strings]
    if missing:
        raise SystemExit(f"Missing languages: {missing}")

    template = """/* Serapis i18n — English is the source of truth and the fallback. */
export const LANGS = %s;

export const STRINGS = %s;

let current = "en";

export function setLang(lang) {
  current = STRINGS[lang] ? lang : "en";
  document.documentElement.lang = current;
  document.documentElement.dir = current === "ar" ? "rtl" : "ltr";
  document.body.classList.toggle("is-rtl", current === "ar");
  return current;
}

export function getLang() { return current; }

export function t(key) {
  return (STRINGS[current] && STRINGS[current][key]) || STRINGS.en[key] || key;
}

export function tr(obj) {
  if (obj == null) return "";
  if (typeof obj === "string") return obj;
  return obj[current] || obj.en || Object.values(obj)[0] || "";
}

export function fmtYear(year) {
  if (year == null) return "";
  if (year < 0) return `${Math.abs(year)} ${t("bce")}`;
  return `${year}`;
}

export function fmtPeriod(from, to) {
  return `${fmtYear(from)} — ${to == null ? t("present") : fmtYear(to)}`;
}
""" % (
        json.dumps(LANGS, ensure_ascii=False, indent=2),
        json.dumps(strings, ensure_ascii=False, indent=2),
    )

    OUT.write_text(template, encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")
    for lang in ("en", "ar", "fr", "de"):
        print(f"  {lang}: {len(strings[lang])} strings")


if __name__ == "__main__":
    main()
