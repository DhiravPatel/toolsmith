import { Suspense, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Link2, PanelLeftClose, PanelLeftOpen, Star } from 'lucide-react'
import { toolById } from '@/tools/registry'
import { setSharedState, shareableState, ToolIdContext } from '@/hooks/useToolState'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { usePrefs } from '@/store/prefs'
import { ToolErrorBoundary } from '@/components/ErrorBoundary'
import { IconButton } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/clipboard'
import { decodeShare, encodeShare, isShareHash, MAX_LINK_CHARS } from '@/lib/share'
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

  const { hash } = useLocation()
  const navigate = useNavigate()
  // Changes whenever a link is opened, so the tool restarts with its values.
  const [linkCount, setLinkCount] = useState(0)
  const opening = tool !== undefined && isShareHash(hash)
  useEffect(() => {
    if (!opening) return
    let stale = false
    void decodeShare(hash).then((values) => {
      if (stale) return
      setSharedState(values && { toolId, values })
      setLinkCount((n) => n + 1)
      if (!values) toast.error('This link is damaged or was cut off. Ask for it to be sent again.')
      void navigate(`/tools/${toolId}`, { replace: true })
    })
    return () => {
      stale = true
    }
  }, [opening, hash, toolId, navigate])
  // Once this visit to the tool ends, the link has done its job.
  useEffect(() => {
    if (linkCount) return () => setSharedState(null)
  }, [toolId, linkCount])

  if (!tool) return <NotFoundPage />

  const share = async () => {
    const link = `${window.location.origin}/tools/${tool.id}${await encodeShare(shareableState(tool.id))}`
    if (link.length > MAX_LINK_CHARS) toast.error('There is too much here to fit in a link. Download the result and send the file instead.')
    else await copyText(link, 'Link copied. Anyone with it can see what you entered.')
  }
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
          {!tool.noShare && !tool.wide && (
            <IconButton size="sm" label="Copy a link to this" onClick={() => void share()}>
              <Link2 aria-hidden />
            </IconButton>
          )}
          <IconButton size="sm" label={fav ? 'Remove from favourites' : 'Add to favourites'} active={fav} onClick={() => toggleFavorite(tool.id)}>
            <Star className={cn(fav && 'fill-current')} aria-hidden />
          </IconButton>
        </div>
      </div>
      <ToolIdContext.Provider value={tool.id}>
        <ToolErrorBoundary key={`${tool.id}-${linkCount}`} toolName={tool.name}>
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center py-24">
                <Spinner />
              </div>
            }
          >
            <div className="flex min-h-0 flex-1 flex-col">
              {opening ? null : <Tool />}
            </div>
          </Suspense>
        </ToolErrorBoundary>
      </ToolIdContext.Provider>
    </div>
  )
}
