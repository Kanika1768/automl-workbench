
import {
  Boxes,
  RefreshCw,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { Button } from '../ui/Button'
import { Select } from '../ui/Select'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  LoadingState,
} from '../common/LoadingState'

import {
  ErrorState,
} from '../common/ErrorState'

import {
  EmptyState,
} from '../common/EmptyState'

import {
  RegisteredModelsPagination,
} from '../models/RegisteredModelsPagination'

import {
  useRegisteredModels,
} from '../../hooks/useRegisteredModels'

import {
  formatModelName,
} from '../../lib/formatters'

export function ModelSelector({
  selectedModelId,
  onModelChange,
}) {
  const navigate = useNavigate()

  const {
    models,
    total,
    page,
    pageSize,
    totalPages,
    error,
    reload,
    goToPage,
    isLoading,
    isSuccess,
    isError,
  } = useRegisteredModels()

  function handleRefresh() {
    onModelChange(null)
    reload()
  }

  function handlePageChange(nextPage) {
    if (goToPage(nextPage)) {
      onModelChange(null)
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>
              Select a registered model
            </CardTitle>

            <CardDescription>
              Choose a trained model and version
              to generate predictions.
            </CardDescription>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={isLoading}
            onClick={handleRefresh}
            leftIcon={
              <RefreshCw className="h-4 w-4" />
            }
          >
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading && (
          <LoadingState
            title="Loading registered models..."
          />
        )}

        {isError && (
          <ErrorState
            title="Unable to load registered models"
            description={error}
            onRetry={handleRefresh}
          />
        )}

        {isSuccess && models.length === 0 && (
          <EmptyState
            icon={Boxes}
            title="No registered models available"
            description="Train a classification model before generating predictions."
            action={
              <Button
                onClick={() =>
                  navigate('/experiments')
                }
              >
                Go to experiments
              </Button>
            }
          />
        )}

        {isSuccess && models.length > 0 && (
          <>
            <Select
              label="Registered model"
              placeholder="Choose a model"
              value={selectedModelId ?? ''}
              onChange={(event) =>
                onModelChange(
                  event.target.value || null,
                )
              }
              helperText="Each model version uses its own fitted pipeline and input schema."
            >
              {models.map((model) => (
                <option
                  key={model.id}
                  value={model.id}
                >
                  {formatModelName(
                    model.model_name,
                  )}{' '}
                  v{model.version}
                  {' — Experiment '}
                  {model.experiment_id.slice(
                    0,
                    8,
                  )}
                </option>
              ))}
            </Select>

            {totalPages > 1 && (
              <RegisteredModelsPagination
                page={page}
                pageSize={pageSize}
                total={total}
                totalPages={totalPages}
                onPageChange={handlePageChange}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
