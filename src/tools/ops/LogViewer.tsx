import { useMemo, useState } from 'react'
import { ChevronRight, ScrollText } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Input } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { useHandoff } from '@/hooks/useHandoff'
import { useToolState } from '@/hooks/useToolState'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { filterLogs, LEVELS, parseLogs, type Level, type LogEntry } from './logs'

const SAMPLE = [
  '{"level":"info","time":"2026-03-14T09:26:50.112Z","msg":"server started","port":8080}',
  '{"level":"info","time":"2026-03-14T09:26:51.804Z","msg":"request completed","method":"GET","url":"/v1/orders","status":200,"ms":18}',
  '{"level":"warn","time":"2026-03-14T09:26:52.330Z","msg":"slow query","ms":812,"sql":"SELECT * FROM orders"}',
  '{"level":"error","time":"2026-03-14T09:26:53.001Z","msg":"payment failed","order":"ord_8f2k1","err":{"code":"card_declined"}}',
  '2026-03-14 09:26:54 ERROR Unhandled exception: connection reset',
  '    at Socket.onclose (net.js:301:12)',
  '    at main (app.js:42:7)',
  'ts=2026-03-14T09:26:55Z level=debug msg="cache refreshed" keys=1204',
].join('\n')
const NAMES: Record<Level, string> = { error: 'Errors', warn: 'Warnings', info: 'Info', debug: 'Debug', other: 'Other' }
const TEXT: Record<Level, string> = { error: 'text-danger', warn: 'text-warning', info: 'text-info', debug: 'text-fg-subtle', other: 'text-fg-subtle' }
const PAGE = 300

export default function LogViewer() {
  // Logs can hold personal data and be large, so they are kept in memory only.
  const [input, setInput] = useState('')
  const [editing, setEditing] = useState(true)
  const [hidden, setHidden] = useToolState<Level[]>('hidden', [])
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const load = (t: string) => {
    setInput(t)
    setEditing(!t.trim())
    setLimit(PAGE)
  }
  useHandoff(load)
  const text = useDebounced(input, 150)
  const entries = useMemo(() => parseLogs(text), [text])
  const counts = useMemo(() => {
    const c: Record<Level, number> = { error: 0, warn: 0, info: 0, debug: 0, other: 0 }
    for (const e of entries) c[e.level]++
    return c
  }, [entries])
  const q = useDebounced(query, 150)
  const shown = useMemo(() => filterLogs(entries, LEVELS.filter((l) => !hidden.includes(l)), q), [entries, hidden, q])
  const output = useMemo(() => shown.map((e) => e.raw).join('\n'), [shown])

  if (editing)
    return (
      <ToolLayout>
        <Pane title="Logs" className="min-h-[420px] flex-1" actions={<InputActions value={input} onChange={load} sample={SAMPLE} accept=".log,.txt,.json,.jsonl,.ndjson" />} footer="Reads JSON lines, key=value logs and plain text. Mixed files are fine.">
          <CodeEditor label="Logs" value={input} onChange={(v) => (input === '' && v.includes('\n') ? load(v) : setInput(v))} placeholder="Paste logs here, or open a file…" wrap={false} />
        </Pane>
        {input.trim() && (
          <div>
            <Button variant="primary" onClick={() => setEditing(false)}>
              View logs
            </Button>
          </div>
        )}
      </ToolLayout>
    )

  return (
    <ToolLayout>
      <Toolbar>
        <Input type="search" aria-label="Search logs" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search. Use -word to leave lines out" className="h-8 w-full text-[13px] sm:w-80" />
        {LEVELS.filter((l) => counts[l] > 0).map((l) => {
          const on = !hidden.includes(l)
          return (
            <button
              key={l}
              type="button"
              aria-pressed={on}
              onClick={() => setHidden(on ? [...hidden, l] : hidden.filter((x) => x !== l))}
              className={cn('h-8 rounded-lg border px-2.5 text-[13px] font-medium', on ? 'border-line-strong bg-surface text-fg' : 'border-line bg-surface-2 text-fg-subtle line-through')}
            >
              <span className={cn(on && TEXT[l])}>{NAMES[l]}</span> <span className="text-fg-subtle tabular-nums">{formatNumber(counts[l])}</span>
            </button>
          )
        })}
        <Button size="sm" className="ml-auto" onClick={() => setEditing(true)}>
          Edit or replace logs
        </Button>
      </Toolbar>
      <Pane title="Entries" meta={`${formatNumber(shown.length)} of ${formatNumber(entries.length)}`} className="min-h-[420px] flex-1" fill={false} actions={<OutputActions text={output} fileName="filtered.log" sendTo={['line-tools', 'text-diff']} />}>
        {!shown.length ? (
          <EmptyState
            icon={<ScrollText />}
            title="No lines match"
            actions={
              <Button
                onClick={() => {
                  setQuery('')
                  setHidden([])
                }}
              >
                Clear filters
              </Button>
            }
          >
            Nothing fits this search with the levels you have switched on.
          </EmptyState>
        ) : (
          <>
            {shown.slice(0, limit).map((e) => (
              <Row key={e.line} e={e} />
            ))}
            {shown.length > limit && (
              <div className="p-3 text-center">
                <Button size="sm" onClick={() => setLimit(limit + PAGE)}>
                  Show {Math.min(PAGE, shown.length - limit)} more
                </Button>
              </div>
            )}
          </>
        )}
      </Pane>
    </ToolLayout>
  )
}

function Row({ e }: { e: LogEntry }) {
  const line = (
    <>
      <span className={cn('w-11 shrink-0 font-semibold', TEXT[e.level])}>{e.level === 'other' ? '' : e.level}</span>
      {e.time && <time className="shrink-0 text-fg-subtle">{e.time.replace('T', ' ').replace(/Z$/, '')}</time>}
      <span className="min-w-0 basis-full break-words whitespace-pre-wrap text-fg sm:flex-1 sm:basis-0">{e.message}</span>
    </>
  )
  const cls = 'flex flex-wrap items-baseline gap-x-3 px-3.5 py-1.5 font-mono text-xs leading-relaxed'
  if (!e.fields) return <div className={cn(cls, 'border-b border-line pl-9')}>{line}</div>
  return (
    <details className="group border-b border-line">
      <summary className={cn(cls, 'cursor-pointer list-none hover:bg-surface-2')}>
        <ChevronRight className="-mr-1 size-3 shrink-0 self-center text-fg-subtle group-open:rotate-90" aria-hidden />
        {line}
      </summary>
      <pre className="overflow-x-auto bg-surface-2 py-2 pr-3.5 pl-9 font-mono text-xs leading-relaxed text-fg-muted">{JSON.stringify(e.fields, null, 2)}</pre>
    </details>
  )
}
