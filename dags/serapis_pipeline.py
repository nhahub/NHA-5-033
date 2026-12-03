"""Optional Airflow DAG for the Serapis data build.

This is a template. It was not imported into an Airflow instance and no DAG was
executed for the delivered project.

The DAG assumes the repository is available at SERAPIS_HOME and that the
selected Airflow environment has Python and the project requirements installed.
"""

from __future__ import annotations

import os
from datetime import datetime

from airflow import DAG
from airflow.operators.bash import BashOperator

SERAPIS_HOME = os.environ.get("SERAPIS_HOME", "/opt/serapis")

with DAG(
    dag_id="serapis_data_build",
    description="Validate and export the Serapis gold dataset",
    start_date=datetime(2026, 1, 1),
    schedule=None,
    catchup=False,
    tags=["serapis", "alexandria", "heritage"],
) as dag:
    build_dataset = BashOperator(
        task_id="build_dataset",
        bash_command=f"cd {SERAPIS_HOME} && python scripts/build_dataset.py",
    )

    build_i18n = BashOperator(
        task_id="build_i18n",
        bash_command=f"cd {SERAPIS_HOME} && python scripts/build_i18n.py",
    )

    verify = BashOperator(
        task_id="verify_contract",
        bash_command=(
            f"cd {SERAPIS_HOME} && python -c "
            "\"import json; d=json.load(open('web/data/landmarks.json', encoding='utf-8')); "
            "assert len(d['landmarks'])==20; "
            "assert len(d['people'])==14; "
            "assert len(d['events'])==22; "
            "assert len(d['pairs'])==7; "
            "assert sum(1 for x in d['landmarks'] if x.get('ai'))==14; "
            "print('Serapis contract OK')\""
        ),
    )

    build_dataset >> build_i18n >> verify
