import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { ChevronRight, Search } from 'lucide-react'
import { CATEGORIES, scoreTool, TOOLS, toolById, type ToolDef } from '@/tools/registry'
import { usePrefs } from '@/store/prefs'
import { cn } from '@/lib/cn'

function ToolLink({ tool, onNavigate }: { tool: ToolDef; onNavigate?: () => void }) {
  return (
    <NavLink
      to={`/tools/${tool.id}`}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn('block truncate border-l-2 py-[5px] pr-2 pl-3 text-[13px]', isActive ? 'border-accent bg-accent-soft font-medium text-accent-soft-fg' : 'border-transparent text-fg-muted hover:bg-surface-2 hover:text-fg')
      }
    >
      {tool.name}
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
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pb-6">
        {matches ? (
          <div>
            {matches.length === 0 && <p className="px-2.5 py-6 text-center text-[13px] text-fg-subtle">No tools match.</p>}
            {matches.map((t) => (
              <ToolLink key={t.id} tool={t} onNavigate={onNavigate} />
            ))}
          </div>
        ) : (
          <>
            {favTools.length > 0 && (
              <div className="mb-3">
                <p className="flex items-center gap-1.5 px-3 pt-3 pb-1 text-[13px] font-semibold text-fg">
                  Favourites
                </p>
                <div>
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
                    className="flex w-full items-center gap-1.5 px-3 pt-3 pb-1 text-left text-[13px] font-semibold text-fg"
                  >
                    {c.short}
                    <ChevronRight className={cn('ml-auto size-3 text-fg-subtle', !closed && 'rotate-90')} aria-hidden />
                  </button>
                  {!closed && (
                    <div>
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
