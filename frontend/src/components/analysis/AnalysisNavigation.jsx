
import {
  LayoutDashboard,
  ChartNoAxesColumn,
  ChartBar,
  Grid3X3,
  Target,
} from 'lucide-react'

import { cn } from '../../lib/cn'


const analysisSections = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
  },
  {
    id: 'numerical',
    label: 'Numerical',
    icon: ChartNoAxesColumn,
  },
  {
    id: 'categorical',
    label: 'Categorical',
    icon: ChartBar,
  },
  {
    id: 'correlations',
    label: 'Correlations',
    icon: Grid3X3,
  },
  {
    id: 'target',
    label: 'Target analysis',
    icon: Target,
  },
]


export function AnalysisNavigation({
  activeSection,
  onSectionChange,
}) {
  return (
    <nav
      aria-label="Analysis sections"
      className="min-w-0 rounded-xl border border-border bg-surface p-2"
    >
      <div className="flex gap-1 overflow-x-auto">
        {analysisSections.map((section) => {
          const Icon = section.icon

          const isActive =
            activeSection === section.id

          return (
            <button
              key={section.id}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                onSectionChange(section.id)
              }
              className={cn(
                'flex shrink-0 items-center justify-center gap-2',
                'rounded-lg px-4 py-2.5 text-sm font-medium',
                'whitespace-nowrap transition-colors',
                isActive
                  ? 'bg-primary text-white'
                  : 'text-text-secondary hover:bg-background hover:text-text-primary',
              )}
            >
              <Icon
                aria-hidden="true"
                className="h-4 w-4 shrink-0"
              />

              {section.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
