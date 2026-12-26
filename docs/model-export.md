# Model export and external inference

AutoML Workbench exports fitted scikit-learn pipelines as Joblib files. Each pipeline contains the preprocessing steps and the selected classifier, so inference does not require fitting a new scaler, imputer or encoder.

## Download a model

1. Train an experiment and open the Model Registry.
2. Open the registered model details and review its version, feature schema, class labels and runtime information.
3. Download the Joblib artifact and keep its recorded SHA-256 checksum for verification.

Only load artifacts from trusted sources. Joblib deserialization can execute arbitrary Python code; a matching checksum verifies integrity against trusted metadata, not safety.

## Prepare the inference environment

Clone the repository and use the revision compatible with the exported model. Follow the Python environment instructions in [Local setup](setup.md). Match the recorded Python and library versions, including scikit-learn, NumPy, SciPy, Pandas, Joblib and threadpoolctl.

The exported pipeline references custom transformation functions in `app.ml_engine.preprocessing`. Installing scikit-learn alone is therefore not sufficient. Run the inference script from the repository's `backend/` directory so the `app` package is importable.

Neither PostgreSQL nor the FastAPI server needs to be running for this workflow.

## Verify the artifact

On macOS, run the following command, replacing the filename with the downloaded artifact path:

```bash
shasum -a 256 ~/Downloads/model.joblib
```

On Linux, use `sha256sum` instead. Compare the output with the checksum recorded in the model details. Do not load the artifact if the checksums differ.

## Run external predictions

Prepare an input CSV containing the selected input features, without the target column. Use the original feature names and compatible numerical, categorical and boolean values. The example below assumes the CSV is compatible with Pandas type inference; explicitly specify dtypes when necessary to preserve categorical strings or boolean values.

Activate the compatible Python environment and run this command from the repository root:

```bash
cd backend
```

Replace the two paths below with your own downloaded artifact and input CSV paths:

```python
from pathlib import Path

import joblib
import pandas as pd

artifact_path = Path.home() / "Downloads" / "model.joblib"
input_path = Path.home() / "Downloads" / "input.csv"

# Load only after checking the artifact's source and checksum.
pipeline = joblib.load(artifact_path)
features = list(pipeline.feature_names_in_)
records = pd.read_csv(input_path)

if records.columns.has_duplicates or set(records.columns) != set(features):
    raise ValueError("Input columns do not match the model features.")

records = records.loc[:, features]
predictions = pipeline.predict(records)
print(predictions)

if hasattr(pipeline, "predict_proba"):
    probabilities = pipeline.predict_proba(records)
    print(pd.DataFrame(probabilities, columns=pipeline.classes_))
```

You can paste this example into a Python interpreter started from `backend/`. The pipeline handles the fitted preprocessing internally. Do not manually scale or encode the input before calling `predict`.

The example is for trusted, prepared local input. It does not reproduce all of the application's API validation or CSV export safeguards. In particular, Pandas CSV parsing may interpret empty strings or certain categorical values as missing; configure parsing to match the intended feature values.

## Probability outputs

Probability columns follow the order of `pipeline.classes_`. Not every supported estimator exposes `predict_proba`; the configured SVC, for example, does not provide probability outputs. Predicted labels remain available through `predict`.

## Verification performed during development

The binary classification workflow was tested with the Wisconsin Diagnostic Breast Cancer dataset. A downloaded Logistic Regression pipeline was loaded from the backend directory and evaluated on ten sample input records. All ten predicted labels and twenty class probabilities matched the application's batch inference output, with a maximum observed probability difference of zero.

This was an inference consistency check, not an independent test of generalization or clinical performance. The multiclass workflow was also exercised using Iris data.

## Troubleshooting

| Issue | What to check |
|---|---|
| `ModuleNotFoundError: No module named 'app'` | Run Python from `backend/` in a compatible checkout. |
| Dependency or deserialization errors | Compare the environment with the recorded runtime versions. |
| Feature-name mismatch | Use the selected input features, excluding the target. |
| Missing probability output | Check whether the estimator supports `predict_proba`. |
| Checksum mismatch | Stop and obtain a verified artifact. |

## Portability boundaries

The exported artifact is a Python object, not a standalone executable or a language-independent model format. Cross-version and cross-platform compatibility is not guaranteed. Keep the compatible project source and dependency environment alongside the artifact. External inference does not require retraining, but it does require those runtime dependencies.
