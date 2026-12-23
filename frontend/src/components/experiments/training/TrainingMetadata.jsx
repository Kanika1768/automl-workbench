import {
  formatNumber,
  formatPercentage,
  formatModelName,
} from '../../../lib/formatters'


const TRAINING_STAGES = [
  {
    key: 'data_preparation_seconds',
    label: 'Data preparation',
  },
  {
    key: 'model_selection_seconds',
    label: 'Model selection',
  },
  {
    key: 'final_training_seconds',
    label: 'Final model training',
  },
  {
    key: 'evaluation_seconds',
    label: 'Model evaluation',
  },
]


function formatDuration(value) {
  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—'
  }

  if (value === 0) {
    return '0 s'
  }

  if (value < 0.001) {
    return '< 0.001 s'
  }

  return `${value.toFixed(3)} s`
}


function formatHyperparameter(value) {
  if (value === null) {
    return 'None'
  }

  if (typeof value === 'boolean') {
    return value ? 'True' : 'False'
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return String(value)
  }

  return '—'
}


// ============================================================
// Reusable metadata disclosure
// ============================================================

function MetadataDisclosure({
  title,
  description,
  children,
}) {
  return (
    <details className="min-w-0 rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer rounded-lg px-4 py-4 focus-visible:outline-2 focus-visible:outline-primary">
        <span className="font-medium text-text-primary">
          {title}
        </span>

        <span className="mt-1 block pl-4 text-xs leading-relaxed text-text-secondary">
          {description}
        </span>
      </summary>

      <div className="min-w-0 space-y-4 border-t border-border p-4">
        {children}
      </div>
    </details>
  )
}


// ============================================================
// Dataset partition
// ============================================================

function DatasetPartition({
  metadata,
}) {
  const trainingRatio =
    metadata.train_size / metadata.total_size

  const testingRatio =
    metadata.test_size / metadata.total_size

  const partitions = [
    {
      label: 'Total observations',
      value: metadata.total_size,
    },
    {
      label: 'Training observations',
      value: metadata.train_size,
    },
    {
      label: 'Test observations',
      value: metadata.test_size,
    },
    {
      label: 'Input features',
      value: metadata.feature_count,
    },
    {
      label: 'Target classes',
      value: metadata.class_count,
    },
  ]

  return (
    <section
      aria-label="Dataset partition"
      className="space-y-4"
    >
      <h4 className="text-base font-semibold text-text-primary">
        Dataset partition
      </h4>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {partitions.map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-border p-4"
          >
            <dt className="text-xs font-medium text-text-secondary">
              {item.label}
            </dt>

            <dd className="mt-2 text-xl font-semibold tabular-nums text-text-primary">
              {formatNumber(item.value)}
            </dd>
          </div>
        ))}
      </dl>

      <div className="space-y-2">
        <div
          aria-hidden="true"
          className="flex h-3 overflow-hidden rounded-full bg-primary/10"
        >
          <div
            className="bg-primary"
            style={{
              width: `${trainingRatio * 100}%`,
            }}
          />

          <div
            className="bg-primary/30"
            style={{
              width: `${testingRatio * 100}%`,
            }}
          />
        </div>

        <div className="flex flex-wrap justify-between gap-2 text-xs text-text-secondary">
          <span>
            Training — {formatPercentage(trainingRatio)}
          </span>

          <span>
            Testing — {formatPercentage(testingRatio)}
          </span>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        These counts represent the actual dataset
        partition used by this training execution.
      </p>
    </section>
  )
}


// ============================================================
// Feature groups
// ============================================================

function FeatureGroup({
  title,
  columns,
}) {
  return (
    <div className="space-y-2">
      <h5 className="text-sm font-medium text-text-primary">
        {title} ({formatNumber(columns.length)})
      </h5>

      {columns.length === 0 ? (
        <p className="text-xs text-text-secondary">
          None
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {columns.map((column) => (
            <li
              key={column}
              className="max-w-full break-all rounded-md border border-border bg-surface-secondary px-2.5 py-1.5 text-xs text-text-primary"
            >
              {column}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}


// ============================================================
// Training feature schema
// ============================================================

function TrainingFeatureSchema({
  metadata,
}) {
  const schema = metadata.feature_schema

  return (
    <MetadataDisclosure
      title="Feature schema"
      description="Target column and feature types used during training."
    >
      <dl className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Target column
        </dt>

        <dd className="mt-2 break-all text-sm font-semibold text-primary">
          {metadata.target_column}
        </dd>
      </dl>

      <FeatureGroup
        title="Numerical features"
        columns={schema.numerical_columns}
      />

      <FeatureGroup
        title="Categorical features"
        columns={schema.categorical_columns}
      />

      <FeatureGroup
        title="Boolean features"
        columns={schema.boolean_columns}
      />

      <div className="border-t border-border pt-4">
        <FeatureGroup
          title="Excluded columns"
          columns={metadata.excluded_columns}
        />
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        Feature counts refer to input columns before
        preprocessing and categorical encoding.
      </p>
    </MetadataDisclosure>
  )
}


// ============================================================
// Winning model hyperparameters
// ============================================================

function WinningHyperparameters({
  modelName,
  hyperparameters,
}) {
  return (
    <MetadataDisclosure
      title="Winning model hyperparameters"
      description="Saved hyperparameter values for the winning candidate."
    >
      <p className="text-sm font-semibold text-primary">
        {formatModelName(modelName)}
      </p>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.entries(hyperparameters).map(
          ([name, value]) => (
            <div
              key={name}
              className="rounded-lg border border-border p-3"
            >
              <dt className="break-all font-mono text-xs text-text-secondary">
                {name}
              </dt>

              <dd className="mt-2 break-all text-sm font-medium text-text-primary">
                {formatHyperparameter(value)}
              </dd>
            </div>
          ),
        )}
      </dl>
    </MetadataDisclosure>
  )
}


// ============================================================
// Training stage durations
// ============================================================

function TrainingDurations({
  durations,
}) {
  const total = durations.total_seconds

  return (
    <MetadataDisclosure
      title="Execution durations"
      description="Time spent in each machine learning pipeline stage."
    >
      <dl className="space-y-4">
        {TRAINING_STAGES.map((stage) => {
          const duration = durations[stage.key]

          const ratio =
            total > 0
              ? Math.min(1, duration / total)
              : 0

          return (
            <div
              key={stage.key}
              className="space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-sm text-text-secondary">
                  {stage.label}
                </dt>

                <dd className="text-sm font-semibold tabular-nums text-text-primary">
                  {formatDuration(duration)}
                </dd>
              </div>

              <div
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-full bg-primary/10"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${ratio * 100}%`,
                  }}
                />
              </div>
            </div>
          )
        })}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <dt className="text-sm font-semibold text-text-primary">
            Total pipeline duration
          </dt>

          <dd className="text-lg font-semibold tabular-nums text-primary">
            {formatDuration(total)}
          </dd>
        </div>
      </dl>

      <p className="text-xs leading-relaxed text-text-secondary">
        Total pipeline duration may include additional
        overhead beyond the individual measured stages.
      </p>
    </MetadataDisclosure>
  )
}


// ============================================================
// Complete training metadata
// ============================================================

export function TrainingMetadata({
  metadata,
  modelName,
}) {
  if (!metadata) {
    return null
  }

  return (
    <section
      aria-label="Training metadata"
      className="min-w-0 space-y-5"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight text-text-primary">
          Training metadata
        </h3>

        <p className="text-sm leading-relaxed text-text-secondary">
          Inspect the actual dataset partition,
          feature schema, model parameters and
          execution durations recorded for this run.
        </p>
      </div>

      <DatasetPartition
        metadata={metadata}
      />

      <TrainingFeatureSchema
        metadata={metadata}
      />

      <WinningHyperparameters
        modelName={modelName}
        hyperparameters={
          metadata.best_model_hyperparameters
        }
      />

      <TrainingDurations
        durations={metadata.durations}
      />
    </section>
  )
}