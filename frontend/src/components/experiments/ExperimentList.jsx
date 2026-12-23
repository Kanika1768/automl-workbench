
import {
  ExperimentCard,
} from './ExperimentCard'


export function ExperimentList({
  experiments,
  onView,
  onEdit,
  onDelete,
  disabled = false,
}) {
  return (
    <ul
      aria-label="Saved experiments"
      className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2"
    >
      {experiments.map((experiment) => (
        <li
          key={experiment.id}
          className="min-w-0"
        >
          <ExperimentCard
            experiment={experiment}
            onView={onView}
            onEdit={onEdit}
            onDelete={onDelete}
            disabled={disabled}
          />
        </li>
      ))}
    </ul>
  )
}
