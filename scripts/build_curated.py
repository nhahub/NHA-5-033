"""Retired one-time importer.

The curated dataset in ``data/curated/landmarks.json`` is now the editable
source of truth.  The original importer was only used once to turn the
prototype data into that curated file; re-running it is unsafe because later
hand corrections (real coordinates, dates and localised text) would be lost.

Use the normal rebuild path instead::

    python scripts/build_dataset.py
    python scripts/build_i18n.py

To add a landmark, edit ``data/curated/landmarks.json`` directly.  See
``docs/data.md`` for the schema and validation rules.
"""

from __future__ import annotations


def main() -> None:
    raise SystemExit(
        "build_curated.py is retired. Edit data/curated/landmarks.json and run "
        "scripts/build_dataset.py; see docs/data.md."
    )


if __name__ == "__main__":
    main()
