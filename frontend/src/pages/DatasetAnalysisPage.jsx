
import {
  useEffect,
  useState,
} from 'react'

import {
  Link,
  useParams,
} from 'react-router-dom'

import {
  ArrowLeft,
  RefreshCw,
  FileSpreadsheet,
  SlidersHorizontal,
} from 'lucide-react'

import { Button } from '../components/ui/Button'
import { Select } from '../components/ui/Select'

import {
  Card,
  CardContent,
} from '../components/ui/Card'

import { PageHeader } from '../components/common/PageHeader'
import { LoadingState } from '../components/common/LoadingState'
import { ErrorState } from '../components/common/ErrorState'

import { AnalysisNavigation } from '../components/analysis/AnalysisNavigation'
import { AnalysisOverview } from '../components/analysis/AnalysisOverview'
import { ColumnProfiles } from '../components/analysis/ColumnProfiles'
import { MissingValuesChart } from '../components/analysis/MissingValuesChart'
import { DataQualityReport } from '../components/analysis/DataQualityReport'
import { NumericalStatistics } from '../components/analysis/NumericalStatistics'
import { NumericalDistribution } from '../components/analysis/NumericalDistribution'
import { CategoricalAnalysis } from '../components/analysis/CategoricalAnalysis'
import { CorrelationHeatmap } from '../components/analysis/CorrelationHeatmap'
import { TargetAnalysis } from '../components/analysis/TargetAnalysis'

import { useDatasetAnalysis } from '../hooks/useDatasetAnalysis'

import { getDataset } from '../api/datasets'

import {
  DEFAULT_HISTOGRAM_BINS,
  DEFAULT_TOP_CATEGORIES,
} from '../api/analysis'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'

import {
  formatNumber,
  formatDate,
  formatFileSize,
} from '../lib/formatters'


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


const ANALYSIS_OPTIONS = [
  5,
  10,
  15,
  20,
  30,
  50,
]


function BackToDatasets() {
  return (
    <Link
      to="/datasets"
      className="inline-flex items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline"
    >
      <ArrowLeft
        aria-hidden="true"
        className="h-4 w-4"
      />

      Back to datasets
    </Link>
  )
}


function DatasetMetadata({
  dataset,
  analyzedAt,
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet
                aria-hidden="true"
                className="h-6 w-6"
              />
            </div>

            <div className="min-w-0">
              <p
                className="break-all font-semibold text-text-primary"
                title={dataset.original_filename}
              >
                {dataset.original_filename}
              </p>

              <p className="mt-1 text-xs text-text-secondary">
                Uploaded{' '}
                {formatDate(dataset.created_at)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-text-secondary">
                Rows
              </dt>

              <dd className="mt-1 font-semibold tabular-nums">
                {formatNumber(dataset.row_count)}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-text-secondary">
                Columns
              </dt>

              <dd className="mt-1 font-semibold tabular-nums">
                {formatNumber(dataset.column_count)}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-text-secondary">
                File size
              </dt>

              <dd className="mt-1 font-semibold">
                {formatFileSize(
                  dataset.file_size_bytes,
                )}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-text-secondary">
                Analyzed
              </dt>

              <dd className="mt-1 text-sm font-medium">
                {formatDate(analyzedAt)}
              </dd>
            </div>
          </dl>
        </div>
      </CardContent>
    </Card>
  )
}


function AnalysisControls({
  bins,
  topN,
  onApply,
}) {
  const [draftBins, setDraftBins] =
    useState(String(bins))

  const [draftTopN, setDraftTopN] =
    useState(String(topN))

  const hasChanges =
    Number(draftBins) !== bins ||
    Number(draftTopN) !== topN

  function handleSubmit(event) {
    event.preventDefault()

    if (!hasChanges) {
      return
    }

    onApply({
      bins: Number(draftBins),
      topN: Number(draftTopN),
    })
  }

  return (
    <Card>
      <CardContent className="p-5">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 xl:flex-row xl:items-end"
        >
          <div className="flex flex-1 items-start gap-3">
            <SlidersHorizontal
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-primary"
            />

            <div>
              <h2 className="font-semibold text-text-primary">
                Analysis settings
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Configure histogram resolution and
                displayed categorical frequencies.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Histogram bins"
              value={draftBins}
              onChange={(event) =>
                setDraftBins(event.target.value)
              }
            >
              {ANALYSIS_OPTIONS.map((option) => (
                <option
                  key={option}
                  value={option}
                >
                  {option}
                </option>
              ))}
            </Select>

            <Select
              label="Top categories"
              value={draftTopN}
              onChange={(event) =>
                setDraftTopN(event.target.value)
              }
            >
              {ANALYSIS_OPTIONS.map((option) => (
                <option
                  key={option}
                  value={option}
                >
                  {option}
                </option>
              ))}
            </Select>
          </div>

          <Button
            type="submit"
            variant="secondary"
            disabled={!hasChanges}
          >
            Apply settings
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}


function AnalysisSection({
  activeSection,
  datasetId,
  analysis,
}) {
  switch (activeSection) {
    case 'numerical':
      return (
        <div className="space-y-5">
          <NumericalStatistics
            statistics={
              analysis.numerical_statistics
            }
          />

          <NumericalDistribution
            distributions={
              analysis.numerical_distributions
            }
          />
        </div>
      )

    case 'categorical':
      return (
        <CategoricalAnalysis
          statistics={
            analysis.categorical_statistics
          }
          columns={analysis.columns}
        />
      )

    case 'correlations':
      return (
        <CorrelationHeatmap
          correlations={analysis.correlations}
        />
      )

    case 'target':
      return (
        <TargetAnalysis
          datasetId={datasetId}
          columns={analysis.columns}
        />
      )

    case 'overview':
    default:
      return (
        <div className="space-y-5">
          <AnalysisOverview
            overview={analysis.overview}
          />

          <MissingValuesChart
            columns={analysis.columns}
          />

          <DataQualityReport
            report={analysis.data_quality}
          />

          <ColumnProfiles
            columns={analysis.columns}
          />
        </div>
      )
  }
}


function AnalysisContent({
  datasetId,
  dataset,
  bins,
  topN,
  activeSection,
  onSectionChange,
}) {
  const {
    analysis,
    error,
    reload,
    isLoading,
    isSuccess,
    isError,
  } = useDatasetAnalysis(
    datasetId,
    {
      bins,
      topN,
    },
  )

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-primary">
          Analysis results
        </h2>

        <Button
          variant="secondary"
          size="sm"
          disabled={isLoading}
          leftIcon={
            <RefreshCw className="h-4 w-4" />
          }
          onClick={reload}
        >
          Refresh analysis
        </Button>
      </div>

      {isLoading && (
        <Card>
          <CardContent className="p-6">
            <LoadingState
              title="Analyzing dataset..."
              description="Calculating statistical summaries, distributions and data quality indicators."
            />
          </CardContent>
        </Card>
      )}

      {isError && (
        <Card>
          <CardContent className="p-6">
            <ErrorState
              title="Unable to analyze dataset"
              description={error}
              onRetry={reload}
            />
          </CardContent>
        </Card>
      )}

      {isSuccess && analysis && (
        <>
          <DatasetMetadata
            dataset={dataset}
            analyzedAt={analysis.analyzed_at}
          />

          <AnalysisNavigation
            activeSection={activeSection}
            onSectionChange={onSectionChange}
          />

          <AnalysisSection
            key={activeSection}
            activeSection={activeSection}
            datasetId={datasetId}
            analysis={analysis}
          />
        </>
      )}
    </div>
  )
}


function DatasetAnalysisWorkspace({
  datasetId,
}) {
  const [metadata, setMetadata] =
    useState(null)

  const [metadataError, setMetadataError] =
    useState(null)

  const [metadataVersion, setMetadataVersion] =
    useState(0)

  const [activeSection, setActiveSection] =
    useState('overview')

  const [settings, setSettings] =
    useState({
      bins: DEFAULT_HISTOGRAM_BINS,
      topN: DEFAULT_TOP_CATEGORIES,
      revision: 0,
    })

  useEffect(() => {
    const controller = new AbortController()

    let active = true

    async function loadMetadata() {
      try {
        const dataset = await getDataset(
          datasetId,
          {
            signal: controller.signal,
          },
        )

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        setMetadata(dataset)
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          isRequestCancelled(requestError)
        ) {
          return
        }

        setMetadataError(
          getApiErrorMessage(requestError),
        )
      }
    }

    loadMetadata()

    return () => {
      active = false
      controller.abort()
    }
  }, [
    datasetId,
    metadataVersion,
  ])

  function retryMetadata() {
    setMetadata(null)
    setMetadataError(null)

    setMetadataVersion(
      (version) => version + 1,
    )
  }

  function applySettings({
    bins,
    topN,
  }) {
    setSettings((previous) => ({
      bins,
      topN,
      revision: previous.revision + 1,
    }))
  }

  return (
    <div className="min-w-0 space-y-6">
      <BackToDatasets />

      <PageHeader
        breadcrumb="Datasets / Analysis"
        title={
          metadata?.name ??
          'Dataset analysis'
        }
        description="Explore dataset characteristics, statistical distributions, correlations and classification target suitability."
      />

      {!metadata && !metadataError && (
        <LoadingState
          title="Loading dataset..."
          description="Retrieving dataset information."
        />
      )}

      {metadataError && (
        <ErrorState
          title="Unable to load dataset"
          description={metadataError}
          onRetry={retryMetadata}
        />
      )}

      {metadata && !metadataError && (
        <>
          <AnalysisControls
            bins={settings.bins}
            topN={settings.topN}
            onApply={applySettings}
          />

          <AnalysisContent
            key={settings.revision}
            datasetId={datasetId}
            dataset={metadata}
            bins={settings.bins}
            topN={settings.topN}
            activeSection={activeSection}
            onSectionChange={setActiveSection}
          />
        </>
      )}
    </div>
  )
}


export function DatasetAnalysisPage() {
  const { datasetId } = useParams()

  if (
    !datasetId ||
    !UUID_PATTERN.test(datasetId)
  ) {
    return (
      <div className="space-y-6">
        <BackToDatasets />

        <PageHeader
          title="Dataset analysis"
        />

        <ErrorState
          title="Invalid dataset ID"
          description="The requested dataset identifier is invalid. Select a dataset from your workspace."
        />
      </div>
    )
  }

  return (
    <DatasetAnalysisWorkspace
      key={datasetId}
      datasetId={datasetId}
    />
  )
}
