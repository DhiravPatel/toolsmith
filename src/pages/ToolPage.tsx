import { Suspense, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronRight, PanelLeftClose, PanelLeftOpen, ShieldCheck, Star } from 'lucide-react'
import { categoryById, toolById } from '@/tools/registry'
import { ToolIdContext } from '@/hooks/useToolState'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { usePrefs } from '@/store/prefs'
import { ToolErrorBoundary } from '@/components/ErrorBoundary'
import { IconButton } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import NotFoundPage from './NotFoundPage'

export default function ToolPage() {
  const { toolId = '' } = useParams()
  const tool = toolById(toolId)
  const visit = usePrefs((s) => s.visit)
  const favorites = usePrefs((s) => s.favorites)
  const toggleFavorite = usePrefs((s) => s.toggleFavorite)
  const collapsed = usePrefs((s) => s.sidebarCollapsed)
  const update = usePrefs((s) => s.update)
  useDocumentTitle(tool?.name)

  useEffect(() => {
    if (tool) visit(tool.id)
  }, [tool, visit])

  if (!tool) return <NotFoundPage />
  const category = categoryById(tool.category)
  const fav = favorites.includes(tool.id)
  const Tool = tool.component

  return (
    <div className={cn('mx-auto flex w-full flex-1 flex-col px-3 pt-4 pb-6 sm:px-5', tool.wide ? 'max-w-[1800px]' : 'max-w-[1500px]')}>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <IconButton
          size="sm"
          className="mt-1 hidden lg:inline-flex"
          label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
          aria-keyshortcuts="Control+B Meta+B"
          onClick={() => update({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
        </IconButton>
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-accent shadow-card">
          <tool.icon className="size-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-fg-subtle">
            <Link to="/tools" className="hover:text-fg">
              Tools
            </Link>
            <ChevronRight className="size-3" aria-hidden />
            <Link to={`/tools?c=${category.id}`} className="hover:text-fg">
              {category.label}
            </Link>
          </nav>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-fg sm:text-xl">{tool.name}</h1>
          <p className="mt-0.5 text-[13px] text-fg-muted">{tool.description}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-fg-subtle sm:flex" title="This tool runs entirely in your browser.">
            <ShieldCheck className="size-3.5 text-success" aria-hidden />
            Runs locally
          </span>
          <IconButton label={fav ? 'Remove from favourites' : 'Add to favourites'} active={fav} onClick={() => toggleFavorite(tool.id)}>
            <Star className={cn(fav && 'fill-current')} aria-hidden />
          </IconButton>
        </div>
      </div>
      <ToolIdContext.Provider value={tool.id}>
        <ToolErrorBoundary key={tool.id} toolName={tool.name}>
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center py-24">
                <Spinner />
              </div>
            }
          >
            <div className="flex min-h-0 flex-1 flex-col">
              <Tool />
            </div>
          </Suspense>
        </ToolErrorBoundary>
      </ToolIdContext.Provider>
    </div>
  )
}
