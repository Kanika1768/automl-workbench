# AutoML Workbench

**An end-to-end AutoML platform for automated model selection, hyperparameter optimization, reproducible experimentation, model versioning and inference.**

AutoML Workbench brings the complete machine learning lifecycle into a single workspace — from raw datasets and exploratory analysis to optimized model training, evaluation, registration and inference through REST APIs.

Built from the ground up, the platform combines a modular FastAPI backend, interactive React frontend, PostgreSQL persistence and a configurable machine learning engine. It focuses on the engineering challenges behind reliable ML systems: data leakage prevention, experiment reproducibility, automated optimization, secure resource management and consistent inference.

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-F7931E?logo=scikitlearn&logoColor=white)
![Optuna](https://img.shields.io/badge/Optuna-Hyperparameter%20Optimization-3498DB)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)

## Core Features

| Module | Capabilities |
|---|---|
| Dataset Management | CSV validation, metadata extraction, previews and dataset integrity verification |
| Exploratory Data Analysis | Statistical summaries, missing values, correlations, distributions, duplicates and target analysis |
| Experiment Management | Configurable features, preprocessing, hyperparameters and persistent training history |
| Automated Model Selection | Cross-validation, candidate comparison and metric-driven model selection |
| Hyperparameter Optimization | Optuna-based TPE optimization, configurable trials, baseline comparison and optimization history |
| Model Evaluation | Held-out evaluation, classification reports, confusion matrices and performance comparison |
| Model Registry | Persistent model versioning, fitted pipeline serialization and artifact integrity verification |
| Inference | Schema-validated REST APIs, single and batch predictions, probability outputs where supported and CSV export |
| Authentication | Secure authentication, refresh token rotation and user-scoped resource isolation |

## Engineering Highlights

- **Automated optimization:** Integrated Optuna's Tree-structured Parzen Estimator (TPE) for automated hyperparameter search across five classification algorithms.
- **Leakage-safe ML pipelines:** Fold-specific preprocessing, stratified cross-validation and independent held-out evaluation.
- **Modular architecture:** Separation of REST API routing, application services, ML logic, database models and persistence.
- **Experiment reproducibility:** Persistent configurations, dataset checksums, random seeds, optimization trials, candidate scores and runtime dependency versions.
- **Data integrity:** Dataset validation and SHA-256 verification of serialized model artifacts.
- **Secure authentication:** Argon2id password hashing, short-lived JWT access tokens, HttpOnly refresh cookies, token rotation and reuse detection.
- **Resource isolation:** User-scoped authorization across datasets, experiments, training runs and registered models.
- **Database reliability:** PostgreSQL persistence, transaction management, database constraints and Alembic migrations.
- **Frontend optimization:** Route-level code splitting and lazy loading of larger application pages.
- **Production configuration:** Required-secret validation, HTTPS browser-origin enforcement and disabled public API documentation in production mode.

## System Architecture

```mermaid
flowchart TB
    A[React Frontend] --> B[FastAPI REST API]
    B --> C[Authentication and Request Validation]
    C --> D[Application Services]

    D --> E[Machine Learning Engine]
    D --> F[SQLAlchemy ORM]
    F --> G[(PostgreSQL)]

    D --> H[Dataset Storage]
    D --> I[Model Artifact Storage]

    E --> J[Data Analysis]
    E --> K[Preprocessing]
    E --> L[Training and Model Selection]
    E --> M[Optuna Optimization]
    E --> N[Evaluation and Inference]
```

The backend follows a modular monolithic architecture, keeping API handling, business logic, machine learning and persistence in dedicated modules.

PostgreSQL manages application metadata and relationships, while datasets and serialized model artifacts are stored on the filesystem.

## Machine Learning Workflow

```mermaid
flowchart TD
    A[Raw CSV Dataset] --> B[Validation and EDA]
    B --> C[Experiment Configuration]
    C --> D[Stratified Train-Test Split]

    D --> E[Training Partition]
    D --> F[Held-out Test Partition]

    E --> G{Training Mode}

    G --> H[Standard Training]
    G --> I[Optimized Training]

    H --> J[Candidate Pipelines]
    I --> K[Optuna TPE Search]
    K --> L[Trial-Level Cross-Validation]
    L --> M[Optimized Candidates]

    J --> N[Cross-Validation and Model Selection]
    M --> N

    N --> O[Fit Selected Pipeline]
    O --> P[Final Evaluation]
    F --> P

    P --> Q[Model Registry]
    Q --> R[REST API Inference]
    Q --> S[Joblib Artifact Export]
```

### Leakage-Safe Preprocessing

Preprocessing is integrated directly into scikit-learn pipelines rather than applied to the entire dataset before splitting.

Each cross-validation fold independently fits its transformations on its training partition, keeping validation data and the held-out test set separate from preprocessing and model selection.

Supported transformations include:

- Numerical and categorical missing-value imputation.
- Standard, Min-Max and Robust scaling.
- One-hot encoding with unknown-category handling.
- Configurable input feature selection.
- Numerical, categorical and boolean feature handling.

The fitted preprocessing pipeline is preserved alongside the estimator to ensure consistent transformations during inference.

### Supported Algorithms

| Algorithm | Estimator |
|---|---|
| Logistic Regression | `LogisticRegression` |
| K-Nearest Neighbors | `KNeighborsClassifier` |
| Decision Tree | `DecisionTreeClassifier` |
| Random Forest | `RandomForestClassifier` |
| Support Vector Machine | `SVC` |

### Automated Hyperparameter Optimization

The training engine supports two execution modes:

| Standard Training | Optimized Training |
|---|---|
| Configured hyperparameters | Automated hyperparameter search |
| Cross-validation-based evaluation | Optuna TPE-based optimization |
| Metric-driven candidate selection | Metric-driven optimized candidate selection |
| Baseline training results | Optimization history and baseline comparison |

Optimized training uses Optuna's TPE sampler to explore algorithm-specific hyperparameter search spaces. Candidate configurations are evaluated using cross-validation on the training partition without exposing the held-out test set to the optimization process.

The platform supports:

- Configurable optimization trials.
- Algorithm-specific hyperparameter search spaces.
- Metric-driven optimization objectives.
- Reproducible optimization configurations.
- Persistent trial history and optimization results.
- Baseline and optimized performance comparison.
- Interactive optimization history visualizations.
- Model registration, export and inference for optimized pipelines.

The selected pipeline is fitted on the training partition and evaluated against the independent held-out test set.

### Model Evaluation

Supported evaluation metrics include:

- Accuracy and balanced accuracy.
- Precision, recall and F1-score.
- ROC AUC where applicable.
- Confusion matrices.
- Classification reports.
- Cross-validation candidate scores.

### Experiment Reproducibility

Each training run retains the information required to reproduce its configuration and understand its results:

- Dataset identity and checksum.
- Selected features and target variable.
- Preprocessing configuration.
- Model hyperparameters.
- Random seeds and splitting configuration.
- Cross-validation settings and candidate scores.
- Optimization configuration and trial history, where applicable.
- Final evaluation results.
- Runtime dependency versions.

## Model Registry and Inference

Registered models preserve their fitted pipelines, evaluation results and reproducibility metadata.

A persistent version counter prevents version reuse after deletion. Serialized artifacts are verified against recorded file sizes and SHA-256 checksums before loading.

The inference engine supports:

- Interactive single-record predictions.
- CSV-based batch inference.
- Model-specific input schema validation.
- Class probabilities where supported.
- Prediction result export.
- Downloadable fitted pipelines for external inference.

Both standard and optimized models integrate with the same registration, export and inference workflow.

## Testing and Validation

The platform has been validated locally using binary and multiclass classification datasets, covering training, hyperparameter optimization, model registration, artifact export and inference.

The automated test suites cover:

- Machine learning pipeline behavior and data leakage prevention.
- Hyperparameter optimization and trial persistence.
- Authentication and resource ownership.
- Dataset and model artifact integrity.
- PostgreSQL integration.
- Frontend components and application workflows.
- Model registration, export and inference.

Exported fitted pipelines have also been independently validated against application batch inference results.

Frontend linting and production builds were verified successfully.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, JavaScript, Vite, Tailwind CSS, Recharts |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Machine Learning | scikit-learn, Pandas, NumPy, SciPy |
| Hyperparameter Optimization | Optuna, TPE |
| Database | PostgreSQL, SQLAlchemy, Psycopg, Alembic |
| Authentication | JWT, Argon2id |
| Model Serialization | Joblib |
| Testing | Pytest, Vitest, React Testing Library |
| Development | Git, ESLint |

## Repository Structure

```text
automl-workbench/
├── backend/
│   ├── app/
│   │   ├── core/          # Authentication and security
│   │   ├── ml_engine/     # ML pipelines and optimization
│   │   ├── models/        # Database models
│   │   ├── routers/       # REST API endpoints
│   │   ├── schemas/       # Request and response validation
│   │   ├── services/      # Application logic
│   │   └── utils/         # Shared utilities
│   ├── alembic/           # Database migrations
│   ├── tests/             # Unit and integration tests
│   └── requirements.txt
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── config/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── pages/
│   │   └── routes/
│   └── package.json
├── docs/
├── storage/
│   ├── datasets/
│   └── models/
├── .env.example
└── README.md
```

## Getting Started

### Prerequisites

- Python 3.11
- Node.js and npm
- PostgreSQL
- Git
- Conda or an equivalent Python environment manager

Tested locally with Python 3.11.18, Node.js 24.14.0, npm 11.9.0 and PostgreSQL 17.12.

### 1. Clone the Repository

```bash
git clone https://github.com/Kanika1768/automl-workbench.git
cd automl-workbench
```

### 2. Set Up the Python Environment

```bash
conda create -n automl-workbench python=3.11 -y
conda activate automl-workbench
python -m pip install -r backend/requirements.txt
```

### 3. Configure PostgreSQL

Connect to PostgreSQL as an administrative role and create the application role and database if they do not already exist.

```sql
CREATE ROLE automl_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
SET password_encryption = 'scram-sha-256';
\password automl_user
CREATE DATABASE automl_workbench WITH OWNER = automl_user;
REVOKE ALL ON DATABASE automl_workbench FROM PUBLIC;
```

Ensure local password-authenticated connections are enabled for the application role.

### 4. Configure Environment Variables

From the repository root:

```bash
cp -n .env.example .env
chmod 600 .env
python -c "import secrets; print(secrets.token_hex(32))"
```

Configure `DB_PASSWORD` and `JWT_SECRET_KEY` in `.env` using the database password and generated signing secret.

Never commit the `.env` file.

### 5. Start the Backend

```bash
cd backend
python -m alembic upgrade head
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 6. Start the Frontend

In a separate terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

### Local Services

| Service | URL |
|---|---|
| Application | http://127.0.0.1:5173 |
| Backend API | http://127.0.0.1:8000 |
| Swagger Documentation | http://127.0.0.1:8000/docs |
| Health Check | http://127.0.0.1:8000/health |
| Database Readiness | http://127.0.0.1:8000/ready |

## Running Tests

### Backend

Create a dedicated test database as a PostgreSQL administrator:

```sql
CREATE DATABASE automl_workbench_test WITH OWNER = automl_user;
REVOKE ALL ON DATABASE automl_workbench_test FROM PUBLIC;
```

From `backend/`, with the Python environment activated:

```bash
DB_NAME=automl_workbench_test python -m alembic upgrade head
python -m pytest -q
```

Integration tests use a dedicated PostgreSQL test database with database-name verification and transaction-based isolation.

### Frontend

From `frontend/`:

```bash
npm ci
npm test
npm run lint
npm run build
```
