
import { Link } from 'react-router-dom'

import {
  Database,
  FlaskConical,
  RefreshCw,
  ArrowRight,
} from 'lucide-react'

import { useAuth } from '../hooks/useAuth'
import { useDashboard } from '../hooks/useDashboard'

import { PageHeader } from '../components/common/PageHeader'
import { LoadingState } from '../components/common/LoadingState'
import { ErrorState } from '../components/common/ErrorState'

import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'

import {
  DashboardStatistics,
} from '../components/dashboard/DashboardStatistics'

import {
  TrainingActivity,
} from '../components/dashboard/TrainingActivity'

import {
  RecentDatasets,
} from '../components/dashboard/RecentDatasets'

import {
  RecentExperiments,
} from '../components/dashboard/RecentExperiments'

import {
  RecentModels,
} from '../components/dashboard/RecentModels'


function WorkspaceWelcome({ user }) {
  const firstName = user?.full_name
    ?.trim()
    .split(/\s+/)[0]

  return (
    <section className="rounded-2xl bg-primary p-6 text-white sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-accent">
        Machine Learning Workspace
      </p>

      <h2 className="mt-3 break-words text-2xl font-bold tracking-tight sm:text-3xl">
        {firstName
          ? `Welcome, ${firstName}`
          : 'Welcome to AutoML Workbench'}
      </h2>

      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/85">
        Explore datasets, train and evaluate machine learning
        models, manage model versions and generate predictions
        from a unified workspace.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          to="/datasets"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-text-primary hover:bg-accent/90 focus-visible:outline-white"
        >
          <Database
            aria-hidden="true"
            className="h-4 w-4"
          />

          Manage datasets

          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Link>

        <Link
          to="/experiments"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/40 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-white"
        >
          <FlaskConical
            aria-hidden="true"
            className="h-4 w-4"
          />

          Explore experiments
        </Link>
      </div>
    </section>
  )
}


export function OverviewPage() {
  const { user } = useAuth()

  const {
    data,
    error,
    reload,
    isLoading,
    isSuccess,
    isError,
  } = useDashboard()

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Overview"
        description="Monitor your end-to-end machine learning workspace."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={isLoading}
            onClick={reload}
            leftIcon={
              <RefreshCw
                aria-hidden="true"
                className="h-4 w-4"
              />
            }
          >
            Refresh dashboard
          </Button>
        }
      />

      <WorkspaceWelcome user={user} />

      {isLoading && (
        <Card>
          <LoadingState
            title="Loading dashboard..."
            description="Retrieving your workspace statistics and recent activity."
          />
        </Card>
      )}

      {isError && (
        <Card>
          <ErrorState
            title="Unable to load dashboard"
            description={error}
            onRetry={reload}
          />
        </Card>
      )}

      {isSuccess && data && (
        <>
          <DashboardStatistics
            statistics={data.statistics}
          />

          <div className="grid min-w-0 gap-6 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-1">
              <TrainingActivity
                counts={data.training_run_counts}
              />
            </div>

            <div className="min-w-0 xl:col-span-2">
              <RecentExperiments
                experiments={data.recent_experiments}
              />
            </div>
          </div>

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <RecentDatasets
              datasets={data.recent_datasets}
            />

            <RecentModels
              models={data.recent_models}
            />
          </div>
        </>
      )}
    </div>
  )
}
