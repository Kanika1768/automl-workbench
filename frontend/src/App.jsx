
function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-12">
      <section className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-8 shadow-sm sm:p-12">

        <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-xl font-bold text-white">
          AW
        </div>

        <span className="text-xs font-semibold uppercase tracking-widest text-primary">
          Machine Learning Workspace
        </span>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
          AutoML Workbench
        </h1>

        <p className="mt-4 leading-relaxed text-text-secondary">
          An end-to-end platform for automated machine learning,
          experiment tracking, model evaluation and inference.
        </p>

        <div className="mt-8 border-t border-border pt-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 text-sm font-medium text-success">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-success"
            />
            Frontend initialized
          </div>

          <p className="mt-4 font-mono text-xs text-text-secondary">
            Version 0.1.0
          </p>
        </div>

      </section>
    </main>
  )
}

export default App
