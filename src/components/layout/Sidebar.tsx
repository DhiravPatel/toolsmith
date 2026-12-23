import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { ChevronRight, Search, Star } from 'lucide-react'
import { CATEGORIES, scoreTool, TOOLS, toolById, type ToolDef } from '@/tools/registry'
import { usePrefs } from '@/store/prefs'
import { cn } from '@/lib/cn'

function ToolLink({ tool, onNavigate }: { tool: ToolDef; onNavigate?: () => void }) {
  return (
    <NavLink
      to={`/tools/${tool.id}`}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors',
          isActive ? 'bg-surface text-fg font-medium shadow-sm ring-1 ring-line' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          <tool.icon className={cn('size-4 shrink-0', isActive ? 'text-accent' : 'text-fg-subtle group-hover:text-fg-muted')} aria-hidden />
          <span className="truncate">{tool.name}</span>
          {tool.isNew && <span className="ml-auto rounded bg-accent-soft px-1.5 text-[10px] font-semibold text-accent-soft-fg">NEW</span>}
        </>
      )}
    </NavLink>
  )
}

/** Tool navigation: filter, favourites and collapsible groups. */
export function Sidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const [filter, setFilter] = useState('')
  const favorites = usePrefs((s) => s.favorites)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const scroller = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  // Keep the current tool visible when arriving via a deep link.
  useEffect(() => {
    scroller.current?.querySelector('a[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname])

  const matches = useMemo(() => {
    if (!filter.trim()) return null
    return TOOLS.map((t) => ({ t, s: scoreTool(t, filter) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.t)
  }, [filter])

  const favTools = favorites.map(toolById).filter((t): t is ToolDef => Boolean(t))

  return (
    <nav aria-label="Tools" className={cn('flex min-h-0 flex-col', className)}>
      <div className="p-3 pb-2">
        <label className="relative block">
          <span className="sr-only">Filter tools</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
            placeholder="Filter tools"
            className="h-8 w-full rounded-lg border border-line bg-surface pr-2 pl-8 text-[13px] text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
          />
        </label>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {matches ? (
          <div className="space-y-0.5">
            {matches.length === 0 && <p className="px-2.5 py-6 text-center text-[13px] text-fg-subtle">No tools match.</p>}
            {matches.map((t) => (
              <ToolLink key={t.id} tool={t} onNavigate={onNavigate} />
            ))}
          </div>
        ) : (
          <>
            {favTools.length > 0 && (
              <div className="mb-3">
                <p className="flex items-center gap-1.5 px-2.5 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
                  <Star className="size-3" aria-hidden /> Favourites
                </p>
                <div className="space-y-0.5">
                  {favTools.map((t) => (
                    <ToolLink key={t.id} tool={t} onNavigate={onNavigate} />
                  ))}
                </div>
              </div>
            )}
            {CATEGORIES.map((c) => {
              const closed = collapsed[c.id]
              return (
                <div key={c.id} className="mb-1">
                  <button
                    type="button"
                    aria-expanded={!closed}
                    onClick={() => setCollapsed((s) => ({ ...s, [c.id]: !closed }))}
                    className="flex w-full items-center gap-1.5 rounded-md px-2.5 pt-2.5 pb-1.5 text-left text-[11px] font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg"
                  >
                    <ChevronRight className={cn('size-3 transition-transform', !closed && 'rotate-90')} aria-hidden />
                    {c.short}
                  </button>
                  {!closed && (
                    <div className="space-y-0.5">
                      {TOOLS.filter((t) => t.category === c.id).map((t) => (
                        <ToolLink key={t.id} tool={t} onNavigate={onNavigate} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
    </nav>
  )
}
