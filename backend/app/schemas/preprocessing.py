from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    field_validator,
    model_validator,
)

NumericalImputation = Literal["mean", "median"]

CategoricalImputation = Literal[
    "most_frequent",
    "constant",
]

NumericalScaling = Literal[
    "standard",
    "minmax",
    "robust",
    "none",
]


class PreprocessingConfig(BaseModel):
    """Configuration for feature preprocessing."""

    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
        allow_inf_nan=False,
    )

    numerical_imputation: NumericalImputation = "median"

    categorical_imputation: CategoricalImputation = "most_frequent"

    numerical_scaling: NumericalScaling = "standard"

    categorical_fill_value: Annotated[
        str,
        Field(min_length=1, max_length=100),
    ] = "__MISSING__"

    @field_validator("categorical_fill_value")
    @classmethod
    def validate_fill_value(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Categorical fill value cannot be blank.")

        return value


class DataSplitConfig(BaseModel):
    """Configuration for reproducible classification splitting."""

    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
        allow_inf_nan=False,
    )

    test_size: Annotated[
        FiniteFloat,
        Field(ge=0.1, le=0.4),
    ] = 0.2

    random_state: Annotated[
        int,
        Field(
            strict=True,
            ge=0,
            le=4294967295,
        ),
    ] = 42


class FeatureSelectionConfig(BaseModel):
    """Defines the target and explicitly excluded features."""

    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
    )

    target_column: Annotated[
        str,
        Field(min_length=1),
    ]

    excluded_columns: tuple[str, ...] = Field(default_factory=tuple)

    @field_validator("target_column")
    @classmethod
    def validate_target_column(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Target column cannot be blank.")

        return value

    @field_validator("excluded_columns")
    @classmethod
    def validate_excluded_columns(
        cls,
        values: tuple[str, ...],
    ) -> tuple[str, ...]:
        if any(not value.strip() for value in values):
            raise ValueError("Excluded column names cannot be blank.")

        if len(values) != len(set(values)):
            raise ValueError("Excluded columns must be unique.")

        return values

    @model_validator(mode="after")
    def validate_feature_selection(self):
        if self.target_column in self.excluded_columns:
            raise ValueError("Target column cannot also be an excluded column.")

        return self


class DataPreparationConfig(BaseModel):
    """Complete configuration for classification data preparation."""

    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
    )

    feature_selection: FeatureSelectionConfig

    split: DataSplitConfig = Field(default_factory=DataSplitConfig)

    preprocessing: PreprocessingConfig = Field(default_factory=PreprocessingConfig)
