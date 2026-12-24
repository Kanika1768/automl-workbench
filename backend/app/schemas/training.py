from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    model_validator,
)

from app.schemas.preprocessing import (
    DataPreparationConfig,
)

# Supported classification algorithms

ModelName = Literal[
    "logistic_regression",
    "knn",
    "decision_tree",
    "random_forest",
    "svm",
]


# Supported model selection metrics

SelectionMetric = Literal[
    "accuracy",
    "precision_macro",
    "recall_macro",
    "f1_macro",
    "f1_weighted",
    "balanced_accuracy",
]


ClassWeight = Literal["balanced"] | None

TreeCriterion = Literal[
    "gini",
    "entropy",
    "log_loss",
]


SUPPORTED_MODELS: tuple[ModelName, ...] = (
    "logistic_regression",
    "knn",
    "decision_tree",
    "random_forest",
    "svm",
)


# Reusable hyperparameter types

RegularizationStrength = Annotated[
    FiniteFloat,
    Field(strict=True, ge=0.0001, le=1000),
]

TreeDepth = (
    Annotated[
        int,
        Field(strict=True, ge=1, le=100),
    ]
    | None
)

MinimumSamplesSplit = Annotated[
    int,
    Field(strict=True, ge=2, le=100),
]

MinimumSamplesLeaf = Annotated[
    int,
    Field(strict=True, ge=1, le=100),
]

GammaValue = (
    Literal["scale", "auto"]
    | Annotated[
        FiniteFloat,
        Field(strict=True, ge=0.000001, le=1000),
    ]
)


class TrainingConfigBase(BaseModel):
    """Shared validation settings for training configurations."""

    model_config = ConfigDict(
        extra="forbid",
        frozen=True,
        allow_inf_nan=False,
    )


class LogisticRegressionConfig(TrainingConfigBase):
    """Hyperparameters for logistic regression."""

    C: RegularizationStrength = 1.0

    max_iter: Annotated[
        int,
        Field(strict=True, ge=100, le=5000),
    ] = 1000

    class_weight: ClassWeight = None


class KNNConfig(TrainingConfigBase):
    """Hyperparameters for K-nearest neighbors."""

    n_neighbors: Annotated[
        int,
        Field(strict=True, ge=1, le=100),
    ] = 5

    weights: Literal[
        "uniform",
        "distance",
    ] = "uniform"

    p: Annotated[
        int,
        Field(strict=True, ge=1, le=2),
    ] = 2


class DecisionTreeConfig(TrainingConfigBase):
    """Hyperparameters for decision tree classification."""

    criterion: TreeCriterion = "gini"

    max_depth: TreeDepth = None

    min_samples_split: MinimumSamplesSplit = 2

    min_samples_leaf: MinimumSamplesLeaf = 1

    class_weight: ClassWeight = None


class RandomForestConfig(TrainingConfigBase):
    """Hyperparameters for random forest classification."""

    n_estimators: Annotated[
        int,
        Field(strict=True, ge=10, le=500),
    ] = 100

    criterion: TreeCriterion = "gini"

    max_depth: TreeDepth = None

    min_samples_split: MinimumSamplesSplit = 2

    min_samples_leaf: MinimumSamplesLeaf = 1

    class_weight: ClassWeight = None


class SVMConfig(TrainingConfigBase):
    """Hyperparameters for support vector classification."""

    C: RegularizationStrength = 1.0

    kernel: Literal[
        "linear",
        "rbf",
        "poly",
        "sigmoid",
    ] = "rbf"

    gamma: GammaValue = "scale"

    degree: Annotated[
        int,
        Field(strict=True, ge=2, le=5),
    ] = 3

    class_weight: ClassWeight = None


class ModelHyperparameters(TrainingConfigBase):
    """Algorithm-specific hyperparameter configurations."""

    logistic_regression: LogisticRegressionConfig = Field(
        default_factory=LogisticRegressionConfig,
    )

    knn: KNNConfig = Field(
        default_factory=KNNConfig,
    )

    decision_tree: DecisionTreeConfig = Field(
        default_factory=DecisionTreeConfig,
    )

    random_forest: RandomForestConfig = Field(
        default_factory=RandomForestConfig,
    )

    svm: SVMConfig = Field(
        default_factory=SVMConfig,
    )


class CrossValidationConfig(TrainingConfigBase):
    """Configuration for stratified K-fold cross-validation."""

    n_splits: Annotated[
        int,
        Field(strict=True, ge=2, le=10),
    ] = 5

    random_state: Annotated[
        int,
        Field(
            strict=True,
            ge=0,
            le=4294967295,
        ),
    ] = 42


class OptimizationConfig(TrainingConfigBase):
    """Configuration for bounded hyperparameter optimization."""

    enabled: bool = Field(
        default=False,
        strict=True,
    )

    n_trials: Annotated[
        int,
        Field(strict=True, ge=1, le=30),
    ] = 15

    timeout_seconds: Annotated[
        int,
        Field(strict=True, ge=10, le=120),
    ] = 60


class TrainingConfig(TrainingConfigBase):
    """Complete configuration for automated model training."""

    selected_models: Annotated[
        tuple[ModelName, ...],
        Field(min_length=1, max_length=5),
    ] = SUPPORTED_MODELS

    selection_metric: SelectionMetric = "f1_macro"

    random_state: Annotated[
        int,
        Field(
            strict=True,
            ge=0,
            le=4294967295,
        ),
    ] = 42

    cross_validation: CrossValidationConfig = Field(
        default_factory=CrossValidationConfig,
    )

    hyperparameters: ModelHyperparameters = Field(
        default_factory=ModelHyperparameters,
    )

    optimization: OptimizationConfig = Field(
        default_factory=OptimizationConfig,
    )

    @model_validator(mode="after")
    def validate_selected_models(self):
        """Prevent duplicate algorithm selections."""

        if len(self.selected_models) != len(set(self.selected_models)):
            raise ValueError("Selected models must be unique.")

        return self


class ExperimentConfig(TrainingConfigBase):
    """Complete data preparation and training configuration."""

    data_preparation: DataPreparationConfig

    training: TrainingConfig = Field(
        default_factory=TrainingConfig,
    )
