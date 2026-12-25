import { useMemo, type ReactNode } from 'react'
import { AlertTriangle, SearchX } from 'lucide-react'
import { Pane } from '@/components/tool/Pane'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { pluralize } from '@/lib/format'
import { CodeBlock } from './CodeBlock'
import { fillPieces, searchRecipes, type Recipe } from './recipe'

export interface NameField {
  id: string
  label: string
  value: string
}

/** Searchable commands or queries with the user's own names filled in. */
export function RecipeList({ recipes, names, placeholder, shell, options }: { recipes: Recipe[]; names: NameField[]; placeholder: string; shell?: boolean; options?: ReactNode }) {
  const [query, setQuery] = useToolState('query', '')
  const [mine, setMine] = useToolState<Record<string, string>>('names', {})
  const found = useMemo(() => searchRecipes(recipes, query), [recipes, query])
  const values = useMemo(() => Object.fromEntries(names.map((n) => [n.id, mine[n.id]?.trim() || n.value])), [names, mine])
  // Searching ranks by best match, so groups only make sense without a search.
  const groups = query.trim() ? [['', found] as const] : [...new Set(found.map((r) => r.group))].map((g) => [g, found.filter((r) => r.group === g)] as const)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} className="h-10 min-w-0 flex-1 basis-64" />
        {options}
      </div>
      <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <Pane title="Your names" fill={false} className="lg:sticky lg:top-3" bodyClassName="p-4" footer="Type yours once and every example uses them.">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            {names.map((n) => (
              <Field key={n.id} label={n.label}>
                {(p) => <Input {...p} value={mine[n.id] ?? ''} placeholder={n.value} onChange={(e) => setMine({ ...mine, [n.id]: e.target.value })} className="h-8 font-mono text-[13px]" spellCheck={false} autoComplete="off" />}
              </Field>
            ))}
          </div>
        </Pane>
        <div className="min-w-0 space-y-6">
          {query.trim() && found.length > 0 && <p className="text-[13px] text-fg-muted">{pluralize(found.length, 'match', 'matches')}</p>}
          {!found.length && (
            <EmptyState icon={<SearchX />} title="Nothing matches that" actions={<Button onClick={() => setQuery('')}>Show all</Button>}>
              Try a single word, such as “undo” or “duplicate”.
            </EmptyState>
          )}
          {groups.map(([group, list]) => (
            <section key={group}>
              {group && <h2 className="mb-2 text-[15px] font-semibold text-fg">{group}</h2>}
              <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface empty:hidden">
                {list.map((r) => (
                  <li key={r.id} className="px-4 py-3.5">
                    <h3 className="text-sm font-semibold text-fg">{r.title}</h3>
                    <p className="mt-0.5 text-[13px] text-fg-muted">{r.about}</p>
                    {r.careful && (
                      <p className="mt-1 flex items-start gap-1.5 text-[13px] text-warning">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        {r.careful}
                      </p>
                    )}
                    <CodeBlock code={fillPieces(r.code, values, shell)} label={`Copy: ${r.title}`} className="mt-2" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
