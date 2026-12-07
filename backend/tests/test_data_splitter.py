import numpy as np
import pandas as pd
import pytest

from sklearn.datasets import load_iris

from app.ml_engine.data_splitter import (
    DataPreparationError,
    FeatureSchema,
    PreparedData,
    validate_dataframe,
    validate_target,
    select_features,
    identify_feature_types,
    validate_split_feasibility,
    prepare_classification_data,
)

from app.schemas.preprocessing import (
    DataPreparationConfig,
    DataSplitConfig,
    FeatureSelectionConfig,
)


@pytest.fixture
def iris_dataframe():
    iris = load_iris(as_frame=True)

    dataframe = iris.data.copy()

    dataframe["Id"] = range(1, len(dataframe) + 1)

    dataframe["Species"] = iris.target.map(dict(enumerate(iris.target_names)))

    return dataframe


@pytest.fixture
def iris_config():
    return DataPreparationConfig(
        feature_selection={
            "target_column": "Species",
            "excluded_columns": ["Id"],
        }
    )


@pytest.fixture
def mixed_dataframe():
    return pd.DataFrame(
        {
            "CustomerId": range(1, 21),
            "Age": np.arange(20, 40),
            "Salary": np.arange(20) * 1000.0,
            "Department": ["IT", "HR"] * 10,
            "IsActive": [True, False] * 10,
            "Churn": ["Yes", "No"] * 10,
        }
    )


# Dataset structure validation


def test_valid_dataframe(iris_dataframe):
    validate_dataframe(iris_dataframe)


@pytest.mark.parametrize(
    "dataframe",
    [
        None,
        [],
        pd.DataFrame(),
        pd.DataFrame(columns=["Age", "Target"]),
        pd.DataFrame(
            [[1, 2]],
            columns=["Age", "Age"],
        ),
        pd.DataFrame({1: [10]}),
        pd.DataFrame({" ": [10]}),
        pd.DataFrame(
            {"Age": [20, 30]},
            index=[0, 0],
        ),
    ],
)
def test_invalid_dataframe(dataframe):
    with pytest.raises(DataPreparationError):
        validate_dataframe(dataframe)


# Classification target validation


@pytest.mark.parametrize(
    "values",
    [
        ["Yes", "No"] * 5,
        [0, 1] * 5,
        [True, False] * 5,
        [0.0, 1.0] * 5,
        ["A", "B", "C"] * 5,
        [0, 1, 2] * 5,
    ],
)
def test_valid_classification_target(values):
    target = pd.Series(values)

    labels = validate_target(target)

    assert set(labels) == set(values)


@pytest.mark.parametrize(
    "values",
    [
        [],
        ["Yes"] * 10,
        ["Yes", "No", None],
        [0, 1, np.nan],
        [0, 1, np.inf],
        [0, 1, -np.inf],
        [0.1, 0.2, 0.3] * 3,
        [1 + 2j, 2 + 3j] * 3,
        ["Majority"] * 10 + ["Minority"],
        list(range(101)) * 2,
    ],
)
def test_invalid_classification_target(values):
    target = pd.Series(values)

    with pytest.raises(DataPreparationError):
        validate_target(target)


def test_unused_target_categories_ignored():
    target = pd.Series(
        pd.Categorical(
            ["A", "B", "A", "B"],
            categories=["A", "B", "Unused"],
        )
    )

    labels = validate_target(target)

    assert set(labels) == {"A", "B"}


# Feature selection


def test_select_features(
    iris_dataframe,
    iris_config,
):
    X, y = select_features(
        iris_dataframe,
        iris_config.feature_selection,
    )

    assert X.shape == (150, 4)
    assert y.shape == (150,)

    assert "Id" not in X.columns
    assert "Species" not in X.columns
    assert y.name == "Species"


def test_feature_order_preserved(
    mixed_dataframe,
):
    config = FeatureSelectionConfig(
        target_column="Churn",
        excluded_columns=["CustomerId"],
    )

    X, _ = select_features(
        mixed_dataframe,
        config,
    )

    assert list(X.columns) == [
        "Age",
        "Salary",
        "Department",
        "IsActive",
    ]


def test_unknown_target(iris_dataframe):
    config = FeatureSelectionConfig(target_column="Unknown")

    with pytest.raises(
        DataPreparationError,
        match="Target column does not exist",
    ):
        select_features(
            iris_dataframe,
            config,
        )


def test_unknown_excluded_column(
    iris_dataframe,
):
    config = FeatureSelectionConfig(
        target_column="Species",
        excluded_columns=["Unknown"],
    )

    with pytest.raises(
        DataPreparationError,
        match="Excluded columns do not exist",
    ):
        select_features(
            iris_dataframe,
            config,
        )


def test_no_remaining_features():
    dataframe = pd.DataFrame(
        {
            "Id": [1, 2, 3, 4],
            "Target": ["A", "B", "A", "B"],
        }
    )

    config = FeatureSelectionConfig(
        target_column="Target",
        excluded_columns=["Id"],
    )

    with pytest.raises(
        DataPreparationError,
        match="At least one feature",
    ):
        select_features(dataframe, config)


def test_feature_selection_does_not_mutate_input(
    iris_dataframe,
    iris_config,
):
    original = iris_dataframe.copy(deep=True)

    X, y = select_features(
        iris_dataframe,
        iris_config.feature_selection,
    )

    X.iloc[0, 0] = 999
    y.iloc[0] = "Modified"

    pd.testing.assert_frame_equal(
        iris_dataframe,
        original,
    )


# Feature type identification


def test_identify_mixed_feature_types(
    mixed_dataframe,
):
    config = FeatureSelectionConfig(
        target_column="Churn",
        excluded_columns=["CustomerId"],
    )

    X, _ = select_features(
        mixed_dataframe,
        config,
    )

    schema = identify_feature_types(X)

    assert isinstance(schema, FeatureSchema)

    assert schema.numerical_columns == (
        "Age",
        "Salary",
    )

    assert schema.categorical_columns == ("Department",)

    assert schema.boolean_columns == ("IsActive",)


def test_nullable_feature_types():
    dataframe = pd.DataFrame(
        {
            "Integer": pd.Series(
                [1, None],
                dtype="Int64",
            ),
            "Float": pd.Series(
                [1.5, None],
                dtype="Float64",
            ),
            "Text": pd.Series(
                ["A", None],
                dtype="string",
            ),
            "Boolean": pd.Series(
                [True, None],
                dtype="boolean",
            ),
        }
    )

    schema = identify_feature_types(dataframe)

    assert schema.numerical_columns == (
        "Integer",
        "Float",
    )

    assert schema.categorical_columns == ("Text",)

    assert schema.boolean_columns == ("Boolean",)


def test_categorical_dtype():
    dataframe = pd.DataFrame({"Category": pd.Categorical(["A", "B"])})

    schema = identify_feature_types(dataframe)

    assert schema.categorical_columns == ("Category",)


@pytest.mark.parametrize(
    "values",
    [
        [1 + 2j, 3 + 4j],
        pd.date_range(
            "2025-01-01",
            periods=2,
        ),
        pd.to_timedelta(
            [1, 2],
            unit="days",
        ),
    ],
)
def test_unsupported_feature_types(values):
    dataframe = pd.DataFrame({"Feature": values})

    with pytest.raises(DataPreparationError):
        identify_feature_types(dataframe)


# Split feasibility


def test_valid_split_feasibility():
    target = pd.Series(["A", "B"] * 10)

    validate_split_feasibility(
        target,
        DataSplitConfig(),
    )


def test_test_partition_too_small():
    target = pd.Series(["A", "B", "C"] * 2)

    with pytest.raises(
        DataPreparationError,
        match="Test partition is too small",
    ):
        validate_split_feasibility(
            target,
            DataSplitConfig(test_size=0.1),
        )


def test_rare_class_rejected():
    target = pd.Series(["A"] * 19 + ["B"])

    with pytest.raises(
        DataPreparationError,
        match="at least two samples",
    ):
        validate_split_feasibility(
            target,
            DataSplitConfig(),
        )


# Complete preparation workflow


def test_prepare_iris(
    iris_dataframe,
    iris_config,
):
    prepared = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    assert isinstance(prepared, PreparedData)

    assert prepared.train_size == 120
    assert prepared.test_size == 30
    assert prepared.total_size == 150
    assert prepared.feature_count == 4
    assert prepared.class_count == 3

    assert prepared.target_column == "Species"
    assert prepared.excluded_columns == ("Id",)
    assert prepared.config == iris_config


def test_iris_stratification(
    iris_dataframe,
    iris_config,
):
    prepared = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    assert prepared.y_train.value_counts().to_dict() == {
        "setosa": 40,
        "versicolor": 40,
        "virginica": 40,
    }

    assert prepared.y_test.value_counts().to_dict() == {
        "setosa": 10,
        "versicolor": 10,
        "virginica": 10,
    }


def test_partitions_are_disjoint(
    iris_dataframe,
    iris_config,
):
    prepared = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    train_indices = set(prepared.X_train.index)
    test_indices = set(prepared.X_test.index)

    assert train_indices.isdisjoint(test_indices)

    assert train_indices | test_indices == set(iris_dataframe.index)


def test_feature_target_alignment(
    iris_dataframe,
    iris_config,
):
    prepared = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    assert prepared.X_train.index.equals(prepared.y_train.index)

    assert prepared.X_test.index.equals(prepared.y_test.index)


def test_split_is_reproducible(
    iris_dataframe,
    iris_config,
):
    first = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    second = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    pd.testing.assert_frame_equal(
        first.X_train,
        second.X_train,
    )

    pd.testing.assert_frame_equal(
        first.X_test,
        second.X_test,
    )

    pd.testing.assert_series_equal(
        first.y_train,
        second.y_train,
    )

    pd.testing.assert_series_equal(
        first.y_test,
        second.y_test,
    )


def test_different_random_states(
    iris_dataframe,
    iris_config,
):
    first = prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    second_config = DataPreparationConfig(
        feature_selection=iris_config.feature_selection,
        split=DataSplitConfig(random_state=100),
    )

    second = prepare_classification_data(
        iris_dataframe,
        second_config,
    )

    assert set(first.X_train.index) != set(second.X_train.index)


@pytest.mark.parametrize(
    "test_size, expected_test_rows",
    [
        (0.1, 15),
        (0.2, 30),
        (0.3, 45),
        (0.4, 60),
    ],
)
def test_configurable_split_size(
    iris_dataframe,
    iris_config,
    test_size,
    expected_test_rows,
):
    config = DataPreparationConfig(
        feature_selection=iris_config.feature_selection,
        split=DataSplitConfig(test_size=test_size),
    )

    prepared = prepare_classification_data(
        iris_dataframe,
        config,
    )

    assert prepared.test_size == expected_test_rows

    assert prepared.train_size == (150 - expected_test_rows)


def test_preparation_preserves_original_dataset(
    iris_dataframe,
    iris_config,
):
    original = iris_dataframe.copy(deep=True)

    prepare_classification_data(
        iris_dataframe,
        iris_config,
    )

    pd.testing.assert_frame_equal(
        iris_dataframe,
        original,
    )


def test_prepare_mixed_dataset(
    mixed_dataframe,
):
    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Churn",
            "excluded_columns": ["CustomerId"],
        }
    )

    prepared = prepare_classification_data(
        mixed_dataframe,
        config,
    )

    assert prepared.train_size == 16
    assert prepared.test_size == 4

    assert prepared.feature_count == 4
    assert prepared.class_count == 2

    assert prepared.feature_schema.boolean_columns == ("IsActive",)


def test_missing_feature_values_preserved():
    dataframe = pd.DataFrame(
        {
            "Age": [20, np.nan] * 10,
            "Department": ["IT", None] * 10,
            "Target": ["A", "B"] * 10,
        }
    )

    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Target",
        }
    )

    prepared = prepare_classification_data(
        dataframe,
        config,
    )

    combined = pd.concat(
        [
            prepared.X_train,
            prepared.X_test,
        ]
    ).sort_index()

    pd.testing.assert_frame_equal(
        combined,
        dataframe.drop(columns=["Target"]),
    )


def test_imbalanced_split_preserves_classes():
    dataframe = pd.DataFrame(
        {
            "Feature": range(100),
            "Target": ["A"] * 80 + ["B"] * 20,
        }
    )

    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Target",
        }
    )

    prepared = prepare_classification_data(
        dataframe,
        config,
    )

    assert prepared.y_train.value_counts().to_dict() == {
        "A": 64,
        "B": 16,
    }

    assert prepared.y_test.value_counts().to_dict() == {
        "A": 16,
        "B": 4,
    }


def test_extreme_imbalance_rejected():
    dataframe = pd.DataFrame(
        {
            "Feature": range(100),
            "Target": ["A"] * 98 + ["B"] * 2,
        }
    )

    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Target",
        }
    )

    with pytest.raises(
        DataPreparationError,
        match="does not contain every target class",
    ):
        prepare_classification_data(
            dataframe,
            config,
        )
