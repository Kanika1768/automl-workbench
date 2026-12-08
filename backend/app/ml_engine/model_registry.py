from dataclasses import dataclass

from sklearn.base import BaseEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC

from app.schemas.training import (
    ModelName,
    SUPPORTED_MODELS,
    TrainingConfig,
)


class ModelRegistryError(ValueError):
    """Raised when an unsupported model is requested."""


@dataclass(frozen=True)
class ModelMetadata:
    """Describes a supported classification algorithm."""

    name: ModelName
    display_name: str
    description: str
    family: str
    supports_predict_proba: bool
    supports_decision_function: bool
    supports_sparse_input: bool
    recommends_feature_scaling: bool


MODEL_REGISTRY: dict[ModelName, ModelMetadata] = {
    "logistic_regression": ModelMetadata(
        name="logistic_regression",
        display_name="Logistic Regression",
        description=(
            "A linear classification algorithm that estimates " "class probabilities."
        ),
        family="linear",
        supports_predict_proba=True,
        supports_decision_function=True,
        supports_sparse_input=True,
        recommends_feature_scaling=True,
    ),
    "knn": ModelMetadata(
        name="knn",
        display_name="K-Nearest Neighbors",
        description=(
            "A distance-based classifier that predicts labels "
            "using neighboring training samples."
        ),
        family="instance_based",
        supports_predict_proba=True,
        supports_decision_function=False,
        supports_sparse_input=True,
        recommends_feature_scaling=True,
    ),
    "decision_tree": ModelMetadata(
        name="decision_tree",
        display_name="Decision Tree",
        description=(
            "A tree-based classifier that recursively partitions "
            "features using decision rules."
        ),
        family="tree",
        supports_predict_proba=True,
        supports_decision_function=False,
        supports_sparse_input=True,
        recommends_feature_scaling=False,
    ),
    "random_forest": ModelMetadata(
        name="random_forest",
        display_name="Random Forest",
        description=(
            "An ensemble classifier that combines multiple " "decision trees."
        ),
        family="ensemble",
        supports_predict_proba=True,
        supports_decision_function=False,
        supports_sparse_input=True,
        recommends_feature_scaling=False,
    ),
    "svm": ModelMetadata(
        name="svm",
        display_name="Support Vector Machine",
        description=(
            "A margin-based classifier supporting linear " "and nonlinear kernels."
        ),
        family="margin_based",
        supports_predict_proba=False,
        supports_decision_function=True,
        supports_sparse_input=True,
        recommends_feature_scaling=True,
    ),
}


def get_supported_models() -> tuple[ModelName, ...]:
    """Return all supported algorithm identifiers."""

    return SUPPORTED_MODELS


def get_model_metadata(
    model_name: ModelName,
) -> ModelMetadata:
    """Retrieve metadata for a supported algorithm."""

    if model_name not in MODEL_REGISTRY:
        raise ModelRegistryError(f"Unsupported model: {model_name}.")

    return MODEL_REGISTRY[model_name]


def get_model_hyperparameters(
    model_name: ModelName,
    config: TrainingConfig,
) -> dict:
    """Retrieve validated algorithm-specific hyperparameters."""

    get_model_metadata(model_name)

    model_config = getattr(
        config.hyperparameters,
        model_name,
    )

    return model_config.model_dump()


def build_estimator(
    model_name: ModelName,
    config: TrainingConfig,
) -> BaseEstimator:
    """Construct a fresh, unfitted classification estimator."""

    parameters = get_model_hyperparameters(
        model_name=model_name,
        config=config,
    )

    random_state = config.random_state

    if model_name == "logistic_regression":
        return LogisticRegression(
            **parameters,
            solver="lbfgs",
            random_state=random_state,
        )

    if model_name == "knn":
        return KNeighborsClassifier(
            **parameters,
            algorithm="auto",
            n_jobs=1,
        )

    if model_name == "decision_tree":
        return DecisionTreeClassifier(
            **parameters,
            random_state=random_state,
        )

    if model_name == "random_forest":
        return RandomForestClassifier(
            **parameters,
            random_state=random_state,
            n_jobs=1,
        )

    if model_name == "svm":
        return SVC(
            **parameters,
            random_state=random_state,
            cache_size=200,
            decision_function_shape="ovr",
        )

    raise ModelRegistryError(f"Unsupported model: {model_name}.")


def build_selected_estimators(
    config: TrainingConfig,
) -> dict[ModelName, BaseEstimator]:
    """Construct fresh estimators for all selected algorithms."""

    return {
        model_name: build_estimator(
            model_name=model_name,
            config=config,
        )
        for model_name in config.selected_models
    }
