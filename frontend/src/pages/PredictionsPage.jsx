
import { useState } from 'react'

import { Activity } from 'lucide-react'

import {
  PageHeader,
} from '../components/common/PageHeader'

import {
  EmptyState,
} from '../components/common/EmptyState'

import { Card } from '../components/ui/Card'

import {
  ModelSelector,
} from '../components/predictions/ModelSelector'

import {
  PredictionWorkspace,
} from '../components/predictions/PredictionWorkspace'

export function PredictionsPage() {
  const [
    selectedModelId,
    setSelectedModelId,
  ] = useState(null)

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Predictions"
        description="Generate predictions using registered machine learning models."
      />

      <ModelSelector
        selectedModelId={selectedModelId}
        onModelChange={setSelectedModelId}
      />

      {selectedModelId ? (
        <PredictionWorkspace
          key={selectedModelId}
          modelId={selectedModelId}
        />
      ) : (
        <Card>
          <EmptyState
            icon={Activity}
            title="Select a model to begin"
            description="Choose a registered model to load its input requirements and generate predictions."
          />
        </Card>
      )}
    </div>
  )
}
