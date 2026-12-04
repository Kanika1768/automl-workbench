# AutoML Workbench

An end-to-end automated machine learning platform for dataset analysis,
model training, experiment tracking, model versioning, and model serving.

> **Development Status:** Active Development — Backend and Database Foundation Completed

## Overview

AutoML Workbench aims to simplify the machine learning lifecycle by
providing a unified platform where users can upload structured datasets,
configure preprocessing, train multiple classification models, compare
their performance, and deploy trained models through REST APIs.

The project emphasizes reliable evaluation, reproducibility, consistent
preprocessing, secure data management, and modular software architecture.

The initial implementation focuses on supervised classification tasks
using structured tabular datasets.

## Development Status

### Implemented

- Modular project architecture and repository initialization
- FastAPI backend foundation
- Pydantic response schemas and structured OpenAPI documentation
- Centralized configuration management using Pydantic Settings
- Environment-based configuration with a safe `.env.example` template
- Cached application settings
- PostgreSQL database integration
- SQLAlchemy ORM and connection pooling
- Database session lifecycle and transaction management
- Application liveness and database readiness endpoints
- UUID-based user database model
- Alembic database migration infrastructure
- Separate development and integration test databases
- Database failure and recovery verification
- Migration upgrade and downgrade verification
- Automated unit and PostgreSQL integration testing
- Version-pinned direct backend dependencies

### In Development

- User registration and authentication
- Secure password hashing
- JWT-based authentication and authorization

### Planned

- React frontend and analytics dashboard
- Dataset upload and management
- Exploratory data analysis
- Leakage-safe preprocessing pipelines
- Automated model training and evaluation
- Persistent experiment tracking
- Model registry and version management
- Prediction API and model serving
- Docker-based deployment

## Planned Features

### User Authentication and Workspace Management

- Secure user registration and login
- Argon2id password hashing
- JWT-based authentication
- Protected API endpoints
- User-specific dataset and experiment ownership

### Dataset Management

- CSV dataset upload and validation
- Dataset metadata management
- Missing value detection
- Duplicate record detection
- Numerical and categorical feature identification
- Interactive exploratory data analysis
- Dataset summary statistics and visualizations

### Data Preprocessing

- Missing value handling
- Categorical feature encoding
- Numerical feature scaling
- Feature and target selection
- Configurable train-test splitting
- Leakage-safe Scikit-learn pipelines
- Consistent preprocessing during training and inference

### Automated Model Training

- Multiple classification algorithms
- Configurable model parameters
- Cross-validation
- Model performance comparison
- Reproducible training configurations
- Automated model selection based on validation performance

### Model Evaluation

- Accuracy
- Precision
- Recall
- F1-score
- Confusion matrix
- Cross-validation scores
- Independent holdout test evaluation

### Experiment Tracking

- Persistent experiment metadata
- Training run history
- Model configurations and hyperparameters
- Performance metric storage
- Experiment comparison
- Reproducible training workflows

### Model Registry and Serving

- Trained model artifact storage
- Model version management
- Model metadata tracking
- Model artifact download
- REST API-based predictions
- Interactive prediction playground
- Input schema validation

### Analytics Dashboard

- Dataset overview
- Experiment history
- Training run management
- Model performance visualizations
- Model registry
- Deployment management
- Responsive user interface

## Supported Algorithms (Planned)

The initial machine learning implementation will support the following
supervised classification algorithms:

| Algorithm | Category |
|---|---|
| Logistic Regression | Linear classification |
| K-Nearest Neighbors | Instance-based learning |
| Decision Tree | Tree-based learning |
| Random Forest | Ensemble learning |
| Support Vector Machine | Margin-based classification |

Models will be trained on user-provided datasets using Scikit-learn.
The platform will perform actual model training rather than relying on
external generative AI APIs for predictions.

## Technology Stack

| Layer | Technology | Status |
|---|---|---|
| Programming Language | Python 3.11 | Implemented |
| Backend Framework | FastAPI | Implemented |
| ASGI Server | Uvicorn | Implemented |
| Data Validation | Pydantic | Implemented |
| Configuration | Pydantic Settings | Implemented |
| Database | PostgreSQL 17 | Implemented |
| ORM | SQLAlchemy | Implemented |
| Database Driver | Psycopg 3 | Implemented |
| Database Migrations | Alembic | Implemented |
| Automated Testing | Pytest | Implemented |
| Version Control | Git, GitHub | Implemented |
| Frontend | React, Vite | Planned |
| Styling | Tailwind CSS | Planned |
| Machine Learning | Scikit-learn | Planned |
| Data Processing | Pandas, NumPy | Planned |
| Password Hashing | Argon2id | Planned |
| Authentication | JWT | Planned |
| Model Serialization | Joblib | Planned |
| Visualization | Recharts | Planned |
| Icons | Lucide React | Planned |
| Containerization | Docker | Planned |

## System Architecture

AutoML Workbench follows a modular monolithic architecture with separate
presentation, API, service, machine learning, persistence, and artifact
storage components.

### Target Architecture

```mermaid
flowchart TD
    A[React Frontend] --> B[FastAPI Backend]
    B --> C[Pydantic Validation]
    C --> D[Application Services]
    D --> E[Machine Learning Engine]
    D --> F[SQLAlchemy ORM]
    F --> G[Psycopg Driver]
    G --> H[(PostgreSQL Database)]
    E --> I[Dataset Storage]
    E --> J[Model Artifact Storage]
    D --> J
```

The backend is responsible for request validation, business logic,
authentication, experiment management, model training, and prediction
services.

PostgreSQL stores structured application metadata, while uploaded
datasets and trained model artifacts are maintained separately in
artifact storage.

The architecture is designed to maintain clear separation of
responsibilities and support incremental feature development.

The diagram represents the intended complete architecture. The backend
foundation and database integration are currently implemented.

## Project Structure

```text
automl-workbench/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   └── 9ded6190a773_create_users_table.py
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── README
│   │
│   ├── app/
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── user.py
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   └── common.py
│   │   ├── routers/
│   │   ├── services/
│   │   ├── ml_engine/
│   │   ├── utils/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   ├── database.py
│   │   └── main.py
│   │
│   ├── tests/
│   │   ├── integration/
│   │   │   ├── conftest.py
│   │   │   └── test_user_model.py
│   │   ├── test_config.py
│   │   ├── test_database.py
│   │   ├── test_main.py
│   │   ├── test_readiness.py
│   │   └── test_schemas.py
│   │
│   ├── alembic.ini
│   ├── pytest.ini
│   └── requirements.txt
│
├── frontend/
├── docs/
│   └── design-system.md
│
├── storage/
│   ├── datasets/
│   └── models/
│
├── .env.example
├── .gitignore
└── README.md
```

The project structure includes directories reserved for upcoming
features. Empty directories may not appear in the GitHub repository
until implementation files are added.

## Database Architecture

AutoML Workbench uses PostgreSQL for persistent application metadata,
SQLAlchemy for object-relational mapping, Psycopg for database
connectivity, and Alembic for version-controlled schema migrations.

### Database Infrastructure

```mermaid
flowchart TD
    A[FastAPI Application] --> B[SQLAlchemy Session]
    B --> C[SQLAlchemy Engine and Connection Pool]
    C --> D[Psycopg Driver]
    D --> E[(Development Database)]

    F[Pytest Integration Tests] --> G[Test Database Engine]
    G --> H[(Integration Test Database)]

    I[Alembic Migrations] --> E
    I --> H
```

### Implemented Database Features

- Centralized database configuration
- Dedicated non-superuser PostgreSQL role
- SCRAM-SHA-256 authentication for the application role
- SQLAlchemy connection pooling
- Connection availability checks
- Database session lifecycle management
- Transaction rollback and resource cleanup
- Database readiness endpoint
- UUID-based user identifiers
- Database-level uniqueness and NOT NULL constraints
- Timezone-aware timestamps
- Version-controlled schema migrations
- Separate development and integration test databases

### Database Environments

| Database | Purpose |
|---|---|
| `automl_workbench` | Development and application data |
| `automl_workbench_test` | Automated integration testing |

Both databases use the same migration files to maintain consistent
database schemas.

The current local development configuration uses the same PostgreSQL
role for both databases. Integration tests explicitly verify the
connected database before performing write operations.

Separate database roles and additional server-level security controls
are recommended for production environments.

### Current Database Schema

The initial migration creates the `users` table.

| Column | Type | Constraint / Default |
|---|---|---|
| `id` | UUID | Primary key |
| `full_name` | VARCHAR(100) | NOT NULL |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL |
| `hashed_password` | VARCHAR(255) | NOT NULL |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

UUID generation and automatic update timestamp handling are managed
through SQLAlchemy.

PostgreSQL automatically creates indexes for the primary key and unique
email constraint.

The user database model is implemented. User registration, password
hashing, and authentication services are not yet implemented.

### Planned Database Entities

| Entity | Purpose |
|---|---|
| Users | User accounts and authentication |
| Datasets | Uploaded dataset metadata |
| Experiments | Machine learning experiment configurations |
| Training Runs | Individual model training executions |
| Models | Trained model metadata and versions |
| Deployments | Model serving configuration |

Only the `users` application table has been implemented at the current
development milestone.

### Migration Management

Alembic maintains the applied migration revision through the
`alembic_version` table.

Current initial migration:

```text
9ded6190a773 - create users table
```

Inspect migration history:

```bash
python -m alembic history
```

Check the currently applied migration:

```bash
python -m alembic current
```

Check for schema differences:

```bash
python -m alembic check
```

Generate a new migration after updating ORM models:

```bash
python -m alembic revision --autogenerate -m "describe schema change"
```

Review the generated migration before applying it.

Apply pending migrations:

```bash
python -m alembic upgrade head
```

Migration upgrade and downgrade behaviour has been verified against
the separate integration test database.

Downgrades may destroy data and should not be executed against
populated databases without appropriate backups and review.

## Design System

AutoML Workbench follows a Forest & Ivory visual identity, combining a
clean research-oriented interface with accessible typography and
interactive data visualizations.

### Color Palette

| Design Token | Color | Hex Code |
|---|---|---|
| Primary | Forest Green | `#214E41` |
| Background | Warm Ivory | `#F5F5ED` |
| Surface | White | `#FFFFFF` |
| Accent | Soft Sage | `#B9CE8A` |
| Primary Text | Deep Forest | `#19372F` |
| Secondary Text | Muted Green | `#697970` |
| Border | Soft Neutral | `#D8DED2` |

### Planned Interface Characteristics

- Clean and consistent dashboard layouts
- Collapsible sidebar navigation
- Responsive interface components
- Interactive charts and data tables
- Accessible typography
- Consistent spacing and visual hierarchy
- Minimal, purposeful animations

Detailed design specifications are available in
[docs/design-system.md](docs/design-system.md).

The design system is defined, while frontend implementation is planned.

## Engineering Principles

### Data Leakage Prevention

Preprocessing transformations will be fitted only on appropriate
training data. Cross-validation will use pipelines that fit
transformations independently within each training fold.

### Training and Inference Consistency

Trained model artifacts will preserve the fitted preprocessing
pipeline alongside the estimator to ensure consistent feature
transformations during prediction.

### Reliable Model Evaluation

Model selection will be based on validation or cross-validation
performance. Independent holdout data will be reserved for final
evaluation.

### Reproducibility

Training configurations, random seeds, preprocessing settings,
algorithm parameters, and evaluation metrics will be recorded to
support reproducible experiments.

### Security

Sensitive configuration values will remain outside version control.
Authentication, authorization, input validation, and user-specific
resource ownership will be implemented throughout the application.

### Maintainability

The project uses modular components, centralized configuration,
structured schemas, version-controlled migrations, and automated
testing to improve maintainability.

### Testing

Application behaviour will be verified through unit tests, integration
tests, negative test cases, and regression testing.

These principles guide the ongoing implementation and do not imply
that all planned machine learning or security features are complete.

## Getting Started

The following instructions configure the currently implemented
backend and database foundation.

### Prerequisites

- Python 3.11
- Conda or an equivalent Python environment manager
- PostgreSQL 17
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/Kanika1768/automl-workbench.git
cd automl-workbench
```

### 2. Create the Python Environment

```bash
conda create -n automl-workbench python=3.11 -y
conda activate automl-workbench
```

Verify the Python installation:

```bash
python --version
```

### 3. Install Backend Dependencies

```bash
cd backend
python -m pip install -r requirements.txt
```

Verify dependency consistency:

```bash
python -m pip check
```

### 4. Install and Start PostgreSQL

For macOS users with Homebrew:

```bash
brew install postgresql@17
```

Add PostgreSQL command-line tools to the current shell PATH:

```bash
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
```

To make the PATH configuration persistent, add the export command
to the appropriate shell configuration file, such as `~/.zshrc`.

Start PostgreSQL:

```bash
brew services start postgresql@17
```

Verify server availability:

```bash
pg_isready -h 127.0.0.1 -p 5432
```

Verify the installed version:

```bash
psql --version
```

Users on other operating systems should install PostgreSQL using
the appropriate installation method.

### 5. Configure PostgreSQL

Connect to PostgreSQL using an administrative role.

For a standard local Homebrew installation:

```bash
psql -d postgres
```

Create a dedicated application role:

```sql
CREATE ROLE automl_user WITH LOGIN
NOSUPERUSER NOCREATEDB NOCREATEROLE
NOREPLICATION NOBYPASSRLS;

SET password_encryption = 'scram-sha-256';
```

Inside psql, configure a strong password for the application role:

```text
\password automl_user
```

Create the development and integration test databases:

```sql
CREATE DATABASE automl_workbench
WITH OWNER = automl_user;

CREATE DATABASE automl_workbench_test
WITH OWNER = automl_user;

REVOKE ALL ON DATABASE automl_workbench FROM PUBLIC;

REVOKE ALL ON DATABASE automl_workbench_test FROM PUBLIC;
```

Locate the PostgreSQL authentication configuration file:

```sql
SHOW hba_file;
```

Exit psql:

```text
\q
```

Back up the existing `pg_hba.conf` file before modifying it.

Add the following authentication rules above broader matching rules:

```text
# AutoML Workbench application authentication
local   all   automl_user                       scram-sha-256
host    all   automl_user   127.0.0.1/32         scram-sha-256
host    all   automl_user   ::1/128              scram-sha-256
```

Reconnect using an administrative role and reload the configuration:

```sql
SELECT pg_reload_conf();
```

Verify that the application role can connect using its password:

```bash
psql -h 127.0.0.1 -p 5432 -U automl_user -d automl_workbench -W
```

Verify the connected role and database:

```sql
SELECT current_user, current_database();
```

Exit psql:

```text
\q
```

These instructions configure application-specific authentication for
local development. They do not constitute complete PostgreSQL server
hardening. Review any remaining permissive authentication rules before
using the server in a shared or production environment.

If the role and databases already exist, verify their configuration
instead of recreating them.

### 6. Configure Environment Variables

From the `backend` directory:

```bash
cp -n ../.env.example ../.env
chmod 600 ../.env
```

Open the private `.env` file and configure the database password
created in the previous step.

Example configuration:

```dotenv
APP_NAME="AutoML Workbench"
APP_VERSION=0.1.0
APP_DESCRIPTION="Backend API for automated machine learning, experiment tracking and model serving."
ENVIRONMENT=development

DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=automl_workbench
DB_USER=automl_user
DB_PASSWORD=
```

Replace the empty `DB_PASSWORD` value with your actual local
database password.

Never commit the `.env` file or database credentials.

### 7. Apply Database Migrations

Apply migrations to the development database:

```bash
python -m alembic upgrade head
```

Apply the same migrations to the integration test database:

```bash
DB_NAME=automl_workbench_test python -m alembic upgrade head
```

Verify the development database migration:

```bash
python -m alembic current
```

Verify the integration test database migration:

```bash
DB_NAME=automl_workbench_test python -m alembic current
```

Check ORM and database schema consistency:

```bash
python -m alembic check
```

### 8. Start the Backend Server

From the `backend` directory:

```bash
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The development server will be available at:

```text
http://127.0.0.1:8000
```

### 9. Access the API

| Endpoint | Description |
|---|---|
| [`/`](http://127.0.0.1:8000/) | Application information |
| [`/health`](http://127.0.0.1:8000/health) | Application liveness |
| [`/ready`](http://127.0.0.1:8000/ready) | Database connectivity readiness |
| [`/docs`](http://127.0.0.1:8000/docs) | Interactive Swagger documentation |
| [`/redoc`](http://127.0.0.1:8000/redoc) | ReDoc API documentation |
| [`/openapi.json`](http://127.0.0.1:8000/openapi.json) | OpenAPI specification |

### API Response Examples

Application liveness:

```json
{
  "status": "healthy"
}
```

Database readiness:

```json
{
  "status": "ready",
  "database": "connected"
}
```

When the database is unavailable, the readiness endpoint returns
HTTP 503:

```json
{
  "detail": "Database is unavailable."
}
```

The liveness endpoint remains independent of database availability.

The readiness endpoint currently verifies database connectivity,
rather than complete application or migration readiness.

## Environment Configuration

Application configuration is managed using Pydantic Settings.

Environment variables override values loaded from the `.env` file.

| Variable | Description | Default |
|---|---|---|
| `APP_NAME` | Application name | AutoML Workbench |
| `APP_VERSION` | Application version | 0.1.0 |
| `APP_DESCRIPTION` | API description | Defined in configuration |
| `ENVIRONMENT` | Application environment | development |
| `DB_HOST` | PostgreSQL hostname | 127.0.0.1 |
| `DB_PORT` | PostgreSQL port | 5432 |
| `DB_NAME` | Default database name | automl_workbench |
| `DB_USER` | Database role | automl_user |
| `DB_PASSWORD` | Database password | Required for database access |

Database passwords are masked in configuration representations
using Pydantic SecretStr.

SQLAlchemy URL construction is used to support database passwords
containing special characters.

Secret masking is not encryption. The private `.env` file must
remain protected and excluded from version control.

## Testing

AutoML Workbench uses Pytest for automated unit testing and
PostgreSQL integration testing.

All testing commands should be executed from the `backend` directory
with the project Python environment activated.

### Run Unit Tests

```bash
python -m pytest -m "not integration" -v
```

### Run Integration Tests

Ensure PostgreSQL is running, the database credentials are configured,
and the integration test database has been migrated.

```bash
python -m pytest -m integration -v
```

### Run All Tests

```bash
python -m pytest -v
```

The complete test suite requires the configured PostgreSQL
integration test database.

### Current Test Suite

| Test Category | Tests |
|---|---:|
| Application configuration | 13 |
| API foundation | 4 |
| Schema validation | 5 |
| Database readiness | 4 |
| Database session management | 2 |
| User model integration | 8 |
| **Total** | **36** |

### Verified Test Results

At the database foundation milestone:

```text
Unit tests:         28 passed
Integration tests:   8 passed
Total:              36 passed
Failed:              0
```

All 36 tests passed after the integration test database was
downgraded and restored using Alembic migrations.

### Current Testing Scope

- Default application settings
- Environment variable overrides
- Environment file loading
- Configuration validation
- Database URL construction
- Database password masking
- Invalid database port rejection
- API response validation
- Invalid endpoint and HTTP method handling
- Database availability and failure handling
- Application liveness independence
- Database session cleanup
- Transaction rollback
- User creation and retrieval
- Automatic UUID generation
- Duplicate email rejection
- NOT NULL constraint enforcement
- User record updates and deletion
- Timezone-aware timestamps

### Integration Test Isolation

Integration tests use the dedicated `automl_workbench_test` database.

The testing infrastructure verifies the connected database name
before executing write operations.

Each test runs inside an isolated outer database transaction.
SQLAlchemy savepoints allow session-level commits and rollbacks
without permanently retaining test records.

After each test, the outer transaction is rolled back and database
resources are released.

The current integration tests verify real PostgreSQL operations
within isolated transactions. Durable commits across independent
database connections require additional test coverage.

### Manual Verification

The following behaviours have also been verified manually:

- PostgreSQL authentication using the application role
- Database connectivity through SQLAlchemy
- Database readiness during server availability
- HTTP 503 response during database failure
- Application liveness during database failure
- Database readiness recovery after PostgreSQL restart
- Alembic migration upgrade and downgrade
- ORM and database schema consistency
- Integration test record cleanup

## Security Considerations

The current backend foundation includes:

- Dedicated non-superuser database role
- Application-specific SCRAM-SHA-256 database authentication
- Environment-based secret management
- Database password masking
- Database-level constraints
- Input and response validation
- Transaction rollback and resource cleanup
- Separate integration test database

Upcoming security features include:

- Argon2id password hashing
- JWT-based authentication
- Protected API endpoints
- Resource ownership verification
- User-specific dataset and experiment access
- Dataset upload validation and restrictions

The project is currently intended for local development.
Additional authentication, authorization, deployment security,
database hardening, and operational testing are required before
production use.

## Development Roadmap

| Milestone | Status |
|---|---|
| Project planning and architecture | Completed |
| GitHub repository initialization | Completed |
| FastAPI backend foundation | Completed |
| Pydantic schemas and configuration | Completed |
| PostgreSQL and database integration | Completed |
| User authentication and authorization | Next |
| React frontend development | Planned |
| Dataset upload and analysis | Planned |
| Data preprocessing pipeline | Planned |
| Automated model training | Planned |
| Model evaluation and comparison | Planned |
| Experiment tracking | Planned |
| Model registry and versioning | Planned |
| Prediction API and model serving | Planned |
| System testing and deployment | Planned |