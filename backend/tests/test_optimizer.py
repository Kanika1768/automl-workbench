from dataclasses import replace

import numpy as np
import optuna
import pytest

from sklearn.datasets import load_iris

from app.ml_engine import model_selector
from app.ml_engine.data_splitter import (
    prepare_classification_data,
)
from app.ml_engine.model_selector import (
    CandidateResult,
    create_cv_splits,
    rank_candidates,
)
from app.ml_engine.optimizer import (
    optimize_candidate,
    suggest_trial_config,
)
from app.schemas.training import (
    ExperimentConfig,
    SUPPORTED_MODELS,
    TrainingConfig,
)


@pytest.fixture(scope="module")
def prepared_iris():
    dataset = load_iris(as_frame=True)

    dataframe = dataset.data.copy()
    dataframe["Target"] = dataset.target

    config = ExperimentConfig(
        data_preparation={
            "feature_selection": {
                "target_column": "Target",
            },
        },
    )

    return prepare_classification_data(
        dataframe,
        config.data_preparation,
    )


@pytest.fixture
def training_config():
    return TrainingConfig(
        optimization={
            "enabled": True,
            "n_trials": 6,
            "timeout_seconds": 60,
        },
    )


def run_optimizer(
    prepared,
    config,
    model_name="logistic_regression",
):
    splits = create_cv_splits(
        prepared.X_train,
        prepared.y_train,
        config,
    )

    return optimize_candidate(
        model_name=model_name,
        X_train=prepared.X_train,
        y_train=prepared.y_train,
        feature_schema=prepared.feature_schema,
        preprocessing_config=prepared.config.preprocessing,
        training_config=config,
        cv_splits=splits,
    )


def make_candidate(
    model_name,
    config,
    *,
    score=0.8,
    status="success",
):
    successful = status == "success"

    return CandidateResult(
        model_name=model_name,
        status=status,
        selection_metric=config.selection_metric,
        hyperparameters=getattr(
            config.hyperparameters,
            model_name,
        ).model_dump(),
        fold_scores=(
            (score,) * config.cross_validation.n_splits
            if successful
            else ()
        ),
        mean_score=score if successful else None,
        std_score=0.0 if successful else None,
        duration_seconds=0.01,
        error_message=(
            None if successful else "Candidate unavailable."
        ),
    )


@pytest.mark.parametrize("model_name", SUPPORTED_MODELS)
def test_real_optimization(
    prepared_iris,
    training_config,
    model_name,
):
    snapshot = training_config.model_dump(mode="json")

    result = run_optimizer(
        prepared_iris,
        training_config,
        model_name,
    )

    assert result.baseline.status == "success"
    assert result.best_candidate.status == "success"
    assert result.completed_trials == 6
    assert result.failed_trials == 0
    assert result.skipped_trials == 0

    assert (
        result.best_candidate.mean_score
        >= result.baseline.mean_score
    )

    candidates = (
        result.baseline,
        *(trial.result for trial in result.trials),
    )

    assert result.best_candidate == rank_candidates(
        candidates
    )[0]

    for candidate in candidates:
        assert len(candidate.fold_scores) == 5

        assert candidate.mean_score == pytest.approx(
            np.mean(candidate.fold_scores)
        )

        assert candidate.std_score == pytest.approx(
            np.std(candidate.fold_scores, ddof=0)
        )

    assert training_config.model_dump(
        mode="json"
    ) == snapshot


def test_disabled_optimization_rejected(prepared_iris):
    with pytest.raises(ValueError, match="disabled"):
        run_optimizer(
            prepared_iris,
            TrainingConfig(),
        )


def test_baseline_retained_when_trials_are_worse(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            score=0.9 if len(calls) == 1 else 0.7,
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert len(calls) == 7
    assert result.best_candidate is result.baseline
    assert result.best_trial_number is None


def test_equal_scores_retain_baseline(
    monkeypatch,
    prepared_iris,
    training_config,
):
    def fake_evaluate(**kwargs):
        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            score=0.9,
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert result.best_candidate is result.baseline
    assert result.best_trial_number is None


def test_better_trial_selected(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        score = (
            0.95 if len(calls) == 3 else 0.8
        )

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            score=score,
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert result.best_trial_number == 1
    assert result.best_candidate.mean_score == 0.95
    assert result.best_candidate is result.trials[1].result


def test_failed_trials_do_not_discard_baseline(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            status="success" if len(calls) == 1 else "failed",
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert result.failed_trials == 6
    assert result.completed_trials == 0
    assert result.best_candidate is result.baseline
    assert result.best_trial_number is None


def test_resource_skipped_model_does_not_run_trials(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            status="skipped",
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
        model_name="svm",
    )

    assert len(calls) == 1
    assert result.trials == ()
    assert result.best_candidate.status == "skipped"


def test_knn_recovers_from_invalid_baseline_neighbors(
    prepared_iris,
    training_config,
):
    payload = training_config.model_dump()
    payload["hyperparameters"]["knn"]["n_neighbors"] = 100

    config = TrainingConfig.model_validate(payload)

    result = run_optimizer(
        prepared_iris,
        config,
        model_name="knn",
    )

    assert result.baseline.status == "skipped"
    assert result.best_candidate.status == "success"
    assert result.completed_trials == 6

    for trial in result.trials:
        assert (
            trial.result.hyperparameters["n_neighbors"]
            <= 50
        )


def test_memory_error_propagates(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        if len(calls) > 1:
            raise MemoryError("Simulated memory exhaustion")

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    with pytest.raises(MemoryError):
        run_optimizer(
            prepared_iris,
            training_config,
        )


def test_seeded_optimization_is_reproducible(
    prepared_iris,
    training_config,
):
    first = run_optimizer(
        prepared_iris,
        training_config,
    )

    second = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert len(first.trials) == len(second.trials) == 6

    for left, right in zip(first.trials, second.trials):
        assert left.trial_number == right.trial_number

        assert (
            left.result.hyperparameters
            == right.result.hyperparameters
        )

        assert left.result.fold_scores == pytest.approx(
            right.result.fold_scores,
            abs=1e-12,
            rel=0,
        )

    assert first.best_trial_number == second.best_trial_number

    assert (
        first.best_candidate.hyperparameters
        == second.best_candidate.hyperparameters
    )


@pytest.mark.parametrize("fold_size", [1, 3, 12, 100])
def test_knn_search_respects_fold_size(
    training_config,
    fold_size,
):
    trial = optuna.trial.FixedTrial({
        "n_neighbors": min(50, fold_size),
        "weights": "distance",
        "p": 2,
    })

    config = suggest_trial_config(
        trial,
        "knn",
        training_config,
        min_fold_train_size=fold_size,
    )

    assert (
        config.hyperparameters.knn.n_neighbors
        == min(50, fold_size)
    )


def test_lower_deviation_breaks_score_tie(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        candidate = make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            score=0.8,
        )

        if len(calls) == 1:
            return replace(
                candidate,
                fold_scores=(0.7, 0.9, 0.8, 0.8, 0.8),
                std_score=float(
                    np.std([0.7, 0.9, 0.8, 0.8, 0.8])
                ),
            )

        return candidate

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert result.best_trial_number == 0

    assert (
        result.best_candidate.std_score
        < result.baseline.std_score
    )


def test_unsuccessful_baseline_and_all_trials(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            status="failed",
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert len(calls) == 7

    assert result.baseline.status == "failed"

    assert result.completed_trials == 0
    assert result.failed_trials == 6
    assert result.skipped_trials == 0

    assert result.best_candidate is result.baseline

    assert result.best_candidate.status == "failed"
    assert result.best_candidate.mean_score is None
    assert result.best_candidate.std_score is None

    assert result.best_trial_number is None

    candidates = (
        result.baseline,
        *(trial.result for trial in result.trials),
    )

    assert not rank_candidates(candidates)


def test_partial_search_preserves_results_and_budget(
    monkeypatch,
    prepared_iris,
    training_config,
):
    calls = []
    captured_options = {}

    original_optimize = optuna.study.Study.optimize

    def fake_evaluate(**kwargs):
        calls.append(kwargs)

        scores = (0.8, 0.85, 0.95)

        return make_candidate(
            kwargs["model_name"],
            kwargs["training_config"],
            score=scores[len(calls) - 1],
        )

    def limited_optimize(
        study,
        objective,
        **kwargs,
    ):
        captured_options.update(kwargs)

        # Simulate a search ending before its full
        # requested trial budget is exhausted.

        kwargs["n_trials"] = 2

        return original_optimize(
            study,
            objective,
            **kwargs,
        )

    monkeypatch.setattr(
        model_selector,
        "evaluate_candidate",
        fake_evaluate,
    )

    monkeypatch.setattr(
        optuna.study.Study,
        "optimize",
        limited_optimize,
    )

    result = run_optimizer(
        prepared_iris,
        training_config,
    )

    assert captured_options["n_trials"] == 6

    assert captured_options["timeout"] == (
        training_config.optimization.timeout_seconds
    )

    assert captured_options["n_jobs"] == 1

    assert len(calls) == 3

    assert result.requested_trials == 6
    assert result.timeout_seconds == 60

    assert len(result.trials) == 2

    assert result.completed_trials == 2
    assert result.failed_trials == 0
    assert result.skipped_trials == 0

    assert tuple(
        trial.trial_number
        for trial in result.trials
    ) == (0, 1)

    assert result.best_trial_number == 1

    assert result.best_candidate is (
        result.trials[1].result
    )

    assert result.best_candidate.mean_score == 0.95

    assert result.best_candidate.mean_score > (
        result.baseline.mean_score
    )
