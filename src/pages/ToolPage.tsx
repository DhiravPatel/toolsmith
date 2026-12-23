import { Suspense, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, Star } from 'lucide-react'
import { toolById } from '@/tools/registry'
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
  const fav = favorites.includes(tool.id)
  const Tool = tool.component

  return (
    <div className={cn('mx-auto flex w-full flex-1 flex-col px-3 pt-4 pb-6 sm:px-5', tool.wide ? 'max-w-[1800px]' : 'max-w-[1500px]')}>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <IconButton
          size="sm"
          className="hidden lg:inline-flex"
          label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
          aria-keyshortcuts="Control+B Meta+B"
          onClick={() => update({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
        </IconButton>
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-0.5 pt-0.5">
          <h1 className="text-xl font-semibold tracking-[-0.015em] text-fg">{tool.name}</h1>
          <p className="text-sm text-fg-muted">{tool.description}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <IconButton size="sm" label={fav ? 'Remove from favourites' : 'Add to favourites'} active={fav} onClick={() => toggleFavorite(tool.id)}>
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
