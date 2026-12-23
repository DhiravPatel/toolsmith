import { useMemo } from 'react'
import { AlertCircle, ScanSearch } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Input, Segmented } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { copyText } from '@/lib/clipboard'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { parseJson, stringify } from './lib'
import { JsonPathError, query, type Match } from './jsonpath'
import { preview } from './diff'

const SAMPLE = JSON.stringify(
  {
    store: {
      name: 'Corner Books',
      book: [
        { category: 'reference', author: 'Nigel Rees', title: 'Sayings of the Century', price: 8.95, tags: ['quotes'] },
        { category: 'fiction', author: 'Evelyn Waugh', title: 'Sword of Honour', price: 12.99, inStock: true },
        { category: 'fiction', author: 'Herman Melville', title: 'Moby Dick', isbn: '0-553-21311-3', price: 8.99, tags: ['classic', 'sea'] },
        { category: 'fiction', author: 'J. R. R. Tolkien', title: 'The Lord of the Rings', isbn: '0-395-19395-8', price: 22.99, inStock: false },
      ],
      bicycle: { color: 'red', price: 19.95 },
    },
    expensive: 10,
  },
  null,
  2,
)

const EXAMPLES: { q: string; d: string }[] = [
  { q: '$.store.book[*].author', d: 'Authors of all books' },
  { q: '$..author', d: 'Every author, at any depth' },
  { q: '$.store.*', d: 'Everything directly in the store' },
  { q: '$.store..price', d: 'Price of everything in the store' },
  { q: '$..book[2]', d: 'The third book' },
  { q: '$..book[-1]', d: 'The last book' },
  { q: '$..book[0,1]', d: 'The first two books (union)' },
  { q: '$..book[:2]', d: 'The first two books (slice)' },
  { q: '$..book[::-1].title', d: 'Titles in reverse order' },
  { q: "$..book['title','price']", d: 'Title and price of each book' },
  { q: '$..book[?(@.isbn)]', d: 'Books that have an ISBN' },
  { q: '$..book[?(@.price < 10)].title', d: 'Titles cheaper than 10' },
  { q: '$..book[?(@.price > $.expensive)]', d: 'Compare against the root' },
  { q: "$..book[?(@.category == 'fiction' && @.price < 20)]", d: 'Combine conditions with &&' },
  { q: '$..book[?(@.author =~ /tolkien/i)].title', d: 'Regex match (case-insensitive)' },
  { q: '$..book[?(!@.tags)].title', d: 'Books without tags' },
  { q: '$..book[?(@.tags.length > 1)]', d: 'Arrays longer than 1' },
  { q: '$..*', d: 'All members, recursively' },
]

const MAX_ROWS = 1000

type View = 'json' | 'paths'

export default function JsonQuery() {
  const [input, setInput] = useToolState('input', '')
  const [expr, setExpr] = useToolState('query', '$.store.book[*].title')
  const [view, setView] = useToolState<View>('view', 'json')
  useHandoff(setInput)

  const debInput = useDebounced(input, input.length > 200_000 ? 300 : 100)
  const debExpr = useDebounced(expr, 120)
  const parsed = useMemo(() => (debInput.trim() ? parseJson(debInput) : null), [debInput])

  const result = useMemo((): { matches: Match[] } | { error: string } | null => {
    if (!parsed?.ok) return null
    try {
      return { matches: query(parsed.value, debExpr) }
    } catch (e) {
      return { error: e instanceof JsonPathError || e instanceof Error ? e.message : String(e) }
    }
  }, [parsed, debExpr])

  const matches = result && 'matches' in result ? result.matches : null
  const output = useMemo(() => (matches ? stringify(matches.map((m) => m.value), 2) : ''), [matches])
  const pathsText = useMemo(() => (matches ? matches.map((m) => m.path).join('\n') : ''), [matches])

  const apply = (q: string) => {
    setExpr(q)
    if (!input.trim() || !parsed?.ok) setInput(SAMPLE)
  }

  return (
    <ToolLayout>
      <div className="flex flex-col gap-2">
        <div className="relative">
          <ScanSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Input
            aria-label="JSONPath expression"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            placeholder="$.store.book[?(@.price < 10)].title"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={result && 'error' in result ? true : undefined}
            className="h-10 pr-28 pl-9 font-mono text-[13px]"
          />
          {matches && (
            <span className="absolute top-1/2 right-2 -translate-y-1/2">
              <Badge tone={matches.length ? 'success' : 'neutral'}>
                {formatNumber(matches.length)} {matches.length === 1 ? 'match' : 'matches'}
              </Badge>
            </span>
          )}
        </div>
        {result && 'error' in result && (
          <Notice tone="danger" icon={<AlertCircle />} title="Invalid JSONPath">
            {result.error}
          </Notice>
        )}
        {parsed && !parsed.ok && (
          <Notice tone="danger" icon={<AlertCircle />} title={`Invalid JSON${parsed.error.line ? ` at line ${parsed.error.line}, column ${parsed.error.column}` : ''}`}>
            {parsed.error.message}
          </Notice>
        )}
      </div>

      <Panes cols={3} className="lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(260px,0.62fr)]">
        <Pane title="JSON" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".json,.txt,application/json" />}>
          <CodeEditor label="JSON input" language="json" value={input} onChange={setInput} placeholder="Paste or type JSON, or drop a file…" />
        </Pane>

        <Pane
          title="Result"
          meta={matches && <span>{formatNumber(matches.length)} found</span>}
          actions={
            <>
              <Segmented<View>
                label="Result view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'json', label: 'Values' },
                  { value: 'paths', label: 'Paths' },
                ]}
              />
              <OutputActions text={view === 'json' ? output : pathsText} fileName={view === 'json' ? 'query-result.json' : 'paths.txt'} sendTo={view === 'json' ? ['json-formatter', 'json-csv', 'json-to-types', 'json-yaml'] : undefined} />
            </>
          }
        >
          {!parsed ? (
            <EmptyState icon={<ScanSearch />} title="Query JSON with JSONPath">
              Paste JSON on the left, or click an example in the cheat sheet to try it on sample data.
            </EmptyState>
          ) : view === 'json' ? (
            <CodeEditor label="Query result" language="json" value={output} readOnly placeholder="Matching values appear here as a JSON array." />
          ) : (
            <PathList matches={matches ?? []} />
          )}
        </Pane>

        <Pane title="Cheat sheet" meta={<span>click to try</span>}>
          <ul className="divide-y divide-line">
            {EXAMPLES.map((ex) => (
              <li key={ex.q}>
                <button
                  type="button"
                  onClick={() => apply(ex.q)}
                  className={cn('block w-full px-3.5 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none', expr === ex.q && 'bg-accent-soft hover:bg-accent-soft')}
                >
                  <code className="block font-mono text-[12px] break-all text-fg">{ex.q}</code>
                  <span className="mt-0.5 block text-xs text-fg-muted">{ex.d}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-3.5 py-3 text-xs leading-relaxed text-fg-muted">
            <p className="mb-1 font-medium text-fg">Syntax</p>
            <p>
              <code className="font-mono">$</code> root · <code className="font-mono">@</code> current · <code className="font-mono">..</code> recursive · <code className="font-mono">*</code> wildcard · <code className="font-mono">[start:end:step]</code> slice ·{' '}
              <code className="font-mono">[?(…)]</code> filter with <code className="font-mono">== != &lt; &lt;= &gt; &gt;= =~ && || !</code>
            </p>
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function PathList({ matches }: { matches: Match[] }) {
  if (!matches.length) return <EmptyState title="No matches">Nothing in the document matches this expression.</EmptyState>
  return (
    <div className="font-mono text-[12px]">
      <ul className="divide-y divide-line">
        {matches.slice(0, MAX_ROWS).map((m, i) => (
          <li key={i}>
            <button type="button" onClick={() => copyText(m.path, `Copied ${m.path}`)} className="flex w-full items-baseline gap-3 px-3.5 py-1.5 text-left hover:bg-surface-2" title="Copy path">
              <span className="shrink-0 text-[var(--syn-property)]">{m.path}</span>
              <span className="min-w-0 truncate text-fg-muted">{preview(m.value, 160)}</span>
            </button>
          </li>
        ))}
      </ul>
      {matches.length > MAX_ROWS && <p className="px-3.5 py-2 font-sans text-xs text-fg-subtle">Showing the first {formatNumber(MAX_ROWS)} of {formatNumber(matches.length)} paths. Copy or download to get all of them.</p>}
    </div>
  )
}
