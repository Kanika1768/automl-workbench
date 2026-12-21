
import { FlaskConical } from 'lucide-react'
import { PageHeader } from '../components/common/PageHeader'
import { EmptyState } from '../components/common/EmptyState'
import { Card } from '../components/ui/Card'

export function ExperimentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Experiments"
        description="Configure, train, compare and track machine learning experiments."
      />

      <Card>
        <EmptyState
          icon={FlaskConical}
          title="Experiment workspace"
          description="Experiment management and training will be available after API integration."
        />
      </Card>
    </div>
  )
}
