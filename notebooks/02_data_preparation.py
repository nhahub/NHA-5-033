

from pathlib import Path
import json

# Change this to a Unity Catalog volume path in your workspace.
RAW_PATH = Path("/Volumes/serapis/bronze/alexandria_places/alexandria_places.jsonl")

# Stop early if the sample path is not mounted. This keeps the template safe.
if not RAW_PATH.exists():
    dbutils.notebook.exit("RAW_PATH does not exist; edit the path before running.")



records = []
with RAW_PATH.open(encoding="utf-8") as handle:
    for line in handle:
        line = line.strip()
        if line:
            records.append(json.loads(line))

print("raw records:", len(records))



from pyspark.sql import functions as F

raw_df = spark.createDataFrame(records)
bronze = (
    raw_df
    .withColumn("_source_file", F.lit(str(RAW_PATH)))
    .withColumn("_ingested_at", F.current_timestamp())
)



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



gold = silver.select(
    "id", "name_en", "latitude", "longitude", "era_id", "wiki_en"
)


print("gold rows:", gold.count())
display(gold.limit(5))
