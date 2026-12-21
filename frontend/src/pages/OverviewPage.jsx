
import { Link } from 'react-router-dom'
import {
  Database,
  FlaskConical,
  Boxes,
  Activity,
  ArrowRight,
} from 'lucide-react'

import { PageHeader } from '../components/common/PageHeader'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../components/ui/Card'

const workflowSteps = [
  {
    title: 'Manage datasets',
    description: 'Upload, inspect and analyze your datasets.',
    path: '/datasets',
    icon: Database,
  },
  {
    title: 'Run experiments',
    description: 'Configure preprocessing and compare machine learning models.',
    path: '/experiments',
    icon: FlaskConical,
  },
  {
    title: 'Register models',
    description: 'Manage trained pipelines and model versions.',
    path: '/models',
    icon: Boxes,
  },
  {
    title: 'Generate predictions',
    description: 'Perform single-record and batch inference.',
    path: '/predictions',
    icon: Activity,
  },
]

export function OverviewPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        description="Manage your end-to-end machine learning workflow."
      />

      <section className="rounded-2xl bg-primary p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Machine Learning Workspace
        </p>

        <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
          Welcome to AutoML Workbench
        </h2>

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/85">
          Explore datasets, train and evaluate machine learning models,
          manage model versions and generate predictions from a unified
          workspace.
        </p>

        <Link
          to="/datasets"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-text-primary hover:bg-accent/90 focus-visible:outline-white"
        >
          Explore datasets
          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Link>
      </section>

      <section aria-labelledby="workflow-heading">
        <h2
          id="workflow-heading"
          className="mb-4 text-lg font-semibold text-text-primary"
        >
          Machine learning workflow
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {workflowSteps.map((step, index) => {
            const Icon = step.icon

            return (
              <Card key={step.path} className="flex flex-col">
                <CardHeader>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon
                        aria-hidden="true"
                        className="h-5 w-5"
                      />
                    </div>

                    <span className="font-mono text-xs text-text-secondary">
                      0{index + 1}
                    </span>
                  </div>

                  <CardTitle as="h3">
                    {step.title}
                  </CardTitle>

                  <CardDescription>
                    {step.description}
                  </CardDescription>
                </CardHeader>

                <CardContent className="mt-auto">
                  <Link
                    to={step.path}
                    className="inline-flex items-center gap-2 rounded text-sm font-semibold text-primary hover:underline"
                  >
                    Open workspace
                    <ArrowRight
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  </Link>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>
    </div>
  )
}
