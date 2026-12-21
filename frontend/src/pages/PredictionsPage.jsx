
import { Activity } from 'lucide-react'
import { PageHeader } from '../components/common/PageHeader'
import { EmptyState } from '../components/common/EmptyState'
import { Card } from '../components/ui/Card'

export function PredictionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Predictions"
        description="Generate single-record and batch predictions using registered models."
      />

      <Card>
        <EmptyState
          icon={Activity}
          title="Prediction workspace"
          description="Model selection and inference will be available after API integration."
        />
      </Card>
    </div>
  )
}
