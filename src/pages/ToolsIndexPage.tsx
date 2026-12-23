import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { CATEGORIES, scoreTool, TOOLS, type CategoryId } from '@/tools/registry'
import { ToolCard } from '@/components/ToolCard'
import { EmptyState } from '@/components/ui/misc'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cn } from '@/lib/cn'

export default function ToolsIndexPage() {
  useDocumentTitle('All tools')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const c = (params.get('c') as CategoryId | null) ?? null

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const results = useMemo(() => {
    const list = TOOLS.filter((t) => !c || t.category === c)
    if (!q.trim()) return null
    return list
      .map((t) => ({ t, s: scoreTool(t, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.t)
  }, [q, c])

  const groups = CATEGORIES.filter((g) => !c || g.id === c)

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-14">
      <h1 className="text-3xl font-semibold tracking-tight text-fg">All tools</h1>
      <p className="mt-2 text-fg-muted">{TOOLS.length} tools that run entirely in your browser.</p>

      <div className="sticky top-14 z-10 -mx-5 mt-6 border-b border-line bg-bg/85 px-5 py-3 backdrop-blur">
        <label className="relative block max-w-xl">
          <span className="sr-only">Search tools</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => set('q', e.target.value)}
            placeholder="Search, e.g. “jwt”, “csv to excel”, “sha256”"
            className="h-10 w-full rounded-xl border border-line-strong bg-surface pr-9 pl-9 text-sm text-fg shadow-sm placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
          />
          {q && (
            <button type="button" onClick={() => set('q', null)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-fg-subtle hover:text-fg" aria-label="Clear search">
              <X className="size-4" aria-hidden />
            </button>
          )}
        </label>
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
          <Chip active={!c} onClick={() => set('c', null)}>
            All
          </Chip>
          {CATEGORIES.map((cat) => (
            <Chip key={cat.id} active={c === cat.id} onClick={() => set('c', c === cat.id ? null : cat.id)}>
              <cat.icon className="size-3.5" aria-hidden />
              {cat.short}
            </Chip>
          ))}
        </div>
      </div>

      {results ? (
        results.length ? (
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </div>
        ) : (
          <EmptyState icon={<Search />} title={`No tools match “${q}”`}>
            Try a different word, or clear the category filter.
          </EmptyState>
        )
      ) : (
        <div className="mt-8 space-y-12">
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`cat-${g.id}`}>
              <div className="mb-4 flex items-center gap-3">
                <g.icon className="size-5 text-accent" aria-hidden />
                <h2 id={`cat-${g.id}`} className="text-lg font-semibold text-fg">
                  {g.label}
                </h2>
                <span className="text-sm text-fg-subtle">{g.description}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {TOOLS.filter((t) => t.category === g.id).map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors',
        active ? 'border-inverse bg-inverse text-inverse-fg' : 'border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg',
      )}
    >
      {children}
    </button>
  )
}
