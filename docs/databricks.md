# Databricks and Airflow notes (guidance only)

> **No Databricks cluster, job, notebook or Airflow DAG was executed for this project.** These files show how the same curated dataset could be scaled and governed in a lakehouse. They are optional; the delivered website does not depend on them.

## 1. Why include them

The DEPI proposal referenced data engineering tools. Serapis keeps the submission runnable on a laptop while documenting a realistic production path:

- a Delta schema for landmarks, eras, people, events, pairs and AI candidates;
- an Airflow DAG that rebuilds and validates the gold dataset;
- a Databricks notebook source file for bronze → silver → gold preparation;
- a short operating guide for catalog, secrets and job scheduling.

## 2. Suggested lakehouse layout

```text
/Volumes/serapis/bronze/alexandria_places/     raw JSONL
/Volumes/serapis/silver/landmarks/             cleaned, typed
/Volumes/serapis/gold/landmarks/               serving table
/Volumes/serapis/gold/people/
/Volumes/serapis/gold/events/
/Volumes/serapis/gold/pairs/
```

Catalog:

```text
serapis.bronze.alexandria_places
serapis.silver.landmarks
serapis.gold.landmarks
serapis.gold.people
serapis.gold.events
serapis.gold.pairs
serapis.gold.ai_candidates
```

## 3. Bronze → silver → gold

### Bronze

- ingest `alexandria_places.jsonl` as-is;
- keep the source file name and ingestion timestamp;
- do not overwrite the raw file.

### Silver

- flatten the JSON;
- parse coordinates to `DOUBLE`;
- trim and normalise names;
- resolve era IDs;
- keep a `source` and `updated_at` column.

### Gold

- apply the same validation rules as `scripts/build_dataset.py`;
- enforce one row per landmark ID;
- restrict the AI candidate view to standing sites;
- expose a stable JSON/Parquet export for the web app.

## 4. Running the SQL

The schema is in:

```text
sql/schema.sql
```

It is written for Databricks SQL / Delta. Run it in a development catalog first. It creates empty tables and a candidate view; it does **not** load or delete production data.

## 5. Running the notebook

`notebooks/02_data_preparation.py` is Databricks notebook source:

```python
# Databricks notebook source
```

Import it into a Databricks workspace only if you have a cluster and catalog. It is intentionally written to read a sample path and stop before writing; review and edit the paths before running anything.

## 6. Airflow DAG

`dags/serapis_pipeline.py` is a template with three tasks:

1. `build_dataset` — runs `scripts/build_dataset.py`;
2. `build_i18n` — runs `scripts/build_i18n.py`;
3. `verify` — runs a small dataset sanity check.

It uses a `BashOperator` and assumes the repository is available at `SERAPIS_HOME`. It was not imported into an Airflow instance.

## 7. Secrets

Never put a Gemini key in a notebook or SQL file. Use:

- Databricks secret scope;
- Airflow connection/variable;
- Render environment variable;
- local `.env` ignored by Git.

## 8. Operational checklist for a real deployment

- [ ] Create a development catalog.
- [ ] Upload the raw JSONL to a volume.
- [ ] Run the schema in the development catalog.
- [ ] Validate row counts against `data/gold/stats.json`.
- [ ] Check coordinate ranges.
- [ ] Check that lost/submerged sites are excluded from the AI view.
- [ ] Configure a job cluster with auto-termination.
- [ ] Store secrets in a scope, not in code.
- [ ] Export only the gold serving table to the web app.
- [ ] Record the run ID and source commit.

## 9. What is intentionally not included

- No cluster configuration with credentials.
- No live workspace URL.
- No billing or Unity Catalog metastore IDs.
- No executed job output.
- No production data deletion.

This keeps the GitHub package safe to share.
