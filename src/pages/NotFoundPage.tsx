import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useUi } from '@/store/ui'
import { Button } from '@/components/ui/Button'

export default function NotFoundPage() {
  useDocumentTitle('Not found')
  const setPalette = useUi((s) => s.setPalette)
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-fg-muted ring-1 ring-line">
        <Compass className="size-6" aria-hidden />
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-fg">We couldn’t find that page</h1>
      <p className="mt-2 text-fg-muted">The link may be old or mistyped. Try searching for the tool you need.</p>
      <div className="mt-6 flex gap-3">
        <Button variant="primary" onClick={() => setPalette(true)}>
          Search tools
        </Button>
        <Link to="/" className="inline-flex h-9 items-center rounded-lg border border-line-strong px-4 text-sm font-medium text-fg hover:bg-surface-2">
          Go home
        </Link>
      </div>
    </div>
  )
}
