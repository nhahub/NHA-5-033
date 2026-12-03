# Presentation outline

The editable deck is generated at:

```text
presentation/serapis.pptx
```

It uses the final screenshots and the gold dataset counts. All text boxes are normal PowerPoint objects; the team can edit them without regenerating the file.

## Slide plan

1. **Title** — Serapis: The Alexandria Time Machine.
2. **The problem** — heritage is scattered across articles, maps and disconnected 3D files.
3. **The idea** — one map, five eras, twenty monuments, one photo-to-story flow.
4. **Real geography** — WGS84 coordinates and the Alexandria coastline.
5. **Five eras** — Ptolemaic, Roman, Islamic, Muhammad Ali, Contemporary.
6. **Twenty landmarks** — 16 supplied models + 4 procedural.
7. **AI identification** — image → candidate → grounded story.
8. **The experience** — detail drawer, 3D, compare, languages.
9. **Architecture** — FastAPI, static frontend, shared JSON, Gemini server-side.
10. **Data engineering** — curation, validation, gold export, optional lakehouse.
11. **Security and limits** — key rotation, upload validation, probabilistic AI.
12. **Demo and next steps** — public URL, QR code, evaluation, future work.

## Speaker notes

Keep the live demo short:

1. open the intro;
2. move the era slider;
3. open the Citadel of Qaitbay;
4. rotate the model and open full screen;
5. compare two eras;
6. run the sample AI detection;
7. switch to Arabic;
8. show the health endpoint.

## Rebuilding the deck

```powershell
python scripts/build_presentation.py
```

Screenshots are read from:

```text
assets/screenshots/
```

If a screenshot is replaced, rebuild the deck to embed the new image.
