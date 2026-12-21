
import {
  Database,
  FlaskConical,
  Boxes,
  Activity,
  ArrowDown,
} from 'lucide-react'


const workflow = [
  {
    label: 'Prepare your data',
    icon: Database,
  },
  {
    label: 'Train and compare models',
    icon: FlaskConical,
  },
  {
    label: 'Register your best model',
    icon: Boxes,
  },
  {
    label: 'Generate predictions',
    icon: Activity,
  },
]


export function AuthLayout({
  title,
  description,
  children,
  footer,
}) {
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[minmax(340px,42%)_1fr]">

      {/* Desktop branding panel */}

      <aside className="relative hidden flex-col overflow-hidden bg-primary p-10 text-white lg:flex xl:p-14">

        <div className="relative z-10 flex items-center gap-3">

          <div className="flex size-11 items-center justify-center rounded-xl bg-accent text-sm font-bold text-text-primary">
            AW
          </div>

          <div>
            <p className="font-semibold">
              AutoML Workbench
            </p>

            <p className="mt-0.5 text-xs text-white/70">
              Machine learning workspace
            </p>
          </div>

        </div>

        <div className="relative z-10 flex flex-1 flex-col justify-center py-12">

          <div className="mb-10 max-w-sm space-y-2">

            {workflow.map((item, index) => {
              const Icon = item.icon

              return (
                <div key={item.label}>

                  <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3">

                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
                      <Icon
                        size={19}
                        aria-hidden="true"
                      />
                    </div>

                    <span className="text-sm font-medium">
                      {item.label}
                    </span>

                  </div>

                  {index < workflow.length - 1 && (
                    <ArrowDown
                      size={16}
                      className="my-2 ml-6 text-accent/60"
                      aria-hidden="true"
                    />
                  )}

                </div>
              )
            })}

          </div>

          <h2 className="text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Build smarter.
            <span className="block text-accent">
              Experiment faster.
            </span>
          </h2>

          <p className="mt-5 max-w-sm text-sm leading-7 text-white/75">
            Your end-to-end machine learning
            workspace, from data preparation
            to model deployment and predictions.
          </p>

        </div>

        <p className="relative z-10 text-xs tracking-widest text-white/60">
          DATA / MODELS / PREDICTIONS
        </p>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-48 -right-48 size-120 rounded-full border border-white/10"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -right-32 size-96 rounded-full border border-white/10"
        />

      </aside>


      {/* Authentication form area */}

      <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10 sm:px-8">

        {/* Mobile branding */}

        <div className="mb-8 flex items-center gap-3 lg:hidden">

          <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white">
            AW
          </div>

          <div>
            <p className="font-semibold text-text-primary">
              AutoML Workbench
            </p>

            <p className="text-xs text-text-secondary">
              Machine learning workspace
            </p>
          </div>

        </div>

        <section
          aria-labelledby="auth-title"
          className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-9"
        >

          <header className="mb-8">

            <h1
              id="auth-title"
              className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl"
            >
              {title}
            </h1>

            {description && (
              <p className="mt-2 text-sm leading-6 text-text-secondary">
                {description}
              </p>
            )}

          </header>

          {children}

          {footer && (
            <footer className="mt-7 border-t border-border pt-6 text-center text-sm text-text-secondary">
              {footer}
            </footer>
          )}

        </section>

        <p className="mt-7 text-center text-xs text-text-secondary">
          AutoML Workbench · Machine learning platform
        </p>

      </main>

    </div>
  )
}
