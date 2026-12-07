import joblib
import numpy as np
import pandas as pd
import pytest

from scipy.sparse import issparse

from sklearn.base import clone
from sklearn.datasets import load_iris
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import (
    StratifiedKFold,
    cross_validate,
)
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from app.ml_engine.data_splitter import (
    FeatureSchema,
    identify_feature_types,
    prepare_classification_data,
)

from app.ml_engine.preprocessing import (
    MAX_CATEGORIES_PER_FEATURE,
    PreprocessingError,
    normalize_numerical_values,
    normalize_categorical_values,
    build_numerical_pipeline,
    build_categorical_pipeline,
    validate_feature_schema,
    build_preprocessor,
    build_model_pipeline,
)

from app.schemas.preprocessing import (
    DataPreparationConfig,
    PreprocessingConfig,
)


def to_dense(values):
    """Convert sparse output to a dense array for assertions."""

    return values.toarray() if issparse(values) else values


@pytest.fixture
def mixed_features():
    return pd.DataFrame(
        {
            "Age": [20, 30, np.nan, 40, 50, np.inf],
            "Salary": [
                20000,
                30000,
                40000,
                np.nan,
                50000,
                60000,
            ],
            "Department": [
                "IT",
                "HR",
                None,
                "IT",
                "Finance",
                "HR",
            ],
            "IsActive": pd.Series(
                [True, False, True, None, False, True],
                dtype="boolean",
            ),
        }
    )


@pytest.fixture
def iris_prepared():
    iris = load_iris(as_frame=True)

    dataframe = iris.data.copy()
    dataframe["Target"] = iris.target

    config = DataPreparationConfig(
        feature_selection={
            "target_column": "Target",
        }
    )

    return prepare_classification_data(
        dataframe,
        config,
    )


# Numerical normalization


def test_normalize_numerical_values():
    dataframe = pd.DataFrame(
        {
            "Value": [
                1.0,
                np.nan,
                np.inf,
                -np.inf,
                5.0,
            ]
        }
    )

    result = normalize_numerical_values(dataframe)

    assert result.dtype == np.float64

    assert result[0, 0] == 1.0
    assert result[4, 0] == 5.0

    assert np.isnan(result[1:4]).all()


def test_nullable_numerical_values():
    dataframe = pd.DataFrame(
        {
            "Integer": pd.Series(
                [1, None, 3],
                dtype="Int64",
            )
        }
    )

    result = normalize_numerical_values(dataframe)

    assert result[0, 0] == 1.0
    assert np.isnan(result[1, 0])
    assert result[2, 0] == 3.0


def test_invalid_numerical_values():
    dataframe = pd.DataFrame({"Value": ["invalid", "text"]})

    with pytest.raises(PreprocessingError):
        normalize_numerical_values(dataframe)


def test_numerical_normalization_preserves_input():
    dataframe = pd.DataFrame({"Value": [1.0, np.inf, np.nan]})

    original = dataframe.copy(deep=True)

    normalize_numerical_values(dataframe)

    pd.testing.assert_frame_equal(
        dataframe,
        original,
    )


# Categorical normalization


def test_normalize_categorical_values():
    dataframe = pd.DataFrame(
        {
            "Category": ["IT", None, "HR"],
            "Boolean": pd.Series(
                [True, False, None],
                dtype="boolean",
            ),
        }
    )

    result = normalize_categorical_values(dataframe)

    assert result[0, 0] == "IT"
    assert result[0, 1] == "True"
    assert result[1, 1] == "False"

    assert pd.isna(result[1, 0])
    assert pd.isna(result[2, 1])


def test_categorical_normalization_preserves_input():
    dataframe = pd.DataFrame({"Category": ["IT", None, "HR"]})

    original = dataframe.copy(deep=True)

    normalize_categorical_values(dataframe)

    pd.testing.assert_frame_equal(
        dataframe,
        original,
    )


# Numerical imputation


@pytest.mark.parametrize(
    "strategy, expected",
    [
        ("mean", 34.0),
        ("median", 2.0),
    ],
)
def test_numerical_imputation(strategy, expected):
    dataframe = pd.DataFrame({"Value": [1.0, 2.0, 99.0, np.nan]})

    config = PreprocessingConfig(
        numerical_imputation=strategy,
        numerical_scaling="none",
    )

    pipeline = build_numerical_pipeline(config)

    result = pipeline.fit_transform(dataframe)

    assert result[-1, 0] == pytest.approx(expected)

    assert np.isfinite(result).all()


def test_infinite_values_are_imputed():
    dataframe = pd.DataFrame({"Value": [10.0, 20.0, np.inf, -np.inf]})

    config = PreprocessingConfig(
        numerical_scaling="none",
    )

    pipeline = build_numerical_pipeline(config)

    result = pipeline.fit_transform(dataframe)

    np.testing.assert_allclose(
        result.ravel(),
        [10.0, 20.0, 15.0, 15.0],
    )


def test_all_missing_numerical_column_retained():
    dataframe = pd.DataFrame({"Value": [np.nan] * 5})

    pipeline = build_numerical_pipeline(PreprocessingConfig())

    result = pipeline.fit_transform(dataframe)

    assert result.shape == (5, 1)
    assert np.isfinite(result).all()


# Numerical scaling


@pytest.mark.parametrize(
    "strategy",
    ["standard", "minmax", "robust", "none"],
)
def test_numerical_scaling(strategy):
    dataframe = pd.DataFrame({"Value": [10.0, 20.0, 30.0, 40.0]})

    config = PreprocessingConfig(
        numerical_scaling=strategy,
    )

    pipeline = build_numerical_pipeline(config)

    result = pipeline.fit_transform(dataframe)

    assert result.shape == (4, 1)
    assert np.isfinite(result).all()

    if strategy == "standard":
        assert result.mean() == pytest.approx(0.0, abs=1e-10)
        assert result.std() == pytest.approx(1.0)

    elif strategy == "minmax":
        assert result.min() == pytest.approx(0.0)
        assert result.max() == pytest.approx(1.0)

    elif strategy == "robust":
        assert np.median(result) == pytest.approx(0.0)

        q1, q3 = np.percentile(result, [25, 75])

        assert q3 - q1 == pytest.approx(1.0)

    else:
        np.testing.assert_allclose(
            result.ravel(),
            [10.0, 20.0, 30.0, 40.0],
        )


@pytest.mark.parametrize(
    "strategy",
    ["standard", "minmax", "robust", "none"],
)
def test_constant_numerical_column(strategy):
    dataframe = pd.DataFrame({"Value": [10.0] * 5})

    pipeline = build_numerical_pipeline(PreprocessingConfig(numerical_scaling=strategy))

    result = pipeline.fit_transform(dataframe)

    assert result.shape == (5, 1)
    assert np.isfinite(result).all()


# Categorical preprocessing


def test_most_frequent_imputation():
    dataframe = pd.DataFrame({"Department": ["IT", "IT", "HR", None]})

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    result = to_dense(pipeline.fit_transform(dataframe))

    np.testing.assert_array_equal(
        result[0],
        result[-1],
    )


def test_constant_categorical_imputation():
    dataframe = pd.DataFrame({"Department": ["IT", "HR", None]})

    config = PreprocessingConfig(
        categorical_imputation="constant",
        categorical_fill_value="UNKNOWN",
    )

    pipeline = build_categorical_pipeline(config)

    result = pipeline.fit_transform(dataframe)

    categories = pipeline.named_steps["encoder"].categories_[0]

    assert "UNKNOWN" in categories
    assert result.shape == (3, 3)


def test_unseen_category_is_handled():
    train = pd.DataFrame({"Department": ["IT", "HR", "IT"]})

    test = pd.DataFrame({"Department": ["Marketing"]})

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    pipeline.fit(train)

    result = to_dense(pipeline.transform(test))

    assert result.shape == (1, 2)

    np.testing.assert_array_equal(
        result,
        [[0.0, 0.0]],
    )


@pytest.mark.parametrize(
    "strategy",
    ["most_frequent", "constant"],
)
def test_all_missing_categorical_column(strategy):
    dataframe = pd.DataFrame({"Department": [None] * 5})

    pipeline = build_categorical_pipeline(
        PreprocessingConfig(categorical_imputation=strategy)
    )

    result = to_dense(pipeline.fit_transform(dataframe))

    assert result.shape == (5, 1)
    assert np.isfinite(result).all()


def test_boolean_encoding():
    dataframe = pd.DataFrame(
        {
            "Active": pd.Series(
                [True, False, None, True],
                dtype="boolean",
            )
        }
    )

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    result = to_dense(pipeline.fit_transform(dataframe))

    assert result.shape == (4, 2)

    np.testing.assert_allclose(
        result.sum(axis=1),
        np.ones(4),
    )


def test_high_cardinality_encoding_is_bounded():
    dataframe = pd.DataFrame(
        {"Category": [f"Category_{index}" for index in range(500)]}
    )

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    result = pipeline.fit_transform(dataframe)

    assert result.shape == (
        500,
        MAX_CATEGORIES_PER_FEATURE,
    )

    assert issparse(result)


def test_unknown_category_uses_infrequent_group():
    dataframe = pd.DataFrame(
        {"Category": [f"Category_{index}" for index in range(500)]}
    )

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    pipeline.fit(dataframe)

    result = to_dense(pipeline.transform(pd.DataFrame({"Category": ["Unseen"]})))

    assert result.shape == (
        1,
        MAX_CATEGORIES_PER_FEATURE,
    )

    assert result.sum() == pytest.approx(1.0)


# Feature schema validation


def test_valid_feature_schema(mixed_features):
    schema = identify_feature_types(mixed_features)

    validate_feature_schema(schema)


@pytest.mark.parametrize(
    "schema",
    [
        FeatureSchema((), (), (), ()),
        FeatureSchema(
            ("Age", "Age"),
            ("Age",),
            (),
            (),
        ),
        FeatureSchema(
            ("Age",),
            ("Age",),
            ("Age",),
            (),
        ),
        FeatureSchema(
            ("Age", "Salary"),
            ("Age",),
            (),
            (),
        ),
        FeatureSchema(
            ("Age",),
            ("Salary",),
            (),
            (),
        ),
    ],
)
def test_invalid_feature_schema(schema):
    with pytest.raises(PreprocessingError):
        validate_feature_schema(schema)


# ColumnTransformer integration


def test_mixed_preprocessor(mixed_features):
    schema = identify_feature_types(mixed_features)

    preprocessor = build_preprocessor(
        schema,
        PreprocessingConfig(),
    )

    result = to_dense(preprocessor.fit_transform(mixed_features))

    assert result.shape == (6, 7)
    assert np.isfinite(result).all()


def test_numerical_only_preprocessor():
    dataframe = pd.DataFrame(
        {
            "Age": [20, 30, 40],
            "Salary": [1000, 2000, 3000],
        }
    )

    preprocessor = build_preprocessor(
        identify_feature_types(dataframe),
        PreprocessingConfig(),
    )

    result = preprocessor.fit_transform(dataframe)

    assert result.shape == (3, 2)


def test_categorical_only_preprocessor():
    dataframe = pd.DataFrame({"Department": ["IT", "HR", "IT"]})

    preprocessor = build_preprocessor(
        identify_feature_types(dataframe),
        PreprocessingConfig(),
    )

    result = preprocessor.fit_transform(dataframe)

    assert result.shape == (3, 2)


def test_boolean_only_preprocessor():
    dataframe = pd.DataFrame({"Active": [True, False, True]})

    preprocessor = build_preprocessor(
        identify_feature_types(dataframe),
        PreprocessingConfig(),
    )

    result = preprocessor.fit_transform(dataframe)

    assert result.shape == (3, 2)


def test_transformed_feature_names(mixed_features):
    preprocessor = build_preprocessor(
        identify_feature_types(mixed_features),
        PreprocessingConfig(),
    )

    preprocessor.fit(mixed_features)

    names = preprocessor.get_feature_names_out()

    assert len(names) == 7
    assert len(set(names)) == 7

    assert "numerical__Age" in names
    assert "numerical__Salary" in names
    assert "categorical__Department_IT" in names
    assert "categorical__IsActive_True" in names


def test_preprocessor_does_not_mutate_input(
    mixed_features,
):
    original = mixed_features.copy(deep=True)

    preprocessor = build_preprocessor(
        identify_feature_types(mixed_features),
        PreprocessingConfig(),
    )

    preprocessor.fit_transform(mixed_features)

    pd.testing.assert_frame_equal(
        mixed_features,
        original,
    )


def test_preprocessor_is_cloneable(mixed_features):
    preprocessor = build_preprocessor(
        identify_feature_types(mixed_features),
        PreprocessingConfig(),
    )

    cloned = clone(preprocessor)

    assert cloned is not preprocessor

    first = to_dense(preprocessor.fit_transform(mixed_features))

    second = to_dense(cloned.fit_transform(mixed_features))

    np.testing.assert_allclose(first, second)


# Holdout leakage prevention


def test_imputation_uses_training_statistics_only():
    train = pd.DataFrame({"Age": [10.0, 20.0, 30.0, np.nan]})

    test = pd.DataFrame({"Age": [10000.0, np.nan]})

    pipeline = build_numerical_pipeline(PreprocessingConfig(numerical_scaling="none"))

    pipeline.fit(train)

    result = pipeline.transform(test)

    assert result[1, 0] == pytest.approx(20.0)

    np.testing.assert_allclose(
        pipeline.named_steps["imputer"].statistics_,
        [20.0],
    )


def test_scaler_uses_training_statistics_only():
    train = pd.DataFrame({"Age": [10.0, 20.0, 30.0]})

    test = pd.DataFrame({"Age": [10000.0]})

    pipeline = build_numerical_pipeline(PreprocessingConfig())

    pipeline.fit(train)

    original_mean = pipeline.named_steps["scaler"].mean_.copy()

    pipeline.transform(test)

    np.testing.assert_allclose(
        original_mean,
        [20.0],
    )

    np.testing.assert_allclose(
        pipeline.named_steps["scaler"].mean_,
        original_mean,
    )


def test_encoder_does_not_learn_holdout_categories():
    train = pd.DataFrame({"Department": ["IT", "HR", "IT"]})

    test = pd.DataFrame({"Department": ["Marketing"]})

    pipeline = build_categorical_pipeline(PreprocessingConfig())

    pipeline.fit(train)
    pipeline.transform(test)

    categories = pipeline.named_steps["encoder"].categories_[0]

    assert set(categories) == {"IT", "HR"}
    assert "Marketing" not in categories


# Model compatibility


@pytest.mark.parametrize(
    "estimator",
    [
        LogisticRegression(max_iter=1000),
        KNeighborsClassifier(n_neighbors=3),
        DecisionTreeClassifier(random_state=42),
        RandomForestClassifier(
            n_estimators=10,
            random_state=42,
        ),
        SVC(),
    ],
)
def test_model_pipeline_compatibility(
    iris_prepared,
    estimator,
):
    pipeline = build_model_pipeline(
        estimator=estimator,
        schema=iris_prepared.feature_schema,
        config=PreprocessingConfig(),
    )

    pipeline.fit(
        iris_prepared.X_train,
        iris_prepared.y_train,
    )

    predictions = pipeline.predict(iris_prepared.X_test)

    assert len(predictions) == iris_prepared.test_size

    assert set(predictions).issubset(set(iris_prepared.class_labels))


@pytest.mark.parametrize(
    "estimator",
    [
        LogisticRegression(max_iter=1000),
        KNeighborsClassifier(n_neighbors=3),
        DecisionTreeClassifier(random_state=42),
        RandomForestClassifier(
            n_estimators=10,
            random_state=42,
        ),
        SVC(),
    ],
)
def test_model_compatibility_with_sparse_features(
    estimator,
):
    dataframe = pd.DataFrame(
        {
            "Age": np.arange(40, dtype=float),
            "Department": ["IT", "HR"] * 20,
            "Active": [True, False] * 20,
            "Target": ["A", "B"] * 20,
        }
    )

    prepared = prepare_classification_data(
        dataframe,
        DataPreparationConfig(feature_selection={"target_column": "Target"}),
    )

    pipeline = build_model_pipeline(
        estimator,
        prepared.feature_schema,
        PreprocessingConfig(),
    )

    pipeline.fit(
        prepared.X_train,
        prepared.y_train,
    )

    transformed = pipeline.named_steps["preprocessor"].transform(prepared.X_test)

    assert issparse(transformed)

    predictions = pipeline.predict(prepared.X_test)

    assert len(predictions) == prepared.test_size


# Cross-validation leakage prevention


def test_preprocessing_fitted_independently_in_cv():
    X = pd.DataFrame(
        {
            "Value": np.arange(30, dtype=float),
            "Category": [f"Category_{i}" for i in range(30)],
        }
    )

    y = pd.Series(["A", "B"] * 15)

    pipeline = build_model_pipeline(
        LogisticRegression(max_iter=1000),
        identify_feature_types(X),
        PreprocessingConfig(),
    )

    cv = StratifiedKFold(
        n_splits=3,
        shuffle=True,
        random_state=42,
    )

    splits = list(cv.split(X, y))

    results = cross_validate(
        pipeline,
        X,
        y,
        cv=splits,
        return_estimator=True,
        error_score="raise",
    )

    for estimator, (train_indices, test_indices) in zip(
        results["estimator"],
        splits,
    ):
        preprocessor = estimator.named_steps["preprocessor"]

        numerical = preprocessor.named_transformers_["numerical"]

        categorical = preprocessor.named_transformers_["categorical"]

        expected_mean = X.iloc[train_indices]["Value"].mean()

        np.testing.assert_allclose(
            numerical.named_steps["scaler"].mean_,
            [expected_mean],
        )

        learned_categories = set(categorical.named_steps["encoder"].categories_[0])

        training_categories = set(X.iloc[train_indices]["Category"])

        validation_categories = set(X.iloc[test_indices]["Category"])

        assert learned_categories == training_categories

        assert learned_categories.isdisjoint(validation_categories)


# Serialization and training-serving consistency


def test_preprocessor_serialization(
    mixed_features,
    tmp_path,
):
    preprocessor = build_preprocessor(
        identify_feature_types(mixed_features),
        PreprocessingConfig(),
    )

    preprocessor.fit(mixed_features)

    expected = to_dense(preprocessor.transform(mixed_features))

    path = tmp_path / "preprocessor.joblib"

    joblib.dump(preprocessor, path)

    restored = joblib.load(path)

    actual = to_dense(restored.transform(mixed_features))

    np.testing.assert_allclose(
        expected,
        actual,
    )


def test_complete_model_pipeline_serialization(
    iris_prepared,
    tmp_path,
):
    pipeline = build_model_pipeline(
        LogisticRegression(max_iter=1000),
        iris_prepared.feature_schema,
        PreprocessingConfig(),
    )

    pipeline.fit(
        iris_prepared.X_train,
        iris_prepared.y_train,
    )

    expected_predictions = pipeline.predict(iris_prepared.X_test)

    expected_probabilities = pipeline.predict_proba(iris_prepared.X_test)

    path = tmp_path / "model_pipeline.joblib"

    joblib.dump(pipeline, path)

    restored = joblib.load(path)

    np.testing.assert_array_equal(
        restored.predict(iris_prepared.X_test),
        expected_predictions,
    )

    np.testing.assert_allclose(
        restored.predict_proba(iris_prepared.X_test),
        expected_probabilities,
    )
