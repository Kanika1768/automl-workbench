from dataclasses import FrozenInstanceError

import numpy as np
import pytest

from sklearn.base import clone, is_classifier
from sklearn.datasets import load_iris
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier
from sklearn.utils.validation import check_is_fitted
from sklearn.exceptions import NotFittedError

from app.schemas.training import (
    SUPPORTED_MODELS,
    ExperimentConfig,
    TrainingConfig,
)

from app.ml_engine.model_registry import (
    MODEL_REGISTRY,
    ModelMetadata,
    ModelRegistryError,
    get_supported_models,
    get_model_metadata,
    get_model_hyperparameters,
    build_estimator,
    build_selected_estimators,
)

from app.ml_engine.data_splitter import (
    prepare_classification_data,
)

from app.ml_engine.preprocessing import (
    build_model_pipeline,
)

ESTIMATOR_CLASSES = {
    "logistic_regression": LogisticRegression,
    "knn": KNeighborsClassifier,
    "decision_tree": DecisionTreeClassifier,
    "random_forest": RandomForestClassifier,
    "svm": SVC,
}


@pytest.fixture
def training_config():
    return TrainingConfig()


@pytest.fixture
def prepared_iris():
    iris = load_iris(as_frame=True)

    dataframe = iris.data.copy()
    dataframe["Target"] = iris.target

    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            }
        }
    )

    prepared = prepare_classification_data(
        dataframe,
        config.data_preparation,
    )

    return prepared, config


# Registry and metadata


def test_supported_models():
    assert get_supported_models() == SUPPORTED_MODELS
    assert len(get_supported_models()) == 5


def test_registry_matches_supported_models():
    assert set(MODEL_REGISTRY) == set(SUPPORTED_MODELS)


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_model_metadata(model_name):
    metadata = get_model_metadata(model_name)

    assert isinstance(metadata, ModelMetadata)
    assert metadata.name == model_name
    assert metadata.display_name
    assert metadata.description
    assert metadata.family
    assert metadata.supports_sparse_input is True


def test_metadata_is_immutable():
    metadata = get_model_metadata("random_forest")

    with pytest.raises(FrozenInstanceError):
        metadata.display_name = "Modified"


@pytest.mark.parametrize(
    "model_name, expected",
    [
        ("logistic_regression", True),
        ("knn", True),
        ("decision_tree", False),
        ("random_forest", False),
        ("svm", True),
    ],
)
def test_scaling_recommendation(model_name, expected):
    metadata = get_model_metadata(model_name)

    assert metadata.recommends_feature_scaling is expected


# Unsupported models


@pytest.mark.parametrize(
    "model_name",
    ["unknown", "xgboost", "", "RandomForest"],
)
def test_unsupported_metadata(model_name):
    with pytest.raises(ModelRegistryError):
        get_model_metadata(model_name)


def test_unsupported_estimator(training_config):
    with pytest.raises(ModelRegistryError):
        build_estimator("unknown", training_config)


def test_unsupported_hyperparameters(training_config):
    with pytest.raises(ModelRegistryError):
        get_model_hyperparameters(
            "unknown",
            training_config,
        )


# Hyperparameter retrieval


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_hyperparameter_retrieval(
    model_name,
    training_config,
):
    parameters = get_model_hyperparameters(
        model_name,
        training_config,
    )

    expected = getattr(
        training_config.hyperparameters,
        model_name,
    ).model_dump()

    assert parameters == expected


def test_hyperparameter_dictionary_is_independent(
    training_config,
):
    parameters = get_model_hyperparameters(
        "knn",
        training_config,
    )

    parameters["n_neighbors"] = 99

    assert training_config.hyperparameters.knn.n_neighbors == 5


# Estimator construction


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_estimator_type(model_name, training_config):
    estimator = build_estimator(
        model_name,
        training_config,
    )

    assert isinstance(
        estimator,
        ESTIMATOR_CLASSES[model_name],
    )

    assert is_classifier(estimator)


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_estimator_is_unfitted(
    model_name,
    training_config,
):
    estimator = build_estimator(
        model_name,
        training_config,
    )

    with pytest.raises(NotFittedError):
        check_is_fitted(estimator)


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_fresh_estimator_instances(
    model_name,
    training_config,
):
    first = build_estimator(
        model_name,
        training_config,
    )

    second = build_estimator(
        model_name,
        training_config,
    )

    assert first is not second
    assert first.get_params() == second.get_params()


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_estimator_is_cloneable(
    model_name,
    training_config,
):
    estimator = build_estimator(
        model_name,
        training_config,
    )

    cloned = clone(estimator)

    assert cloned is not estimator
    assert type(cloned) is type(estimator)
    assert cloned.get_params() == estimator.get_params()


# Custom hyperparameters


@pytest.mark.parametrize(
    "model_name, parameters",
    [
        (
            "logistic_regression",
            {
                "C": 0.5,
                "max_iter": 2000,
                "class_weight": "balanced",
            },
        ),
        (
            "knn",
            {
                "n_neighbors": 7,
                "weights": "distance",
                "p": 1,
            },
        ),
        (
            "decision_tree",
            {
                "criterion": "entropy",
                "max_depth": 10,
                "min_samples_split": 4,
                "min_samples_leaf": 2,
                "class_weight": "balanced",
            },
        ),
        (
            "random_forest",
            {
                "n_estimators": 200,
                "criterion": "entropy",
                "max_depth": 15,
                "min_samples_split": 4,
                "min_samples_leaf": 2,
                "class_weight": "balanced",
            },
        ),
        (
            "svm",
            {
                "C": 2.0,
                "kernel": "poly",
                "gamma": 0.1,
                "degree": 4,
                "class_weight": "balanced",
            },
        ),
    ],
)
def test_custom_estimator_hyperparameters(
    model_name,
    parameters,
):
    config = TrainingConfig(
        selected_models=[model_name],
        hyperparameters={
            model_name: parameters,
        },
    )

    estimator = build_estimator(
        model_name,
        config,
    )

    actual_parameters = estimator.get_params()

    for key, value in parameters.items():
        assert actual_parameters[key] == value


@pytest.mark.parametrize(
    "model_name",
    [
        "logistic_regression",
        "decision_tree",
        "random_forest",
        "svm",
    ],
)
def test_random_state_propagation(model_name):
    config = TrainingConfig(
        random_state=123,
    )

    estimator = build_estimator(
        model_name,
        config,
    )

    assert estimator.random_state == 123


@pytest.mark.parametrize(
    "model_name",
    ["knn", "random_forest"],
)
def test_controlled_parallelism(
    model_name,
    training_config,
):
    estimator = build_estimator(
        model_name,
        training_config,
    )

    assert estimator.n_jobs == 1


def test_logistic_regression_solver(training_config):
    estimator = build_estimator(
        "logistic_regression",
        training_config,
    )

    assert estimator.solver == "lbfgs"


def test_svm_configuration(training_config):
    estimator = build_estimator(
        "svm",
        training_config,
    )

    assert estimator.cache_size == 200
    assert estimator.decision_function_shape == "ovr"


# Selected estimators


def test_build_all_selected_estimators(training_config):
    estimators = build_selected_estimators(training_config)

    assert tuple(estimators) == SUPPORTED_MODELS
    assert len(estimators) == 5


def test_build_selected_estimators_preserves_order():
    config = TrainingConfig(
        selected_models=[
            "random_forest",
            "knn",
            "svm",
        ]
    )

    estimators = build_selected_estimators(config)

    assert tuple(estimators) == config.selected_models


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_build_single_selected_estimator(model_name):
    config = TrainingConfig(selected_models=[model_name])

    estimators = build_selected_estimators(config)

    assert tuple(estimators) == (model_name,)


def test_selected_estimators_are_independent(
    training_config,
):
    first = build_selected_estimators(training_config)
    second = build_selected_estimators(training_config)

    for model_name in SUPPORTED_MODELS:
        assert first[model_name] is not second[model_name]


# Actual training and pipeline compatibility


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_registered_model_pipeline(
    model_name,
    prepared_iris,
):
    prepared, config = prepared_iris

    estimator = build_estimator(
        model_name,
        config.training,
    )

    pipeline = build_model_pipeline(
        estimator=estimator,
        schema=prepared.feature_schema,
        config=config.data_preparation.preprocessing,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    predictions = pipeline.predict(prepared.X_test)

    assert len(predictions) == prepared.test_size

    assert set(predictions).issubset(set(prepared.class_labels))

    check_is_fitted(pipeline.named_steps["model"])


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_model_capabilities_match_metadata(
    model_name,
    prepared_iris,
):
    prepared, config = prepared_iris

    estimator = build_estimator(
        model_name,
        config.training,
    )

    pipeline = build_model_pipeline(
        estimator=estimator,
        schema=prepared.feature_schema,
        config=config.data_preparation.preprocessing,
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    metadata = get_model_metadata(model_name)

    assert hasattr(pipeline, "predict_proba") == metadata.supports_predict_proba

    assert hasattr(pipeline, "decision_function") == metadata.supports_decision_function

    if metadata.supports_predict_proba:
        probabilities = pipeline.predict_proba(prepared.X_test)

        assert probabilities.shape == (
            prepared.test_size,
            prepared.class_count,
        )

        assert np.isfinite(probabilities).all()

        assert np.allclose(
            probabilities.sum(axis=1),
            1.0,
        )

    if metadata.supports_decision_function:
        scores = pipeline.decision_function(prepared.X_test)

        assert scores.shape[0] == prepared.test_size
        assert np.isfinite(scores).all()


def test_svm_training_without_future_warning(
    prepared_iris,
):
    prepared, config = prepared_iris

    estimator = build_estimator(
        "svm",
        config.training,
    )

    pipeline = build_model_pipeline(
        estimator=estimator,
        schema=prepared.feature_schema,
        config=config.data_preparation.preprocessing,
    )

    import warnings

    with warnings.catch_warnings():
        warnings.simplefilter(
            "error",
            FutureWarning,
        )

        pipeline.fit(
            prepared.X_train,
            prepared.y_train,
        )

        predictions = pipeline.predict(prepared.X_test)

    assert len(predictions) == prepared.test_size
