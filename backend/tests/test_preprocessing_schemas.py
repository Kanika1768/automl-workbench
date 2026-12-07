import pytest

from pydantic import ValidationError

from app.schemas.preprocessing import (
    PreprocessingConfig,
    DataSplitConfig,
    FeatureSelectionConfig,
    DataPreparationConfig,
)

# Default configuration tests


def test_default_preprocessing_config():
    config = PreprocessingConfig()

    assert config.numerical_imputation == "median"
    assert config.categorical_imputation == "most_frequent"
    assert config.numerical_scaling == "standard"
    assert config.categorical_fill_value == "__MISSING__"


def test_default_split_config():
    config = DataSplitConfig()

    assert config.test_size == 0.2
    assert config.random_state == 42


def test_default_feature_selection():
    config = FeatureSelectionConfig(target_column="Species")

    assert config.target_column == "Species"
    assert config.excluded_columns == ()


# Valid preprocessing strategies


@pytest.mark.parametrize(
    "strategy",
    ["mean", "median"],
)
def test_valid_numerical_imputation(strategy):
    config = PreprocessingConfig(numerical_imputation=strategy)

    assert config.numerical_imputation == strategy


@pytest.mark.parametrize(
    "strategy",
    ["most_frequent", "constant"],
)
def test_valid_categorical_imputation(strategy):
    config = PreprocessingConfig(categorical_imputation=strategy)

    assert config.categorical_imputation == strategy


@pytest.mark.parametrize(
    "scaler",
    ["standard", "minmax", "robust", "none"],
)
def test_valid_numerical_scaling(scaler):
    config = PreprocessingConfig(numerical_scaling=scaler)

    assert config.numerical_scaling == scaler


# Invalid preprocessing strategies


@pytest.mark.parametrize(
    "payload",
    [
        {"numerical_imputation": "invalid"},
        {"categorical_imputation": "invalid"},
        {"numerical_scaling": "invalid"},
        {"categorical_fill_value": ""},
        {"categorical_fill_value": "   "},
        {"categorical_fill_value": "x" * 101},
        {"unknown_option": True},
    ],
)
def test_invalid_preprocessing_config(payload):
    with pytest.raises(ValidationError):
        PreprocessingConfig(**payload)


# Train-test split validation


@pytest.mark.parametrize(
    "test_size",
    [0.1, 0.2, 0.3, 0.4],
)
def test_valid_test_size(test_size):
    config = DataSplitConfig(test_size=test_size)

    assert config.test_size == test_size


@pytest.mark.parametrize(
    "test_size",
    [
        -0.1,
        0,
        0.09,
        0.41,
        1.0,
        float("nan"),
        float("inf"),
        float("-inf"),
    ],
)
def test_invalid_test_size(test_size):
    with pytest.raises(ValidationError):
        DataSplitConfig(test_size=test_size)


@pytest.mark.parametrize(
    "random_state",
    [0, 42, 4294967295],
)
def test_valid_random_state(random_state):
    config = DataSplitConfig(random_state=random_state)

    assert config.random_state == random_state


@pytest.mark.parametrize(
    "random_state",
    [-1, 4294967296, 1.5, "42", True],
)
def test_invalid_random_state(random_state):
    with pytest.raises(ValidationError):
        DataSplitConfig(random_state=random_state)


# Feature selection validation


def test_valid_feature_exclusion():
    config = FeatureSelectionConfig(
        target_column="Species",
        excluded_columns=["Id", "RecordNumber"],
    )

    assert config.excluded_columns == (
        "Id",
        "RecordNumber",
    )


def test_exact_column_names_preserved():
    config = FeatureSelectionConfig(
        target_column=" Species ",
        excluded_columns=[" Customer ID "],
    )

    assert config.target_column == " Species "

    assert config.excluded_columns == (" Customer ID ",)


@pytest.mark.parametrize(
    "payload",
    [
        {"target_column": ""},
        {"target_column": "   "},
        {
            "target_column": "Species",
            "excluded_columns": ["Id", "Id"],
        },
        {
            "target_column": "Species",
            "excluded_columns": ["Species"],
        },
        {
            "target_column": "Species",
            "excluded_columns": [""],
        },
        {
            "target_column": "Species",
            "excluded_columns": ["   "],
        },
        {
            "target_column": "Species",
            "unknown_option": True,
        },
    ],
)
def test_invalid_feature_selection(payload):
    with pytest.raises(ValidationError):
        FeatureSelectionConfig(**payload)


# Complete configuration tests


def test_complete_default_configuration():
    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Species",
            "excluded_columns": ["Id"],
        }
    )

    assert config.feature_selection.target_column == "Species"
    assert config.feature_selection.excluded_columns == ("Id",)

    assert config.split.test_size == 0.2
    assert config.split.random_state == 42

    assert config.preprocessing.numerical_scaling == "standard"


def test_custom_complete_configuration():
    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Churn",
            "excluded_columns": ["CustomerId"],
        },
        split={
            "test_size": 0.3,
            "random_state": 100,
        },
        preprocessing={
            "numerical_imputation": "mean",
            "categorical_imputation": "constant",
            "numerical_scaling": "robust",
            "categorical_fill_value": "Unknown",
        },
    )

    assert config.feature_selection.target_column == "Churn"
    assert config.split.test_size == 0.3
    assert config.split.random_state == 100

    assert config.preprocessing.numerical_imputation == "mean"
    assert config.preprocessing.categorical_imputation == "constant"
    assert config.preprocessing.numerical_scaling == "robust"
    assert config.preprocessing.categorical_fill_value == "Unknown"


def test_configuration_json_round_trip():
    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Species",
            "excluded_columns": ["Id"],
        }
    )

    serialized = config.model_dump_json()

    restored = DataPreparationConfig.model_validate_json(serialized)

    assert restored == config


def test_missing_feature_selection_rejected():
    with pytest.raises(ValidationError):
        DataPreparationConfig()


def test_invalid_nested_configuration():
    with pytest.raises(ValidationError):
        DataPreparationConfig(
            feature_selection={
                "target_column": "Species",
            },
            split={
                "test_size": 0.9,
            },
        )


def test_unknown_top_level_field_rejected():
    with pytest.raises(ValidationError):
        DataPreparationConfig(
            feature_selection={
                "target_column": "Species",
            },
            unknown_option=True,
        )


# Configuration immutability tests


@pytest.mark.parametrize(
    "config, field, value",
    [
        (
            PreprocessingConfig(),
            "numerical_scaling",
            "robust",
        ),
        (
            DataSplitConfig(),
            "test_size",
            0.3,
        ),
        (
            FeatureSelectionConfig(target_column="Species"),
            "target_column",
            "Churn",
        ),
        (
            DataPreparationConfig(
                feature_selection={
                    "target_column": "Species",
                }
            ),
            "split",
            DataSplitConfig(test_size=0.3),
        ),
    ],
)
def test_configuration_is_immutable(
    config,
    field,
    value,
):
    with pytest.raises(ValidationError):
        setattr(config, field, value)
