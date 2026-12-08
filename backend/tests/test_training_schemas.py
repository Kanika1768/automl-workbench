import pytest

from pydantic import ValidationError

from app.schemas.training import (
    SUPPORTED_MODELS,
    LogisticRegressionConfig,
    KNNConfig,
    DecisionTreeConfig,
    RandomForestConfig,
    SVMConfig,
    ModelHyperparameters,
    CrossValidationConfig,
    TrainingConfig,
    ExperimentConfig,
)

# Default configurations


def test_default_logistic_regression_config():
    config = LogisticRegressionConfig()

    assert config.C == 1.0
    assert config.max_iter == 1000
    assert config.class_weight is None


def test_default_knn_config():
    config = KNNConfig()

    assert config.n_neighbors == 5
    assert config.weights == "uniform"
    assert config.p == 2


def test_default_decision_tree_config():
    config = DecisionTreeConfig()

    assert config.criterion == "gini"
    assert config.max_depth is None
    assert config.min_samples_split == 2
    assert config.min_samples_leaf == 1
    assert config.class_weight is None


def test_default_random_forest_config():
    config = RandomForestConfig()

    assert config.n_estimators == 100
    assert config.criterion == "gini"
    assert config.max_depth is None
    assert config.min_samples_split == 2
    assert config.min_samples_leaf == 1


def test_default_svm_config():
    config = SVMConfig()

    assert config.C == 1.0
    assert config.kernel == "rbf"
    assert config.gamma == "scale"
    assert config.degree == 3
    assert config.class_weight is None


def test_default_cross_validation_config():
    config = CrossValidationConfig()

    assert config.n_splits == 5
    assert config.random_state == 42


def test_default_training_config():
    config = TrainingConfig()

    assert config.selected_models == SUPPORTED_MODELS
    assert len(config.selected_models) == 5
    assert config.selection_metric == "f1_macro"
    assert config.random_state == 42

    assert isinstance(
        config.hyperparameters,
        ModelHyperparameters,
    )


# Logistic regression validation


@pytest.mark.parametrize(
    "values",
    [
        {"C": 0},
        {"C": -1},
        {"C": 1001},
        {"C": float("inf")},
        {"C": float("nan")},
        {"C": True},
        {"C": "1.0"},
        {"max_iter": 99},
        {"max_iter": 5001},
        {"max_iter": 1000.5},
        {"class_weight": "invalid"},
    ],
)
def test_invalid_logistic_regression_config(values):
    with pytest.raises(ValidationError):
        LogisticRegressionConfig(**values)


# KNN validation


@pytest.mark.parametrize(
    "values",
    [
        {"n_neighbors": 0},
        {"n_neighbors": 101},
        {"n_neighbors": True},
        {"n_neighbors": "5"},
        {"n_neighbors": 2.5},
        {"weights": "invalid"},
        {"p": 0},
        {"p": 3},
        {"p": True},
        {"p": "2"},
    ],
)
def test_invalid_knn_config(values):
    with pytest.raises(ValidationError):
        KNNConfig(**values)


# Decision tree validation


@pytest.mark.parametrize(
    "values",
    [
        {"criterion": "invalid"},
        {"max_depth": 0},
        {"max_depth": 101},
        {"min_samples_split": 1},
        {"min_samples_split": 101},
        {"min_samples_leaf": 0},
        {"min_samples_leaf": 101},
        {"class_weight": "invalid"},
    ],
)
def test_invalid_decision_tree_config(values):
    with pytest.raises(ValidationError):
        DecisionTreeConfig(**values)


# Random forest validation


@pytest.mark.parametrize(
    "values",
    [
        {"n_estimators": 9},
        {"n_estimators": 501},
        {"n_estimators": True},
        {"criterion": "invalid"},
        {"max_depth": 0},
        {"max_depth": 101},
        {"min_samples_split": 1},
        {"min_samples_leaf": 0},
        {"class_weight": "invalid"},
    ],
)
def test_invalid_random_forest_config(values):
    with pytest.raises(ValidationError):
        RandomForestConfig(**values)


# SVM validation


@pytest.mark.parametrize(
    "values",
    [
        {"C": 0},
        {"C": 1001},
        {"C": float("inf")},
        {"C": True},
        {"kernel": "invalid"},
        {"gamma": "invalid"},
        {"gamma": 0},
        {"gamma": -1},
        {"gamma": 1001},
        {"gamma": float("nan")},
        {"gamma": True},
        {"gamma": "0.1"},
        {"degree": 1},
        {"degree": 6},
        {"class_weight": "invalid"},
    ],
)
def test_invalid_svm_config(values):
    with pytest.raises(ValidationError):
        SVMConfig(**values)


# Cross-validation configuration


@pytest.mark.parametrize(
    "values",
    [
        {"n_splits": 1},
        {"n_splits": 11},
        {"n_splits": True},
        {"n_splits": "5"},
        {"random_state": -1},
        {"random_state": 4294967296},
        {"random_state": True},
    ],
)
def test_invalid_cross_validation_config(values):
    with pytest.raises(ValidationError):
        CrossValidationConfig(**values)


@pytest.mark.parametrize("n_splits", [2, 5, 10])
def test_valid_cross_validation_folds(n_splits):
    config = CrossValidationConfig(n_splits=n_splits)

    assert config.n_splits == n_splits


# Training configuration


@pytest.mark.parametrize(
    "values",
    [
        {"selected_models": []},
        {"selected_models": ["unknown"]},
        {"selected_models": ["knn", "knn"]},
        {"selection_metric": "invalid"},
        {"random_state": -1},
        {"random_state": 4294967296},
        {"random_state": True},
        {"unexpected_field": True},
    ],
)
def test_invalid_training_config(values):
    with pytest.raises(ValidationError):
        TrainingConfig(**values)


@pytest.mark.parametrize(
    "metric",
    [
        "accuracy",
        "precision_macro",
        "recall_macro",
        "f1_macro",
        "f1_weighted",
        "balanced_accuracy",
    ],
)
def test_supported_selection_metrics(metric):
    config = TrainingConfig(selection_metric=metric)

    assert config.selection_metric == metric


@pytest.mark.parametrize(
    "model",
    SUPPORTED_MODELS,
)
def test_single_model_selection(model):
    config = TrainingConfig(selected_models=[model])

    assert config.selected_models == (model,)


def test_multiple_model_selection_preserves_order():
    config = TrainingConfig(
        selected_models=[
            "random_forest",
            "logistic_regression",
            "knn",
        ]
    )

    assert config.selected_models == (
        "random_forest",
        "logistic_regression",
        "knn",
    )


def test_custom_hyperparameters():
    config = TrainingConfig(
        hyperparameters={
            "logistic_regression": {
                "C": 0.5,
                "max_iter": 2000,
                "class_weight": "balanced",
            },
            "knn": {
                "n_neighbors": 7,
                "weights": "distance",
                "p": 1,
            },
            "decision_tree": {
                "max_depth": 10,
            },
            "random_forest": {
                "n_estimators": 200,
                "max_depth": 15,
            },
            "svm": {
                "kernel": "linear",
                "C": 2.0,
                "gamma": 0.1,
            },
        }
    )

    parameters = config.hyperparameters

    assert parameters.logistic_regression.C == 0.5
    assert parameters.logistic_regression.max_iter == 2000

    assert parameters.knn.n_neighbors == 7
    assert parameters.knn.weights == "distance"
    assert parameters.knn.p == 1

    assert parameters.decision_tree.max_depth == 10

    assert parameters.random_forest.n_estimators == 200
    assert parameters.random_forest.max_depth == 15

    assert parameters.svm.kernel == "linear"
    assert parameters.svm.C == 2.0
    assert parameters.svm.gamma == 0.1


def test_invalid_nested_hyperparameters():
    with pytest.raises(ValidationError):
        TrainingConfig(
            hyperparameters={
                "knn": {
                    "n_neighbors": 0,
                }
            }
        )


def test_unknown_nested_hyperparameter_rejected():
    with pytest.raises(ValidationError):
        TrainingConfig(
            hyperparameters={
                "random_forest": {
                    "unknown_parameter": 10,
                }
            }
        )


def test_unknown_algorithm_configuration_rejected():
    with pytest.raises(ValidationError):
        ModelHyperparameters(unsupported_model={})


# Configuration immutability


def test_training_configuration_is_frozen():
    config = TrainingConfig()

    with pytest.raises(ValidationError):
        config.random_state = 100


def test_nested_configuration_is_frozen():
    config = TrainingConfig()

    with pytest.raises(ValidationError):
        config.hyperparameters.knn.n_neighbors = 10


# Experiment configuration


def test_experiment_requires_data_preparation():
    with pytest.raises(ValidationError):
        ExperimentConfig()


def test_default_experiment_training_configuration():
    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            }
        }
    )

    assert config.training == TrainingConfig()

    assert config.data_preparation.feature_selection.target_column == "Target"


def test_invalid_experiment_feature_selection():
    with pytest.raises(ValidationError):
        ExperimentConfig(
            data_preparation={
                "feature_selection": {
                    "target_column": "Target",
                    "excluded_columns": ["Target"],
                }
            }
        )


def test_experiment_random_states_are_independent():
    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            },
            "split": {
                "random_state": 10,
            },
        },
        training={
            "random_state": 20,
            "cross_validation": {
                "random_state": 30,
            },
        },
    )

    assert config.data_preparation.split.random_state == 10
    assert config.training.random_state == 20
    assert config.training.cross_validation.random_state == 30


def test_training_configuration_json_round_trip():
    config = TrainingConfig(
        selected_models=["knn", "random_forest"],
        selection_metric="accuracy",
        cross_validation={
            "n_splits": 3,
        },
    )

    restored = TrainingConfig.model_validate_json(config.model_dump_json())

    assert restored == config


def test_experiment_configuration_json_round_trip():
    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Species",
                "excluded_columns": ["Id"],
            },
            "split": {
                "test_size": 0.3,
            },
            "preprocessing": {
                "numerical_scaling": "robust",
            },
        },
        training={
            "selected_models": [
                "logistic_regression",
                "random_forest",
            ],
            "selection_metric": "f1_macro",
            "hyperparameters": {
                "random_forest": {
                    "n_estimators": 200,
                }
            },
        },
    )

    serialized = config.model_dump_json()

    restored = ExperimentConfig.model_validate_json(serialized)

    assert restored == config
