# Databricks notebook source
# MAGIC %md
# MAGIC # Serapis data preparation (guidance only)
# MAGIC
# MAGIC This notebook is a template for the bronze → silver → gold preparation of
# MAGIC the Alexandria heritage data. It was **not executed** for the delivered
# MAGIC project. Review the paths and catalog names before running it.
# MAGIC
# MAGIC Input: `alexandria_places.jsonl`
# MAGIC
# MAGIC Output: a validated serving table that matches `web/data/landmarks.json`.

# COMMAND ----------

from pathlib import Path
import json

# Change this to a Unity Catalog volume path in your workspace.
RAW_PATH = Path("/Volumes/serapis/bronze/alexandria_places/alexandria_places.jsonl")

# Stop early if the sample path is not mounted. This keeps the template safe.
if not RAW_PATH.exists():
    dbutils.notebook.exit("RAW_PATH does not exist; edit the path before running.")

# COMMAND ----------

records = []
with RAW_PATH.open(encoding="utf-8") as handle:
    for line in handle:
        line = line.strip()
        if line:
            records.append(json.loads(line))

print("raw records:", len(records))

# COMMAND ----------

# MAGIC %md
# MAGIC ## Bronze
# MAGIC Keep the raw records unchanged and add lineage columns.

from pyspark.sql import functions as F

raw_df = spark.createDataFrame(records)
bronze = (
    raw_df
    .withColumn("_source_file", F.lit(str(RAW_PATH)))
    .withColumn("_ingested_at", F.current_timestamp())
)

# bronze.write.mode("append").saveAsTable("serapis.bronze.alexandria_places")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Silver
# MAGIC Flatten the fields used by the application, normalise coordinates and
# MAGIC reject records outside the Alexandria bounding box.

from pyspark.sql.types import DoubleType

silver = (
    raw_df
    .select(
        F.col("id").cast("string").alias("id"),
        F.col("name").cast("string").alias("name_en"),
        F.col("latitude").cast(DoubleType()).alias("latitude"),
        F.col("longitude").cast(DoubleType()).alias("longitude"),
        F.col("era").cast("string").alias("era_id"),
        F.col("wikipedia_url").cast("string").alias("wiki_en"),
    )
    .filter(F.col("id").isNotNull())
    .filter(F.col("latitude").between(31.095, 31.335))
    .filter(F.col("longitude").between(29.735, 30.115))
)

# silver.write.mode("overwrite").saveAsTable("serapis.silver.landmarks")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Gold
# MAGIC Apply the same contract as `scripts/build_dataset.py`, then export only
# MAGIC the serving columns to the web application.

gold = silver.select(
    "id", "name_en", "latitude", "longitude", "era_id", "wiki_en"
)

# gold.write.mode("overwrite").saveAsTable("serapis.gold.landmarks")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Contract checks
# MAGIC The delivered dataset expects 20 landmarks, 14 people, 22 events,
# MAGIC 7 comparison pairs and 14 AI candidates. Compare those counts with the
# MAGIC local `data/gold/stats.json` before publishing.

print("gold rows:", gold.count())
display(gold.limit(5))
