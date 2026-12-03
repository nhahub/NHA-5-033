"""Build the editable Serapis PowerPoint deck.

Run from the project root:
    python scripts/build_presentation.py
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "assets" / "screenshots"
OUT = ROOT / "presentation" / "serapis.pptx"
MAP_IMAGE = ROOT / "presentation" / "map-hero.png"
if not MAP_IMAGE.exists():
    MAP_IMAGE = SHOTS / "02-map.png"

BG = RGBColor(7, 16, 24)
PANEL = RGBColor(10, 26, 38)
PANEL_2 = RGBColor(12, 32, 45)
GOLD = RGBColor(216, 178, 106)
GOLD_DIM = RGBColor(122, 96, 48)
GOLD_LIGHT = RGBColor(245, 234, 214)
CREAM = RGBColor(236, 239, 235)
MUTED = RGBColor(143, 163, 174)
TEAL = RGBColor(86, 146, 176)
RED = RGBColor(196, 112, 94)
GREEN = RGBColor(104, 156, 126)

TITLE_FONT = "Georgia"
BODY_FONT = "Segoe UI"

W = 13.333
H = 7.5


def load_stats() -> dict:
    return json.loads((ROOT / "data" / "gold" / "stats.json").read_text(encoding="utf-8"))


def load_data() -> dict:
    return json.loads((ROOT / "web" / "data" / "landmarks.json").read_text(encoding="utf-8"))


def bg(slide) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = BG


def add_rect(slide, x, y, w, h, fill=PANEL, line=GOLD_DIM, radius=True, line_w=0.8):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE
    shape = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if radius:
        try:
            shape.adjustments[0] = 0.055
        except Exception:
            pass
    if fill is None:
        shape.fill.background()
    else:
        shape.fill.solid()
        shape.fill.fore_color.rgb = fill
    if line is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line
        shape.line.width = Pt(line_w)
    shape.shadow.inherit = False
    return shape


def add_text(
    slide,
    x,
    y,
    w,
    h,
    text,
    size=16,
    color=CREAM,
    bold=False,
    font=BODY_FONT,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing=1.0,
    space_after=2,
):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    tf.vertical_anchor = valign
    lines = text.split("\n") if isinstance(text, str) else text
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        p.space_after = Pt(space_after)
        run = p.add_run()
        run.text = line if line else " "
        run.font.name = font
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.color.rgb = color
    return box


def add_image_cover(slide, path: Path, x, y, w, h):
    with Image.open(path) as im:
        iw, ih = im.size
    target = w / h
    source = iw / ih
    pic = slide.shapes.add_picture(str(path), Inches(x), Inches(y), Inches(w), Inches(h))
    if source > target:
        crop = (1 - target / source) / 2
        pic.crop_left = crop
        pic.crop_right = crop
    elif source < target:
        crop = (1 - source / target) / 2
        pic.crop_top = crop
        pic.crop_bottom = crop
    return pic


def add_image_fit(slide, path: Path, x, y, w, h, frame=True):
    with Image.open(path) as im:
        iw, ih = im.size
    scale = min(w / iw, h / ih)
    nw, nh = iw * scale, ih * scale
    left = x + (w - nw) / 2
    top = y + (h - nh) / 2
    if frame:
        add_rect(slide, left - 0.035, top - 0.035, nw + 0.07, nh + 0.07, fill=None, line=GOLD_DIM, line_w=0.7)
    pic = slide.shapes.add_picture(str(path), Inches(left), Inches(top), Inches(nw), Inches(nh))
    return pic, left, top, nw, nh


def eyebrow(slide, text, x=0.82, y=0.48):
    add_text(slide, x, y, 8.0, 0.25, text.upper(), 9.5, GOLD, True, BODY_FONT)


def slide_title(slide, title, subtitle=None, x=0.82, y=0.75, size=34):
    add_text(slide, x, y, 11.6, 0.7, title, size, GOLD_LIGHT, False, TITLE_FONT)
    if subtitle:
        add_text(slide, x, y + 0.62, 11.3, 0.45, subtitle, 12.5, MUTED, False, BODY_FONT)


def footer(slide, n):
    add_rect(slide, 0.0, 7.22, W, 0.012, fill=GOLD_DIM, line=None, radius=False)
    add_text(slide, 0.82, 7.28, 6.0, 0.16, "SERAPIS  ·  THE ALEXANDRIA TIME MACHINE", 7.5, GOLD_DIM, True)
    add_text(slide, 11.7, 7.28, 0.8, 0.16, f"{n:02d}", 7.5, GOLD_DIM, True, align=PP_ALIGN.RIGHT)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def new_slide(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    bg(slide)
    return slide


def stat_box(slide, x, y, w, h, value, label, accent=GOLD):
    add_rect(slide, x, y, w, h, fill=PANEL, line=GOLD_DIM)
    add_text(slide, x + 0.2, y + 0.16, w - 0.4, 0.5, value, 34, accent, True, TITLE_FONT)
    add_text(slide, x + 0.2, y + h - 0.45, w - 0.4, 0.3, label.upper(), 8.5, MUTED, True)


def bullet(slide, x, y, w, text, size=12.5, color=CREAM, accent=GOLD):
    add_text(slide, x, y, 0.18, 0.25, "•", size + 1, accent, True)
    add_text(slide, x + 0.2, y, w - 0.2, 0.55, text, size, color)


def build():
    stats = load_stats()
    data = load_data()
    counts = stats["counts"]
    eras = data["eras"]

    prs = Presentation()
    prs.slide_width = Inches(W)
    prs.slide_height = Inches(H)
    prs.core_properties.title = "Serapis — The Alexandria Time Machine"
    prs.core_properties.author = "Serapis / DEPI team"
    prs.core_properties.subject = "Alexandria heritage, GIS, 3D and Gemini"

    # 1 — title
    s = new_slide(prs)
    add_rect(s, 0, 0, W, H, fill=BG, line=None, radius=False)
    add_image_cover(s, MAP_IMAGE, 7.35, 0, 5.98, 7.5)
    add_rect(s, 7.28, 0, 0.07, 7.5, fill=GOLD, line=None, radius=False)
    add_text(s, 0.82, 0.72, 5.9, 0.28, "DEPI  ·  FINAL PROJECT  ·  2026", 9, GOLD, True)
    add_text(s, 0.78, 1.22, 5.9, 0.9, "SERAPIS", 54, GOLD_LIGHT, False, TITLE_FONT)
    add_rect(s, 0.82, 2.16, 1.35, 0.03, fill=GOLD, line=None, radius=False)
    add_text(s, 0.82, 2.42, 5.9, 0.9, "THE ALEXANDRIA\nTIME MACHINE", 23, CREAM, False, TITLE_FONT, line_spacing=1.05)
    add_text(
        s,
        0.82,
        3.55,
        5.55,
        1.25,
        "A living heritage map of Alexandria: real coordinates, five eras, twenty 3D monuments, and a photo-to-story guide.",
        13.5,
        MUTED,
        line_spacing=1.25,
    )
    add_text(s, 0.82, 5.05, 5.9, 0.3, "5 ERAS   ·   20 LANDMARKS   ·   14 AI-ELIGIBLE", 9.5, GOLD, True)
    add_text(s, 0.82, 6.82, 5.9, 0.28, "Named for the guardian god of Alexandria", 9, MUTED)
    notes(s, "Open with the map behind you. Serapis is not a list of monuments; it is one city seen through time.")

    # 2 — problem
    s = new_slide(prs)
    eyebrow(s, "01  ·  THE PROBLEM")
    slide_title(s, "A city with too many memories", "Alexandria's story is scattered across articles, maps, archives and disconnected 3D files.")
    cards = [
        ("01", "Fragmented sources", "Museum pages, old maps, photographs and manuscripts rarely share one structure or one coordinate system."),
        ("02", "Time detached from place", "It is difficult to see how a specific place changed, or what stood there in another era."),
        ("03", "No instant recognition", "A visitor in front of a monument cannot get a fast, reliable story from a single photo."),
    ]
    for i, (num, head, body) in enumerate(cards):
        x = 0.82 + i * 4.05
        add_rect(s, x, 2.0, 3.75, 3.3, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.25, 2.2, 0.9, 0.4, num, 25, GOLD, True, TITLE_FONT)
        add_text(s, x + 0.25, 2.78, 3.2, 0.5, head, 16.5, CREAM, True)
        add_text(s, x + 0.25, 3.3, 3.2, 1.55, body, 11.5, MUTED, line_spacing=1.22)
    add_rect(s, 0.82, 5.68, 11.7, 0.85, fill=PANEL_2, line=GOLD_DIM)
    add_text(s, 1.08, 5.88, 11.1, 0.45, "The gap: no single place where time, space, material and story meet.", 15, GOLD_LIGHT, False, TITLE_FONT)
    footer(s, 2)
    notes(s, "Do not sell technology first. Start with the visitor standing in front of a wall and knowing nothing.")

    # 3 — idea
    s = new_slide(prs)
    eyebrow(s, "02  ·  THE IDEA")
    slide_title(s, "One map. Five eras. Twenty stories.", "A structured heritage layer that a visitor, student or researcher can actually use.")
    stat_box(s, 0.82, 2.05, 3.55, 1.6, "20", "landmarks on real coordinates")
    stat_box(s, 4.57, 2.05, 3.55, 1.6, "5", "historical eras")
    stat_box(s, 8.32, 2.05, 3.55, 1.6, "14", "AI-eligible standing sites", TEAL)
    pillars = [
        ("Real geography", "WGS84 points on the Alexandria coastline."),
        ("Reconstructed space", "16 supplied HTML models + 4 procedural Three.js models."),
        ("Past vs present", "Seven curated comparison pairs."),
        ("Photo to story", "Gemini identifies a standing landmark and writes a grounded story."),
    ]
    for i, (head, body) in enumerate(pillars):
        x = 0.82 + (i % 2) * 5.9
        y = 4.15 + (i // 2) * 1.22
        add_text(s, x, y, 0.22, 0.3, "◆", 12, GOLD, True)
        add_text(s, x + 0.3, y - 0.02, 5.1, 0.28, head, 13, CREAM, True)
        add_text(s, x + 0.3, y + 0.3, 5.2, 0.5, body, 10.5, MUTED, line_spacing=1.15)
    footer(s, 3)
    notes(s, "The numbers are the contract: 20 landmarks, 5 eras, 14 AI-eligible sites. The lost and submerged sites stay visible but are excluded from photo matching.")

    # 4 — map
    s = new_slide(prs)
    add_image_cover(s, MAP_IMAGE, 4.55, 0, 8.78, 7.5)
    add_rect(s, 4.49, 0, 0.06, 7.5, fill=GOLD, line=None, radius=False)
    add_text(s, 0.72, 0.6, 3.4, 0.26, "03  ·  THE MAP", 9, GOLD, True)
    add_text(s, 0.72, 0.98, 3.45, 1.55, "Alexandria,\nat true coordinates", 28, GOLD_LIGHT, False, TITLE_FONT, line_spacing=1.04)
    add_text(s, 0.72, 2.72, 3.35, 1.2, "The city is not a backdrop. It is the index.", 13, MUTED, line_spacing=1.2)
    for i, text in enumerate([
        "20 WGS84 landmark points",
        "3D model map + real Leaflet map",
        "Esri dark, streets and satellite basemaps",
        "Era slider filters both views and the rail",
        "Collision-aware labels and focus framing",
    ]):
        bullet(s, 0.75, 3.72 + i * 0.52, 3.35, text, 10.5)
    add_rect(s, 0.72, 6.1, 3.35, 0.62, fill=PANEL, line=GOLD_DIM)
    add_text(s, 0.92, 6.24, 3.0, 0.3, "31.2001 N  ·  29.9187 E", 10.5, GOLD, True)
    footer(s, 4)
    notes(s, "Move the slider while the map is visible. The coastline and the points stay fixed; the layer of memory changes.")

    # 5 — eras
    s = new_slide(prs)
    eyebrow(s, "04  ·  FIVE ERAS")
    slide_title(s, "Time is a layer, not a page", "The same city, five political and cultural frames.")
    era_colors = [GOLD, TEAL, GREEN, RGBColor(194, 143, 92), RGBColor(147, 127, 173)]
    add_rect(s, 0.95, 3.25, 11.35, 0.04, fill=GOLD_DIM, line=None, radius=False)
    for i, era in enumerate(eras):
        x = 0.82 + i * 2.38
        add_text(s, x, 2.42, 2.0, 0.28, f'{era["from"]} — {era["to"] or "now"}', 8.5, era_colors[i], True)
        add_rect(s, x + 0.04, 3.15, 0.24, 0.24, fill=era_colors[i], line=None, radius=True)
        add_text(s, x, 3.64, 2.02, 0.55, era["name"]["en"], 12.5, CREAM, True, line_spacing=1.05)
        count = stats["byEra"].get(era["id"], 0)
        add_text(s, x, 4.32, 2.0, 0.26, f"{count} landmarks", 8.5, MUTED)
        add_rect(s, x, 4.75, 2.02, 1.2, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.14, 4.9, 1.75, 0.9, era["desc"]["en"], 8.2, MUTED, line_spacing=1.12)
    add_text(s, 0.82, 6.35, 11.6, 0.5, "The slider is the navigation: the city never disappears, only its visible layer changes.", 11.5, GOLD, False, TITLE_FONT)
    footer(s, 5)
    notes(s, "Use the dates as anchors, not as absolute truth. The deck says approximate; the documentation says the same.")

    # 6 — 3D
    s = new_slide(prs)
    eyebrow(s, "05  ·  THE MONUMENTS")
    slide_title(s, "Twenty monuments, not twenty posters", "Most of the reconstructions are interactive, animated and viewable from the inside.")
    add_text(s, 0.82, 2.05, 2.2, 0.9, "16 + 4", 40, GOLD, True, TITLE_FONT)
    add_text(s, 0.85, 2.9, 3.9, 0.5, "supplied HTML models + procedural Three.js models", 10.5, MUTED, line_spacing=1.1)
    for i, text in enumerate([
        "Orbit, animation and view modes are preserved.",
        "The inline drawer hides the original HUD so the monument stays visible.",
        "Full screen opens the untouched model with all controls.",
        "The lost and submerged sites are clearly labelled, not disguised.",
    ]):
        bullet(s, 0.86, 3.55 + i * 0.55, 4.25, text, 10.2)
    add_rect(s, 0.82, 5.95, 4.3, 0.7, fill=PANEL, line=GOLD_DIM)
    add_text(s, 1.02, 6.1, 3.85, 0.38, "Pharos  →  Qaitbay: a footprint across 1,600 years", 9.5, GOLD_LIGHT)
    add_image_fit(s, SHOTS / "03-detail.png", 5.45, 1.45, 7.1, 5.25)
    footer(s, 6)
    notes(s, "This is the moment to rotate the model. Do not read the slide; show the interaction.")

    # 7 — AI
    s = new_slide(prs)
    eyebrow(s, "06  ·  THE AI GUIDE")
    slide_title(s, "From a photo to a grounded story", "Gemini narrows the candidate, then writes from curated facts — not from open-ended guessing.")
    steps = [
        ("01", "Look", "The image is validated, stripped of EXIF and resized."),
        ("02", "Narrow", "Gemini sees 14 standing candidates and returns an ID + confidence."),
        ("03", "Tell", "A second call writes the localised summary, daily life, people and events."),
    ]
    for i, (num, head, body) in enumerate(steps):
        y = 1.95 + i * 1.38
        add_rect(s, 0.82, y, 5.55, 1.12, fill=PANEL, line=GOLD_DIM)
        add_text(s, 1.02, y + 0.16, 0.55, 0.3, num, 15, GOLD, True, TITLE_FONT)
        add_text(s, 1.64, y + 0.12, 4.45, 0.3, head, 13, CREAM, True)
        add_text(s, 1.64, y + 0.44, 4.45, 0.55, body, 9.2, MUTED, line_spacing=1.12)
    add_rect(s, 0.82, 6.18, 5.55, 0.58, fill=PANEL_2, line=GOLD_DIM)
    add_text(s, 1.0, 6.3, 5.2, 0.3, "Server-side key  ·  upload cap  ·  rate limit  ·  no stored image", 8.7, GOLD)
    add_image_fit(s, SHOTS / "05-ai.png", 6.55, 1.45, 6.0, 5.3)
    footer(s, 7)
    notes(s, "Explain the two-stage design in one sentence: identify first, write second, constrain both with the curated dataset. The screenshot is a live Gemini match captured from the running app.")

    # 8 — experience
    s = new_slide(prs)
    eyebrow(s, "07  ·  THE EXPERIENCE")
    slide_title(s, "Designed for exploration, not a wall of text", "Compare, switch language, and use the same experience on a phone.")
    add_image_fit(s, SHOTS / "04-compare.png", 0.7, 1.45, 8.15, 4.85)
    add_image_fit(s, SHOTS / "06-arabic.png", 9.0, 1.45, 3.65, 2.15)
    add_image_fit(s, SHOTS / "08-mobile.png", 9.0, 3.85, 1.75, 2.6)
    add_text(s, 10.95, 3.9, 1.45, 0.6, "RTL\nready", 15, GOLD, True, TITLE_FONT, line_spacing=1.0)
    add_text(s, 10.95, 4.62, 1.45, 0.7, "Arabic,\nFrench,\nGerman", 8.5, MUTED, line_spacing=1.15)
    for i, text in enumerate(["Past vs present", "Four languages", "Responsive layout", "Keyboard + reduced motion"]):
        add_text(s, 0.82 + i * 2.95, 6.55, 2.75, 0.3, text.upper(), 7.8, GOLD, True)
    footer(s, 8)
    notes(s, "Switch to Arabic live. The important detail is not the translation; it is that the layout mirrors correctly.")

    # 9 — architecture
    s = new_slide(prs)
    eyebrow(s, "08  ·  ARCHITECTURE")
    slide_title(s, "Small surface, clear boundaries", "One Python service, one static frontend, one shared JSON contract.")
    boxes = [
        (0.82, 1.72, 3.0, 1.05, "BROWSER", "HTML/CSS/JS  ·  Leaflet  ·  3D iframes", GOLD),
        (4.75, 1.72, 3.0, 1.05, "FASTAPI", "static site  ·  API  ·  validation", TEAL),
        (8.68, 1.72, 3.05, 1.05, "GEMINI", "vision  ·  story  ·  server-side key", GREEN),
        (0.82, 3.55, 3.0, 1.05, "STATIC WEB", "index.html + CSS + JS", GOLD),
        (4.75, 3.55, 3.0, 1.05, "GOLD JSON", "20 landmarks  ·  14 candidates", GOLD),
        (8.68, 3.55, 3.05, 1.45, "EXTERNAL", "Esri tiles  ·  Three.js CDN\nGoogle Fonts", MUTED),
    ]
    for x, y, w, h, head, body, accent in boxes:
        add_rect(s, x, y, w, h, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.18, y + 0.16, w - 0.36, 0.22, head, 8.5, accent, True)
        add_text(s, x + 0.18, y + 0.48, w - 0.36, h - 0.55, body, 10.5, CREAM, line_spacing=1.12)
    # arrows
    for x, y, w, h in [(3.9, 2.1, 0.72, 0.3), (7.85, 2.1, 0.72, 0.3), (3.9, 3.97, 0.72, 0.3), (7.85, 3.97, 0.72, 0.3)]:
        arrow = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x), Inches(y), Inches(w), Inches(h))
        arrow.fill.solid()
        arrow.fill.fore_color.rgb = GOLD
        arrow.line.fill.background()
        arrow.shadow.inherit = False
    # vertical-ish arrows
    for x, y, w, h in [(2.15, 2.85, 0.3, 0.62), (6.08, 2.85, 0.3, 0.62), (10.0, 2.85, 0.3, 0.62)]:
        arrow = s.shapes.add_shape(MSO_SHAPE.DOWN_ARROW, Inches(x), Inches(y), Inches(w), Inches(h))
        arrow.fill.solid()
        arrow.fill.fore_color.rgb = GOLD_DIM
        arrow.line.fill.background()
        arrow.shadow.inherit = False
    add_text(s, 0.82, 5.45, 11.55, 0.9, "The browser never receives the Gemini key. The UI and the API read the same generated dataset, so a landmark cannot mean two different things.", 10.5, MUTED, line_spacing=1.2)
    add_text(s, 0.82, 6.45, 11.5, 0.28, "Optional scale-out: PostgreSQL/PostGIS schema · Databricks Delta schema · Airflow DAG template", 8.3, GOLD)
    footer(s, 9)
    notes(s, "If someone asks why not just call Gemini from the browser: the key would be public, and the candidate list could be manipulated.")

    # 10 — data
    s = new_slide(prs)
    eyebrow(s, "09  ·  DATA")
    slide_title(s, "From raw history to a serving contract", "The same validation rules run before the site is published.")
    layers = [
        ("BRONZE", "Raw", "alexandria_places.jsonl\nWikipedia / Wikidata links\nSource dates and coordinates", GOLD_DIM),
        ("SILVER", "Clean", "normalise names\nparse WGS84\nresolve eras and people", GOLD),
        ("GOLD", "Serve", "20 landmarks\n14 people · 22 events\n7 pairs · 14 AI candidates", GOLD_LIGHT),
    ]
    for i, (label, sub, body, accent) in enumerate(layers):
        x = 0.82 + i * 4.08
        add_rect(s, x, 1.85, 3.45, 2.45, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.22, 2.05, 2.9, 0.24, label, 9, accent, True)
        add_text(s, x + 0.22, 2.36, 2.9, 0.38, sub, 18, CREAM, True, TITLE_FONT)
        add_text(s, x + 0.22, 2.88, 2.95, 1.1, body, 9.6, MUTED, line_spacing=1.18)
        if i < 2:
            arrow = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x + 3.55), Inches(2.9), Inches(0.38), Inches(0.3))
            arrow.fill.solid()
            arrow.fill.fore_color.rgb = GOLD
            arrow.line.fill.background()
            arrow.shadow.inherit = False
    add_rect(s, 0.82, 4.62, 11.7, 0.02, fill=GOLD_DIM, line=None, radius=False)
    add_text(s, 0.82, 4.82, 5.5, 0.7, "Runtime:  web/data/landmarks.json", 14, GOLD_LIGHT, True, TITLE_FONT)
    add_text(s, 0.82, 5.28, 5.5, 0.8, "One generated file feeds the map and the API. No second hand-maintained copy.", 10, MUTED, line_spacing=1.15)
    add_text(s, 6.75, 4.82, 5.7, 0.7, "Optional scale-out:  PostGIS  ·  Delta  ·  Airflow", 14, GOLD_LIGHT, True, TITLE_FONT)
    add_text(s, 6.75, 5.28, 5.7, 0.8, "Schemas and a DAG template are included. No lakehouse workload was executed for the submission.", 10, MUTED, line_spacing=1.15)
    add_text(s, 0.82, 6.4, 11.5, 0.28, "Validation: unique IDs · resolved references · Alexandria bounding box · every model exists · lost sites excluded from AI", 8.6, GOLD)
    footer(s, 10)
    notes(s, "The gold file is the product contract. If a landmark lacks a model, a coordinate or a valid era, the build fails.")

    # 11 — tools
    s = new_slide(prs)
    eyebrow(s, "10  ·  TOOLS")
    slide_title(s, "The stack, without the buzzwords", "Every tool here has a job in the delivered project.")
    groups = [
        ("DATA", "Python · Pandas · JSONL\nWikipedia / Wikidata\nSelenium QA"),
        ("MAP", "Leaflet 1.9 · Esri tiles\nHTML5 · CSS3 · JS\nGoogle Fonts"),
        ("3D", "16 supplied HTML models\nThree.js procedural models\niframe isolation"),
        ("AI", "Google Gemini\ngoogle-genai · Pillow\ntwo-stage prompts"),
        ("SERVICE", "FastAPI · Uvicorn\nPydantic · multipart\npython-dotenv"),
        ("SHIP", "pytest · Docker · Render\nGitHub Actions\npython-pptx"),
    ]
    for i, (head, body) in enumerate(groups):
        x = 0.82 + (i % 3) * 3.95
        y = 1.9 + (i // 3) * 2.05
        add_rect(s, x, y, 3.62, 1.72, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.2, y + 0.18, 3.2, 0.24, head, 9, GOLD, True)
        add_text(s, x + 0.2, y + 0.56, 3.2, 0.95, body, 10.3, CREAM, line_spacing=1.2)
    add_text(s, 0.82, 6.55, 11.6, 0.3, "Guidance only: PostgreSQL/PostGIS, Databricks and Airflow. No cluster or job was run.", 8.7, MUTED)
    footer(s, 11)
    notes(s, "If the team is asked why TensorFlow is absent: the proposal suggested a CNN, but there was no labelled training set; Gemini is the recognition layer, with a curated candidate list.")

    # 12 — security
    s = new_slide(prs)
    eyebrow(s, "11  ·  TRUST")
    slide_title(s, "Honest about the limits", "A heritage tool should say what it does not know.")
    cols = [
        ("PROTECT", ["Gemini key only on the server.", "Old shared key must be revoked.", ".env and caches ignored by Git."], GOLD),
        ("CONSTRAIN", ["Uploads limited to 10 MB.", "Pillow validates and re-encodes.", "EXIF stripped · rate limited."], TEAL),
        ("BE HONEST", ["AI is probabilistic, not a survey.", "Lost sites are excluded from matching.", "3D models are interpretations."], GREEN),
    ]
    for i, (head, items, accent) in enumerate(cols):
        x = 0.82 + i * 4.05
        add_rect(s, x, 1.95, 3.72, 3.4, fill=PANEL, line=GOLD_DIM)
        add_text(s, x + 0.22, 2.15, 3.2, 0.26, head, 9.5, accent, True)
        for j, item in enumerate(items):
            add_text(s, x + 0.22, 2.72 + j * 0.78, 3.25, 0.62, item, 10.5, CREAM, line_spacing=1.15)
    add_rect(s, 0.82, 5.75, 11.65, 0.85, fill=PANEL_2, line=GOLD_DIM)
    add_text(s, 1.08, 5.95, 11.1, 0.42, "The AI narrows; the curated record explains. That order matters.", 15, GOLD_LIGHT, False, TITLE_FONT)
    footer(s, 12)
    notes(s, "Say the key sentence out loud: the AI narrows, the curated record explains.")

    # 13 — close
    s = new_slide(prs)
    add_text(s, 0.82, 0.72, 4.0, 0.28, "12  ·  DEMO & NEXT", 9, GOLD, True)
    add_text(s, 0.78, 1.2, 6.2, 0.9, "A short demo", 40, GOLD_LIGHT, False, TITLE_FONT)
    add_text(s, 0.82, 2.15, 6.2, 0.45, "Five minutes, one city, twenty stories.", 14, MUTED)
    steps = [
        "Open the intro and enter the map.",
        "Move the era slider; watch the rail change.",
        "Open Qaitbay; rotate and go full screen.",
        "Compare Qaitbay with the Pharos.",
        "Run the sample photo, then switch to Arabic.",
    ]
    for i, text in enumerate(steps):
        add_text(s, 0.84, 2.85 + i * 0.52, 0.35, 0.3, f"{i+1:02d}", 10, GOLD, True)
        add_text(s, 1.28, 2.85 + i * 0.52, 5.5, 0.38, text, 11.5, CREAM)
    add_rect(s, 0.82, 5.9, 6.0, 0.75, fill=PANEL, line=GOLD_DIM)
    add_text(s, 1.02, 6.05, 5.6, 0.4, "Publish with Render → add the real URL to the README", 9.5, GOLD)
    add_text(s, 7.45, 2.2, 5.1, 0.5, "SERAPIS", 42, GOLD, True, TITLE_FONT)
    add_text(s, 7.5, 2.95, 4.9, 0.35, "GUARDIAN OF ALEXANDRIA", 10, CREAM, True)
    add_rect(s, 7.52, 3.5, 1.3, 0.03, fill=GOLD, line=None, radius=False)
    add_text(s, 7.52, 3.78, 4.8, 1.2, "Next: public deployment, an evaluation set for the AI, and a Redis-backed rate limiter.", 11, MUTED, line_spacing=1.25)
    add_text(s, 7.52, 5.6, 4.8, 0.5, "Thank you.", 18, GOLD_LIGHT, False, TITLE_FONT)
    add_text(s, 0.82, 7.15, 6.0, 0.2, "DEPI  ·  FINAL PROJECT  ·  2026", 8, GOLD_DIM, True)
    notes(s, "End with the live URL, not with a feature list. Invite one question about the data contract and one about the AI boundary.")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    prs.save(OUT)
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    build()
