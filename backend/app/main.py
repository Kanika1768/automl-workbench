
from fastapi import FastAPI

app = FastAPI(
    title="AutoML Workbench API",
    description="Backend API for automated machine learning, experiment tracking and model serving.",
    version="0.1.0"
)


@app.get("/", tags=["General"])
def root():
    return {
        "name": "AutoML Workbench",
        "version": "0.1.0",
        "message": "Welcome to AutoML Workbench API"
    }


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy"
    }
