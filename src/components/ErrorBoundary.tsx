import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from './ui/Button'

const isChunkError = (error: unknown) => error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(error.message)

/** Shown when a route fails to render or a lazy chunk fails to load. */
export function RouteError() {
  const error = useRouteError()
  const notFound = isRouteErrorResponse(error) && error.status === 404
  const chunk = isChunkError(error)
  if (!notFound) console.error(error)
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning ring-1 ring-warning/20">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-fg">{notFound ? 'Page not found' : chunk ? 'A new version is available' : 'Something went wrong'}</h1>
      <p className="mt-2 text-fg-muted">
        {notFound
          ? 'The link may be old or mistyped.'
          : chunk
            ? 'Part of the app could not be loaded, usually because it was just updated. Reload to continue.'
            : 'An unexpected error stopped this page. Your data never left your device. Reloading usually fixes it.'}
      </p>
      <div className="mt-6 flex gap-3">
        {!notFound && (
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        )}
        <Link to="/" reloadDocument={!notFound} className="inline-flex h-9 items-center rounded-lg border border-line-strong px-4 text-sm font-medium text-fg hover:bg-surface-2">
          Go home
        </Link>
      </div>
    </div>
  )
}

/** Catches errors inside a single tool so the rest of the app keeps working. */
export class ToolErrorBoundary extends Component<{ children: ReactNode; toolName: string }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const chunk = isChunkError(error)
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-[var(--radius-card)] border border-line bg-surface px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-danger-soft text-danger ring-1 ring-danger/20">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-fg">{chunk ? 'This tool could not be loaded' : `${this.props.toolName} hit an error`}</h2>
        <p className="mt-1 max-w-md text-sm text-fg-muted">{chunk ? 'Check your connection or reload. If the app was just updated, a reload fetches the new version.' : error.message}</p>
        <div className="mt-5 flex gap-2">
          <Button
            icon={<RotateCcw aria-hidden />}
            onClick={() => {
              if (chunk) window.location.reload()
              else this.setState({ error: null })
            }}
          >
            {chunk ? 'Reload' : 'Try again'}
          </Button>
        </div>
      </div>
    )
  }
}
