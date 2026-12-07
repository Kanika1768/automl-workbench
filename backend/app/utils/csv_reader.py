from pathlib import Path

import pandas as pd


def read_csv_dataframe(
    file_path: Path
) -> pd.DataFrame:
    """Read a CSV using the application's shared parsing policy."""

    return pd.read_csv(
        file_path,
        encoding="utf-8-sig",
        sep=",",
        on_bad_lines="error",
        low_memory=False,
        keep_default_na=True,
        na_filter=True,
        skip_blank_lines=True
    )