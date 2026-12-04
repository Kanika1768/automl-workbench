
# AutoML Workbench

An end-to-end automated machine learning platform for
dataset analysis, model training, experiment tracking,
model versioning, and model serving.

## Overview

AutoML Workbench aims to simplify the machine learning
lifecycle by providing a unified platform where users
can upload structured datasets, configure preprocessing,
train multiple classification models, compare their
performance, and deploy trained models through REST APIs.

The project emphasizes reliable evaluation, reproducibility,
consistent preprocessing, and modular software architecture.

## Development Status

Currently under active development.

## Planned Features

- User authentication and secure workspace management
- CSV dataset upload and validation
- Exploratory data analysis and interactive visualizations
- Leakage-free preprocessing pipelines
- Automated multi-model classification
- Cross-validation and performance comparison
- Persistent experiment tracking
- Model registry and version management
- REST API-based model serving
- Interactive prediction playground
- Responsive analytics dashboard

## Supported Algorithms (Planned)

- Logistic Regression
- K-Nearest Neighbors
- Decision Tree
- Random Forest
- Support Vector Machine

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS |
| Backend | Python, FastAPI |
| Machine Learning | Scikit-learn |
| Data Processing | Pandas, NumPy |
| Database | PostgreSQL |
| ORM | SQLAlchemy |
| Validation | Pydantic |
| Authentication | JWT |
| Model Serialization | Joblib |
| Visualization | Recharts |
| Testing | Pytest |
| Deployment | Docker |
| Version Control | Git, GitHub |

## System Architecture

The application follows a modular monolithic architecture
with separate presentation, API, service, machine learning,
persistence, and artifact storage components.

## Project Structure

```text
automl-workbench/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── routers/
│   │   ├── services/
│   │   ├── ml_engine/
│   │   └── utils/
│   └── tests/
├── frontend/
├── docs/
├── storage/
│   ├── datasets/
│   └── models/
├── .env.example
├── .gitignore
└── README.md
```

## Design System

The application follows a Forest & Ivory visual identity,
combining a clean research-oriented interface with
accessible typography and interactive data visualizations.

## Engineering Principles

- Prevent data leakage during model evaluation.
- Maintain consistency between training and inference.
- Ensure reproducible machine learning experiments.
- Validate user inputs and uploaded datasets.
- Maintain modular and testable code.
- Protect sensitive information and user data.


## Getting Started

### Prerequisites

- Python 3.11
- Git
- Conda (recommended for local development)

### Backend Setup

Clone the repository:

```bash
git clone https://github.com/Kanika1768/automl-workbench.git
cd automl-workbench
```

Create and activate a Python environment:

```bash
conda create -n automl-workbench python=3.11 -y
conda activate automl-workbench
```

Install backend dependencies:

```bash
cd backend
python -m pip install -r requirements.txt
```

### Environment Configuration

From the project root, create a local environment file:

```bash
cp -n .env.example .env
```

The application uses Pydantic Settings to load and validate
configuration from environment variables and the root `.env` file.

| Variable | Default | Description |
|---|---|---|
| APP_NAME | AutoML Workbench | Application name |
| APP_VERSION | 0.1.0 | Current API version |
| APP_DESCRIPTION | See .env.example | API description |
| ENVIRONMENT | development | Application environment |

Supported environments are `development`, `testing`, and
`production`.

Environment variables take precedence over values in `.env`.

The `.env` file is excluded from version control.
Never commit credentials or sensitive configuration values.

### Running the Backend

```bash
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The backend will be available at:

- API: http://127.0.0.1:8000
- Health Check: http://127.0.0.1:8000/health
- Swagger UI: http://127.0.0.1:8000/docs
- ReDoc: http://127.0.0.1:8000/redoc

### Running Tests

From the backend directory:

```bash
python -m pytest tests/ -v
```

The initial test suite covers application metadata,
health checks, invalid routes, and unsupported HTTP methods.

## Development Status


- Pydantic response schemas and structured OpenAPI documentation
- Centralized configuration management using Pydantic Settings
- Environment-based configuration with a safe `.env.example` template
- Cached application settings
- Automated API, configuration and schema validation tests


### Implemented

- Modular project structure
- FastAPI backend initialization
- Root and health-check endpoints
- Automatically generated OpenAPI documentation
- Automated API tests
- Version-pinned direct backend dependencies

### Upcoming

- Pydantic request and response schemas
- Database integration
- User authentication and authorization
- Dataset management
- Automated machine learning pipeline
- Experiment tracking
- Model registry and serving
- React frontend
