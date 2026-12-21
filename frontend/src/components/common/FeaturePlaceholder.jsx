
import { Card } from '../ui/Card'
import { PageHeader } from './PageHeader'
import { EmptyState } from './EmptyState'

export function FeaturePlaceholder({
  title,
  description,
  icon,
  message,
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
      />

      <Card>
        <EmptyState
          icon={icon}
          title={`${title} workspace`}
          description={message}
        />
      </Card>
    </div>
  )
}
