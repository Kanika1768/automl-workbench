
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

Installation and execution instructions will be added
as the application modules are implemented.
