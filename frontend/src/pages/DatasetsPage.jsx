
import { Database } from 'lucide-react'
import { PageHeader } from '../components/common/PageHeader'
import { EmptyState } from '../components/common/EmptyState'
import { Card } from '../components/ui/Card'

export function DatasetsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Datasets"
        description="Upload, preview, analyze and manage your datasets."
      />

      <Card>
        <EmptyState
          icon={Database}
          title="Dataset workspace"
          description="Dataset management will be available after API integration."
        />
      </Card>
    </div>
  )
}
