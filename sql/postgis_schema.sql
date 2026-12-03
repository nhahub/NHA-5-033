-- Serapis PostgreSQL / PostGIS schema (optional)
-- This is the relational alternative to the JSON/Delta delivery.
-- It is provided for the PostgreSQL + PostGIS idea in the initiative proposal.
-- It was not executed against a live database.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS era (
    id          TEXT PRIMARY KEY,
    name_en     TEXT NOT NULL,
    name_ar     TEXT NOT NULL,
    from_year   INTEGER NOT NULL,
    to_year     INTEGER,
    year        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS landmark (
    id            TEXT PRIMARY KEY,
    era_id        TEXT NOT NULL REFERENCES era(id),
    kind          TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('extant', 'lost', 'submerged', 'rebuilt')),
    from_year     INTEGER NOT NULL,
    to_year       INTEGER,
    latitude      DOUBLE PRECISION NOT NULL,
    longitude     DOUBLE PRECISION NOT NULL,
    geom          geometry(Point, 4326) NOT NULL,
    name_en       TEXT NOT NULL,
    name_ar       TEXT NOT NULL,
    story_en      TEXT,
    story_ar      TEXT,
    model_path    TEXT,
    ai_eligible   BOOLEAN NOT NULL DEFAULT FALSE,
    priority      INTEGER NOT NULL DEFAULT 0,
    wiki_en       TEXT,
    wiki_ar       TEXT,
    CHECK (latitude BETWEEN 31.095 AND 31.335),
    CHECK (longitude BETWEEN 29.735 AND 30.115)
);

CREATE INDEX IF NOT EXISTS landmark_geom_idx ON landmark USING GIST (geom);
CREATE INDEX IF NOT EXISTS landmark_era_idx ON landmark (era_id);
CREATE INDEX IF NOT EXISTS landmark_ai_idx ON landmark (ai_eligible);

CREATE TABLE IF NOT EXISTS person (
    id          TEXT PRIMARY KEY,
    name_en     TEXT NOT NULL,
    name_ar     TEXT NOT NULL,
    era_id      TEXT REFERENCES era(id),
    bio_en      TEXT,
    bio_ar      TEXT
);

CREATE TABLE IF NOT EXISTS event (
    id          TEXT PRIMARY KEY,
    era_id      TEXT NOT NULL REFERENCES era(id),
    landmark_id TEXT REFERENCES landmark(id),
    year        INTEGER NOT NULL,
    title_en    TEXT NOT NULL,
    title_ar    TEXT NOT NULL,
    body_en     TEXT,
    body_ar     TEXT
);

CREATE TABLE IF NOT EXISTS landmark_person (
    landmark_id TEXT REFERENCES landmark(id) ON DELETE CASCADE,
    person_id   TEXT REFERENCES person(id) ON DELETE CASCADE,
    PRIMARY KEY (landmark_id, person_id)
);

CREATE TABLE IF NOT EXISTS landmark_event (
    landmark_id TEXT REFERENCES landmark(id) ON DELETE CASCADE,
    event_id    TEXT REFERENCES event(id) ON DELETE CASCADE,
    PRIMARY KEY (landmark_id, event_id)
);

CREATE TABLE IF NOT EXISTS comparison_pair (
    id          TEXT PRIMARY KEY,
    left_id     TEXT NOT NULL REFERENCES landmark(id),
    right_id    TEXT NOT NULL REFERENCES landmark(id),
    label_en    TEXT,
    label_ar    TEXT,
    UNIQUE (left_id, right_id)
);

-- Keep geometry in sync when rows are inserted or updated.
CREATE OR REPLACE FUNCTION set_landmark_geom()
RETURNS TRIGGER AS $$
BEGIN
    NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS landmark_geom_trigger ON landmark;
CREATE TRIGGER landmark_geom_trigger
BEFORE INSERT OR UPDATE OF latitude, longitude
ON landmark
FOR EACH ROW
EXECUTE FUNCTION set_landmark_geom();

-- The AI layer must only see standing sites.
CREATE OR REPLACE VIEW ai_candidate AS
SELECT id, name_en, name_ar, era_id, status, priority
FROM landmark
WHERE ai_eligible = TRUE
  AND status IN ('extant', 'rebuilt');

-- Example spatial query: standing landmarks within 2 km of the Eastern Harbour.
-- SELECT id, name_en, ST_Distance(geom::geography,
--     ST_SetSRID(ST_MakePoint(29.8854, 31.2137), 4326)::geography) AS metres
-- FROM landmark
-- WHERE ai_eligible = TRUE
-- ORDER BY metres;
