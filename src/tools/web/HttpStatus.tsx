import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Input, Segmented } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { MIME_TYPES, searchStatus } from './http'

const GROUPS: [number, string][] = [
  [1, 'Information'],
  [2, 'Success'],
  [3, 'Redirects'],
  [4, 'Client errors'],
  [5, 'Server errors'],
]

export default function HttpStatus() {
  const [view, setView] = useToolState<'codes' | 'mime'>('view', 'codes')
  const [query, setQuery] = useToolState('query', '')
  const codes = searchStatus(query)
  const q = query.toLowerCase().trim().replace(/^\./, '')
  const types = MIME_TYPES.filter((m) => m.join(' ').toLowerCase().includes(q))
  const empty = view === 'codes' ? !codes.length : !types.length
  return (
    <ToolLayout>
      <Toolbar>
        <Segmented
          label="Reference"
          value={view}
          onChange={setView}
          options={[
            { value: 'codes', label: 'Status codes' },
            { value: 'mime', label: 'MIME types' },
          ]}
        />
        <Input type="search" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={view === 'codes' ? 'Search 404, 5xx or “too many”' : 'Search webp or application'} className="h-8 max-w-80 text-[13px]" />
      </Toolbar>
      <Pane title={view === 'codes' ? 'HTTP status codes' : 'MIME types by file extension'} fill={false}>
        {empty && (
          <EmptyState title={`Nothing matches “${query}”`} actions={<Button onClick={() => setQuery('')}>Clear search</Button>}>
            Try a number or a word from the description.
          </EmptyState>
        )}
        {view === 'codes' &&
          GROUPS.map(([n, label]) => {
            const rows = codes.filter((c) => Math.floor(c.code / 100) === n)
            return (
              rows.length > 0 && (
                <section key={n} aria-label={label} className="border-b border-line last:border-b-0">
                  <h3 className="px-4 pt-4 pb-1 text-[13px] font-semibold text-fg-muted">{label}</h3>
                  <dl>
                    {rows.map((c) => (
                      <div key={c.code} className="grid gap-x-4 px-4 py-2 sm:grid-cols-[3rem_15rem_1fr]">
                        <dt className="font-mono text-sm font-semibold text-fg">{c.code}</dt>
                        <dd className="text-sm font-medium text-fg">{c.name}</dd>
                        <dd className="text-sm text-fg-muted">
                          {c.meaning}
                          {c.tip && <span className="block text-[13px] text-fg-subtle">{c.tip}</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )
            )
          })}
        {view === 'mime' && (
          <ul>
            {types.map(([ext, type, what]) => (
              <li key={type} className="grid grid-cols-[4rem_1fr_auto] items-center gap-x-4 border-b border-line px-4 py-1 last:border-b-0 sm:grid-cols-[5rem_1fr_16rem_auto]">
                <span className="font-mono text-[13px] font-semibold text-fg">{ext.startsWith('(') ? ext.slice(1, -1) : ext.split(', ').map((x) => `.${x}`).join(' ')}</span>
                <span className="font-mono text-[13px] break-all text-fg">{type}</span>
                <span className="hidden text-[13px] text-fg-muted sm:block">{what}</span>
                <CopyButton text={type} label={`Copy ${type}`} />
              </li>
            ))}
          </ul>
        )}
      </Pane>
    </ToolLayout>
  )
}
