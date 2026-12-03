-- Serapis Delta / Databricks SQL schema (optional, guidance only)
-- This file was not executed against a Databricks workspace.
-- Run it in a development catalog after reviewing the catalog name.

CREATE SCHEMA IF NOT EXISTS serapis.gold
COMMENT 'Serving tables for the Serapis Alexandria heritage application';

CREATE TABLE IF NOT EXISTS serapis.gold.era (
    id          STRING NOT NULL,
    name_en     STRING NOT NULL,
    name_ar     STRING NOT NULL,
    from_year   INT NOT NULL,
    to_year     INT,
    year        INT NOT NULL
) USING DELTA;

CREATE TABLE IF NOT EXISTS serapis.gold.landmark (
    id            STRING NOT NULL,
    era_id        STRING NOT NULL,
    kind          STRING NOT NULL,
    status        STRING NOT NULL,
    from_year     INT NOT NULL,
    to_year       INT,
    latitude      DOUBLE NOT NULL,
    longitude     DOUBLE NOT NULL,
    name_en       STRING NOT NULL,
    name_ar       STRING NOT NULL,
    story_en      STRING,
    story_ar      STRING,
    model_path    STRING,
    ai_eligible   BOOLEAN NOT NULL,
    priority      INT NOT NULL,
    wiki_en       STRING,
    wiki_ar       STRING
) USING DELTA;

CREATE TABLE IF NOT EXISTS serapis.gold.person (
    id        STRING NOT NULL,
    name_en   STRING NOT NULL,
    name_ar   STRING NOT NULL,
    era_id    STRING,
    bio_en    STRING,
    bio_ar    STRING
) USING DELTA;

CREATE TABLE IF NOT EXISTS serapis.gold.event (
    id          STRING NOT NULL,
    era_id      STRING NOT NULL,
    landmark_id STRING,
    year        INT NOT NULL,
    title_en    STRING NOT NULL,
    title_ar    STRING NOT NULL,
    body_en     STRING,
    body_ar     STRING
) USING DELTA;

CREATE TABLE IF NOT EXISTS serapis.gold.comparison_pair (
    id       STRING NOT NULL,
    left_id  STRING NOT NULL,
    right_id STRING NOT NULL,
    label_en STRING,
    label_ar STRING
) USING DELTA;

CREATE OR REPLACE VIEW serapis.gold.ai_candidate AS
SELECT id, name_en, name_ar, era_id, status, priority
FROM serapis.gold.landmark
WHERE ai_eligible = TRUE
  AND status IN ('extant', 'rebuilt');

-- Dataset contract checks used by the optional pipeline:
-- SELECT COUNT(*) FROM serapis.gold.landmark;          -- expected 20
-- SELECT COUNT(*) FROM serapis.gold.person;            -- expected 14
-- SELECT COUNT(*) FROM serapis.gold.event;             -- expected 22
-- SELECT COUNT(*) FROM serapis.gold.comparison_pair;   -- expected 7
-- SELECT COUNT(*) FROM serapis.gold.ai_candidate;      -- expected 14
