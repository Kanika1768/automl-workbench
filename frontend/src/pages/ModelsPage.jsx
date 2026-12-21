
import { Boxes } from 'lucide-react'
import { PageHeader } from '../components/common/PageHeader'
import { EmptyState } from '../components/common/EmptyState'
import { Card } from '../components/ui/Card'

export function ModelsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Registry"
        description="Manage registered models, versions and trained pipeline artifacts."
      />

      <Card>
        <EmptyState
          icon={Boxes}
          title="Model registry workspace"
          description="Registered models will be accessible after API integration."
        />
      </Card>
    </div>
  )
}
