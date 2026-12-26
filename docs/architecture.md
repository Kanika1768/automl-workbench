# Architecture

[Back to README](../README.md)

AutoML Workbench uses a modular monolith. The frontend and backend are separate applications, but training, experiment management and inference share one backend rather than running as independent microservices. This keeps the ML workflow and its persistence logic together without introducing a distributed system before it is needed.

## System overview

```mermaid
flowchart LR
    UI[React workspace] --> API[FastAPI routers]
    API --> S[Application services]
    S --> ML[ML engine]
    S --> ORM[SQLAlchemy]
    ORM --> DB[(PostgreSQL)]
    S --> FS[Storage utilities]
    FS --> CSV[(CSV datasets)]
    FS --> ART[(Joblib pipelines)]
```

PostgreSQL stores the metadata and relationships needed to reconstruct an experiment. The actual CSV files and fitted pipelines live in separate filesystem directories. The frontend communicates through versioned REST APIs under `/api/v1`.

## Backend boundaries

| Location | Responsibility |
|---|---|
| `app/routers/` | HTTP endpoints, authentication dependencies and response handling |
| `app/schemas/` | Pydantic request and response contracts |
| `app/services/` | Ownership checks, workflow orchestration and persistence |
| `app/ml_engine/` | Data analysis, preprocessing, training, evaluation and inference |
| `app/models/` | SQLAlchemy models and database constraints |
| `app/core/` | Token handling, browser security and exception handling |
| `app/utils/` | CSV parsing, validation, dataset loading and artifact storage |
| `app/config.py` | Environment-based settings |
| `app/database.py` | Engine, connection pool and session lifecycle |

The service layer connects the ML engine to the database and storage. Keeping estimator logic out of HTTP handlers makes it possible to test ML behaviour independently of the web application.

## Database design

```mermaid
erDiagram
    USERS ||--o{ REFRESH_SESSIONS : owns
    USERS ||--o{ DATASETS : owns
    DATASETS ||--o{ EXPERIMENTS : configures
    EXPERIMENTS ||--o{ TRAINING_RUNS : records
    TRAINING_RUNS ||--o| REGISTERED_MODELS : produces
    USERS {
        uuid id PK
        string email UK
        string hashed_password
        boolean is_active
    }
    REFRESH_SESSIONS {
        uuid id PK
        uuid user_id FK
        uuid family_id
        string token_hash UK
        datetime expires_at
        datetime used_at
        datetime revoked_at
    }
    DATASETS {
        uuid id PK
        uuid user_id FK
        string storage_filename UK
        string sha256_checksum
        jsonb column_names
        jsonb column_types
        int row_count
        int column_count
    }
    EXPERIMENTS {
        uuid id PK
        uuid dataset_id FK
        jsonb configuration
        int last_model_version
    }
    TRAINING_RUNS {
        uuid id PK
        uuid experiment_id FK
        string status
        jsonb configuration_snapshot
        string dataset_checksum
        jsonb environment_metadata
        jsonb selection_result
        jsonb evaluation_result
        jsonb training_metadata
    }
    REGISTERED_MODELS {
        uuid id PK
        uuid training_run_id FK
        uuid experiment_id FK
        int version
        string artifact_filename UK
        string artifact_checksum
        jsonb class_labels
    }
```

The diagram shows selected columns rather than every field. The registered model's foreign key is composite: `(training_run_id, experiment_id)` references `(id, experiment_id)` in `training_runs`. There is no separate direct foreign key from `registered_models` to `experiments`.

### Constraints that matter

- Dataset ownership is recorded directly through `datasets.user_id`. Experiment, run and model ownership is resolved through the dataset relationship.
- A unique partial index on `training_runs.experiment_id` applies to pending and running runs. It prevents two active runs for the same experiment at the database level.
- A training run can register at most one model. The composite foreign key also prevents a model from referencing a run belonging to another experiment.
- `(experiment_id, version)` is unique. `experiments.last_model_version` retains the version counter even when a registered model is deleted.
- Successful training runs require complete selection, evaluation and training metadata. Failed runs require a bounded error message. Timestamp and status constraints prevent inconsistent lifecycle records.
- Refresh sessions have unique token hashes and a partial unique index allowing at most one unused, unrevoked token per family.

Dataset and user references use restrictive deletion where dependent datasets or experiments exist. Refresh sessions cascade on user deletion; training runs cascade on experiment deletion, subject to registered-model references and service-level deletion rules.

JSONB is used for structured configuration and result snapshots, while identifiers, relationships, statuses and version counters remain relational columns. Alembic manages schema changes; the verified migration head is `38892a6d46f3`.

## Dataset lifecycle

```mermaid
flowchart TD
    A[Authenticated CSV upload] --> B[Bounded file write]
    B --> C[CSV structure and content validation]
    C --> D[Metadata and SHA-256 checksum]
    D --> E[Persist dataset record]
    E --> F[Preview and EDA]
    E --> G[Experiment configuration]
```

Uploads are stored under internally generated filenames rather than user-supplied paths. Validation checks CSV structure, encoding, column names, record widths and configured size limits. Pandas is used to load the validated data and derive metadata.

Before ML operations, the dataset loader checks the stored file against its recorded size, checksum, shape and column names. The default limits are 50 MB, 100,000 rows and 200 columns. These are configurable application limits, not a substitute for HTTP request limits or deployment resource controls.

## Machine learning engine

| Module | Role |
|---|---|
| `eda.py` | Dataset statistics and target analysis |
| `data_splitter.py` | Training and held-out partitioning |
| `preprocessing.py` | Feature transformation pipelines |
| `model_registry.py` | Supported estimator definitions and parameters |
| `trainer.py` | Training workflow |
| `model_selector.py` | Cross-validation and candidate selection logic |
| `evaluator.py` | Classification evaluation |
| `predictor.py` | Inference with fitted pipelines |

### Training and model selection

```mermaid
flowchart TD
    A[Dataset and experiment configuration] --> B[Train-test split]
    B --> C[Training partition]
    B --> D[Held-out test partition]
    C --> E[Candidate pipelines]
    E --> F[Cross-validation on training data]
    F --> G[Compare configured metric]
    G --> H[Fit selected pipeline on training partition]
    H --> I[Final evaluation]
    D --> I
    I --> J[Persist run results and register model]
```

The supported estimators are Logistic Regression, K-Nearest Neighbors, Decision Tree, Random Forest and Support Vector Machine. Each candidate uses its configured hyperparameters. Selection compares candidates using cross-validation rather than an automated hyperparameter search.

The held-out partition does not participate in candidate selection. It is used to evaluate the selected pipeline after fitting on the training partition.

### Preprocessing

```mermaid
flowchart LR
    A[Selected features] --> N[Numerical normalization]
    A --> C[Categorical and boolean normalization]
    N --> NI[Imputation]
    NI --> NS[Optional scaling]
    C --> CI[Imputation]
    CI --> CE[One-hot encoding]
    NS --> CT[ColumnTransformer output]
    CE --> CT
    CT --> M[Classifier]
```

The preprocessing stage uses a `ColumnTransformer` inside a scikit-learn `Pipeline`. Numerical features support imputation and Standard, Min-Max or Robust scaling. Categorical and boolean features use normalization, imputation and one-hot encoding with unknown-category handling. Unselected columns are excluded.

Fitting preprocessing inside each cross-validation fold prevents statistics learned from validation data from leaking into the training transformations. Saving the complete fitted pipeline also avoids reimplementing preprocessing in the prediction API.

### Experiment and run lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> running
    pending --> failed
    running --> succeeded
    running --> failed
    succeeded --> [*]
    failed --> [*]
```

An experiment stores the editable configuration. A training run stores a snapshot of that configuration, the dataset checksum, environment metadata and the results of that execution. Editing an experiment therefore does not rewrite its earlier run snapshots.

The diagram describes the lifecycle states and intended progression; it is not a background-job architecture. Training runs execute within the backend application. The database prevents overlapping active runs for one experiment, but this does not provide global compute scheduling or automatic recovery after a process crash.

## Model registry and artifact storage

A successful training workflow persists evaluation results and registers the selected fitted pipeline. Model versions are allocated using the experiment's persistent counter under locking, with uniqueness enforced by PostgreSQL.

The artifact is written as an internally named Joblib file. Its size and SHA-256 checksum are recorded alongside its class labels and training-run reference. Storage utilities enforce bounded writes and verify the file before deserialization. Downloads also verify integrity.

The filesystem and PostgreSQL are separate persistence systems, so their writes are not one atomic transaction. Cleanup is performed on known failures; ambiguous commit outcomes and orphaned files require operational reconciliation.

Joblib is a trusted-artifact format, not a safe format for arbitrary uploads. A checksum detects changes relative to trusted metadata but does not make malicious serialized code safe. Exported pipelines require compatible Python dependencies and the project's custom preprocessing modules.

## Inference

```mermaid
flowchart TD
    A[Single or batch request] --> B[Authenticate and resolve owned model]
    B --> C[Validate model-specific input schema]
    C --> D[Verify and load fitted artifact]
    D --> E[Pipeline predict]
    E --> F[Class labels]
    E --> G[Probabilities when supported]
    F --> H[API response]
    G --> H
```

Prediction endpoints live under `/api/v1/models/{model_id}`:

| Method and path suffix | Purpose |
|---|---|
| `GET /schema` | Ordered feature definitions and model capabilities |
| `POST /predict` | Single-record inference |
| `POST /predict/batch` | Batch inference, up to 1,000 records |

Input validation checks required feature names, types and missing-value representation. The fitted pipeline performs preprocessing and prediction without retraining. Probability output is conditional on estimator support; the application does not manufacture probabilities for unsupported models.

The frontend handles CSV parsing, batch result pagination and CSV export. The backend remains responsible for validating every submitted record.

## Authentication and browser sessions

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Auth API
    participant D as PostgreSQL
    B->>A: Login credentials
    A->>D: Verify user and create refresh session
    A-->>B: Access JWT and HttpOnly refresh cookie
    B->>A: Protected request with Bearer token
    A-->>B: Authorized response
    B->>A: Refresh request with cookie
    A->>D: Rotate refresh token within family
    A-->>B: New access JWT and refresh cookie
```

Passwords use Argon2id. Access JWTs are short-lived (30 minutes by default), while refresh tokens are random opaque values stored as hashes in PostgreSQL. Refresh rotation retains the family expiry; reuse of a consumed token revokes its family. Logout revokes the refresh family but does not immediately invalidate an already issued access JWT.

Browser refresh cookies are HttpOnly, SameSite Strict and restricted to the browser authentication path. Secure cookies and an HTTPS browser origin are required in production. Browser authentication endpoints validate the configured origin. Resource ownership is checked in the backend, not inferred from frontend navigation.

## Frontend organization

React pages represent the dashboard, datasets, analysis, experiments, model registry and prediction workspace. Shared components handle forms, tables, charts, dialogs and application states.

Hooks such as `useDatasetAnalysis`, `useTrainingExecution`, `useRegisteredModels` and `usePredictionExecution` separate request state from rendering. API modules centralize HTTP calls; the authentication provider and session utilities manage browser authentication. Request cancellation and stale-response guards are used in data-fetching workflows.

The API client uses relative `/api/v1` URLs. Vite proxies API requests to the local backend during development. Production hosting needs equivalent same-origin routing and SPA fallback. Larger pages use route-level lazy loading.

## Testing and operational boundaries

Backend tests cover ML behaviour, validation, authentication, resource ownership, storage integrity and real PostgreSQL integration. The shared integration fixture checks the dedicated test database name and isolates records using transactions and savepoints. Frontend tests cover components, hooks, API interactions and application workflows.

`/health` checks application liveness independently of PostgreSQL. `/ready` checks database connectivity, not complete storage or migration readiness. Production startup validates required secrets and disables Swagger, ReDoc and OpenAPI endpoints.

The architecture is verified locally. Hosted deployment still needs HTTPS, reverse proxy configuration, rate and request limits, private persistent storage, database security and resource controls. Distributed training, background queues, automatic crash recovery and standalone artifact packaging are not part of the current implementation.
