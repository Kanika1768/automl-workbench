from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    model_validator
)


# JSON-compatible dataset cell values
CellValue = str | int | FiniteFloat | bool | None

Checksum = Annotated[
    str,
    Field(pattern=r"^[0-9a-f]{64}$")
]


class DatasetResponse(BaseModel):

    model_config = ConfigDict(
        from_attributes=True
    )

    id: UUID

    name: str = Field(
        min_length=1,
        max_length=255
    )

    original_filename: str = Field(
        min_length=1,
        max_length=255
    )

    file_size_bytes: int = Field(gt=0)

    row_count: int = Field(gt=0)

    column_count: int = Field(gt=0)

    column_names: list[str]

    column_types: dict[str, str]

    sha256_checksum: Checksum

    created_at: datetime

    updated_at: datetime

    @model_validator(mode="after")
    def validate_metadata(self) -> "DatasetResponse":

        if len(self.column_names) != self.column_count:
            raise ValueError(
                "Column count does not match column names."
            )

        if len(set(self.column_names)) != self.column_count:
            raise ValueError(
                "Column names must be unique."
            )

        if set(self.column_types) != set(self.column_names):
            raise ValueError(
                "Column types do not match column names."
            )

        return self


class DatasetListResponse(BaseModel):

    datasets: list[DatasetResponse]

    total: int = Field(ge=0)

    limit: int = Field(
        ge=1,
        le=100
    )

    offset: int = Field(ge=0)


class DatasetPreviewResponse(BaseModel):

    dataset_id: UUID

    columns: list[str]

    rows: list[list[CellValue]]

    total_rows: int = Field(gt=0)

    preview_rows: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_preview(self) -> "DatasetPreviewResponse":

        if self.preview_rows != len(self.rows):
            raise ValueError(
                "Preview row count does not match returned rows."
            )

        if self.preview_rows > self.total_rows:
            raise ValueError(
                "Preview rows cannot exceed total dataset rows."
            )

        if not self.columns:
            raise ValueError(
                "Preview must contain at least one column."
            )

        if len(set(self.columns)) != len(self.columns):
            raise ValueError(
                "Preview column names must be unique."
            )

        for row in self.rows:
            if len(row) != len(self.columns):
                raise ValueError(
                    "Preview row does not match column count."
                )

        return self