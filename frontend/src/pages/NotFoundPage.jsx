
import { Link } from 'react-router-dom'
import { ArrowLeft, FileQuestion } from 'lucide-react'
import { Card } from '../components/ui/Card'

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-lg p-8 text-center sm:p-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <FileQuestion
            aria-hidden="true"
            className="h-8 w-8"
          />
        </div>

        <p className="mt-6 font-mono text-sm font-semibold text-primary">
          404
        </p>

        <h1 className="mt-2 text-2xl font-bold text-text-primary">
          Page not found
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-text-secondary">
          The page you are looking for does not exist or is no longer
          available.
        </p>

        <Link
          to="/"
          className="mx-auto mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover"
        >
          <ArrowLeft
            aria-hidden="true"
            className="h-4 w-4"
          />
          Back to overview
        </Link>
      </Card>
    </div>
  )
}
