import {
  ExperimentConfigurationSummary,
} from '../ExperimentConfigurationSummary'


const ENVIRONMENT_LABELS = {
  python: 'Python',
  sklearn: 'Scikit-learn',
  scikit_learn: 'Scikit-learn',
  pandas: 'Pandas',
  numpy: 'NumPy',
  scipy: 'SciPy',
  joblib: 'Joblib',
  threadpoolctl: 'Threadpoolctl',
  platform: 'Platform',
  architecture: 'Architecture',
}


// ============================================================
// Historical dataset column membership
// ============================================================

function getHistoricalDataset(metadata) {
  if (!metadata) {
    return null
  }

  return {
    column_names: [
      ...metadata.feature_schema.feature_columns,
      ...metadata.excluded_columns,
      metadata.target_column,
    ],
  }
}


// ============================================================
// Dataset fingerprint
// ============================================================

function DatasetFingerprint({
  checksum,
}) {
  return (
    <section
      aria-label="Dataset fingerprint"
      className="space-y-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-text-primary">
          Dataset fingerprint
        </h4>

        <p className="text-xs leading-relaxed text-text-secondary">
          SHA-256 checksum of the dataset
          associated with this training run.
        </p>
      </div>

      <div className="rounded-md border border-border bg-surface-secondary p-3">
        <code className="select-all break-all text-xs leading-relaxed text-text-primary">
          {checksum || '—'}
        </code>
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        The checksum helps verify dataset
        identity and detect changes to its
        contents.
      </p>
    </section>
  )
}


// ============================================================
// Runtime environment
// ============================================================

function RuntimeEnvironment({
  environment,
}) {
  const entries = Object.entries(
    environment ?? {},
  )

  return (
    <details className="min-w-0 rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer rounded-lg px-4 py-4 focus-visible:outline-2 focus-visible:outline-primary">
        <span className="font-medium text-text-primary">
          Runtime environment
        </span>

        <span className="mt-1 block pl-4 text-xs leading-relaxed text-text-secondary">
          Software versions and execution
          environment recorded during training.
        </span>
      </summary>

      <div className="border-t border-border p-4">
        {entries.length === 0 ? (
          <p className="text-sm text-text-secondary">
            Environment information is unavailable.
          </p>
        ) : (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {entries.map(([key, value]) => (
              <div
                key={key}
                className="min-w-0 rounded-lg border border-border p-3"
              >
                <dt className="break-all text-xs font-medium text-text-secondary">
                  {Object.hasOwn(
                    ENVIRONMENT_LABELS,
                    key,
                  )
                    ? ENVIRONMENT_LABELS[key]
                    : key}
                </dt>

                <dd className="mt-2 break-all font-mono text-sm text-text-primary">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </details>
  )
}


// ============================================================
// Historical configuration snapshot
// ============================================================

function ConfigurationSnapshot({
  configuration,
  metadata,
}) {
  const historicalDataset =
    getHistoricalDataset(metadata)

  return (
    <details className="min-w-0 rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer rounded-lg px-4 py-4 focus-visible:outline-2 focus-visible:outline-primary">
        <span className="font-medium text-text-primary">
          Configuration snapshot
        </span>

        <span className="mt-1 block pl-4 text-xs leading-relaxed text-text-secondary">
          Original machine learning settings
          captured for this training execution.
        </span>
      </summary>

      <div className="min-w-0 space-y-4 border-t border-border p-4">
        <p className="text-sm leading-relaxed text-text-secondary">
          This snapshot reflects the settings
          recorded when the training run was
          created. Subsequent experiment edits
          do not change these saved settings.
        </p>

        {configuration ? (
          <>
            <ExperimentConfigurationSummary
              configuration={configuration}
              dataset={historicalDataset}
            />

            <p className="text-xs leading-relaxed text-text-secondary">
              Historical feature counts are derived
              from the saved training feature schema.
              The original dataset name is not stored
              in this snapshot.
            </p>
          </>
        ) : (
          <p className="text-sm text-text-secondary">
            Configuration snapshot is unavailable.
          </p>
        )}
      </div>
    </details>
  )
}


// ============================================================
// Complete training reproducibility section
// ============================================================

export function TrainingReproducibility({
  run,
}) {
  if (!run) {
    return null
  }

  return (
    <section
      aria-label="Training reproducibility"
      className="min-w-0 space-y-5"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight text-text-primary">
          Training reproducibility
        </h3>

        <p className="text-sm leading-relaxed text-text-secondary">
          Inspect the saved configuration,
          dataset fingerprint and runtime
          environment associated with this run.
        </p>
      </div>

      <DatasetFingerprint
        checksum={run.dataset_checksum}
      />

      <RuntimeEnvironment
        environment={run.environment_metadata}
      />

      <ConfigurationSnapshot
        configuration={
          run.configuration_snapshot
        }
        metadata={run.training_metadata}
      />

      <p className="text-xs leading-relaxed text-text-secondary">
        These records support reproducibility
        and experiment auditing. Exact
        reproduction also depends on access
        to the original dataset, implementation
        and compatible execution environment.
      </p>
    </section>
  )
}