import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CATEGORIES, scoreTool, TOOLS, type CategoryId } from '@/tools/registry'
import { ToolIndex, ToolRow } from '@/components/ToolIndex'
import { Input } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cn } from '@/lib/cn'

export default function ToolsIndexPage() {
  useDocumentTitle('All tools')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const c = params.get('c') as CategoryId | null

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const results = useMemo(() => {
    if (!q.trim()) return null
    return TOOLS.filter((t) => !c || t.category === c)
      .map((t) => ({ t, s: scoreTool(t, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.t)
  }, [q, c])

  const tab = (active: boolean) => cn('shrink-0 border-b-2 py-2.5 text-sm whitespace-nowrap', active ? 'border-accent font-medium text-fg' : 'border-transparent text-fg-muted hover:text-fg')

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-10 pb-20 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.02em] text-fg">All tools</h1>
        <Input type="search" aria-label="Search tools" value={q} onChange={(e) => set('q', e.target.value)} placeholder="Search by name or task" className="w-full sm:w-72" />
      </div>
      <div className="mt-5 flex gap-6 overflow-x-auto border-b border-line" role="group" aria-label="Filter by group">
        <button type="button" aria-pressed={!c} onClick={() => set('c', null)} className={tab(!c)}>
          All
        </button>
        {CATEGORIES.map((cat) => (
          <button key={cat.id} type="button" aria-pressed={c === cat.id} onClick={() => set('c', cat.id)} className={tab(c === cat.id)}>
            {cat.short}
          </button>
        ))}
      </div>

      {!results ? (
        <div className="-mt-px">
          <ToolIndex categories={CATEGORIES.filter((g) => !c || g.id === c)} />
        </div>
      ) : results.length ? (
        <ul className="mt-4 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((t) => (
            <li key={t.id}>
              <ToolRow tool={t} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={`No tools match “${q}”`} actions={<Button onClick={() => setParams({}, { replace: true })}>Clear search</Button>}>
          Try the name of a format, such as “yaml” or “xlsx”.
        </EmptyState>
      )}
    </div>
  )
}
