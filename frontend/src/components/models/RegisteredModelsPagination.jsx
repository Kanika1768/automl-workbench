import {
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import { Button } from '../ui/Button'

import {
  formatNumber,
} from '../../lib/formatters'


export function RegisteredModelsPagination({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  disabled = false,
}) {
  const firstItem = total === 0
    ? 0
    : (page - 1) * pageSize + 1

  const lastItem = Math.min(
    page * pageSize,
    total,
  )


  return (
    <nav
      aria-label="Registered model pagination"
      className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-text-secondary">
        Showing {formatNumber(firstItem)}
        {'–'}
        {formatNumber(lastItem)}
        {' of '}
        {formatNumber(total)}
        {total === 1
          ? ' model'
          : ' models'}
      </p>

      <div className="flex items-center gap-2">

        <Button
          variant="secondary"
          size="sm"
          disabled={disabled || page <= 1}
          aria-label="Previous model page"
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Button>

        <span
          aria-live="polite"
          className="whitespace-nowrap px-2 text-sm"
        >
          Page {formatNumber(page)}
          {' of '}
          {formatNumber(totalPages)}
        </span>

        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled || page >= totalPages
          }
          aria-label="Next model page"
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Button>

      </div>
    </nav>
  )
}