import { useMemo, useState } from 'react'
import { AlertCircle, FlaskConical, MousePointerClick, SearchX } from 'lucide-react'
import { toast } from 'sonner'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Button } from '@/components/ui/Button'
import { Dropzone } from '@/components/ui/Dropzone'
import { Input, Segmented } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useHandoff } from '@/hooks/useHandoff'
import { cn } from '@/lib/cn'
import { downloadText, readText } from '@/lib/download'
import { errorMessage, formatBytes, formatNumber, pluralize } from '@/lib/format'
import { CodeBlock } from './CodeBlock'
import { harSample } from './dailySamples'
import { cleanHar, parseHar, toCurl, type HarRequest, type HarSummary, type NameValue } from './har'

type Show = 'all' | 'Data' | 'failed' | 'slow'
type Sort = 'start' | 'time' | 'size'
const PAGE = 300
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`)
const pretty = (s: string) => {
  try {
    return JSON.stringify(JSON.parse(s), null, 2)
  } catch {
    return s
  }
}

export default function HarViewer() {
  // Captures hold cookies and logins, so nothing here is saved.
  const [file, setFile] = useState<{ name: string; text: string; har: HarSummary } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = (name: string, text: string) => {
    try {
      setFile({ name, text, har: parseHar(text) })
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  useHandoff((t) => open('capture.har', t))
  if (!file)
    return (
      <ToolLayout>
        {error && (
          <Notice tone="danger" icon={<AlertCircle />}>
            {error}
          </Notice>
        )}
        <Dropzone accept=".har,.json" onFiles={async ([f]) => open(f.name, await readText(f))} title="Drop a HAR file here" hint="In your browser’s dev tools, open Network, reload the page, then choose “Save all as HAR”. The file never leaves your browser." className="min-h-[420px] flex-1">
          <Button variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => open('sample.har', harSample())}>
            Try an example
          </Button>
        </Dropzone>
      </ToolLayout>
    )
  return <Viewer key={file.name + file.text.length} file={file} close={() => setFile(null)} />
}

function Viewer({ file, close }: { file: { name: string; text: string; har: HarSummary }; close: () => void }) {
  const { requests, span, findings } = file.har
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [sort, setSort] = useState<Sort>('start')
  const [picked, setPicked] = useState<number | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = requests.filter((r) => (!q || r.url.toLowerCase().includes(q) || String(r.status) === q || r.method.toLowerCase() === q) && (show === 'all' || (show === 'failed' ? r.status >= 400 || r.status === 0 : show === 'slow' ? r.time > 1000 : r.type === show)))
    return sort === 'start' ? out.sort((a, b) => a.start - b.start) : out.sort((a, b) => b[sort] - a[sort])
  }, [requests, query, show, sort])
  const current = picked === null ? null : requests[picked]
  const clean = () => {
    if (downloadText(cleanHar(file.text), file.name.replace(/\.\w+$/, '') + '-clean.har')) toast.success('Saved without logins, cookies or bodies')
  }
  return (
    <ToolLayout>
      <Toolbar className="justify-between">
        <p className="min-w-0 text-[13px] break-words text-fg-muted">
          <span className="font-medium text-fg">{file.name}</span>: {pluralize(requests.length, 'request')}, {formatBytes(requests.reduce((a, r) => a + r.size, 0))} in {ms(span)}
        </p>
        <div className="flex gap-2">
          <Button size="sm" onClick={clean}>
            Save a copy that is safe to share
          </Button>
          <Button size="sm" variant="ghost" onClick={close}>
            Close
          </Button>
        </div>
      </Toolbar>
      {findings.length > 0 && (
        <Notice tone="warning" title="Worth a look">
          <ul>
            {findings.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Toolbar>
        <Input type="search" aria-label="Filter requests" placeholder="Filter by address, method or status" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 w-72 max-w-full text-[13px]" />
        <Segmented<Show> label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, { value: 'Data', label: 'Data' }, { value: 'failed', label: 'Failed' }, { value: 'slow', label: 'Over 1 s' }]} />
        <Segmented<Sort> label="Order" value={sort} onChange={setSort} options={[{ value: 'start', label: 'In order' }, { value: 'time', label: 'Slowest' }, { value: 'size', label: 'Largest' }]} />
      </Toolbar>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Pane title="Requests" meta={<span>{formatNumber(list.length)} shown</span>} className="min-h-[460px]">
          {!list.length ? (
            <EmptyState icon={<SearchX />} title="No requests match" />
          ) : (
            <table className="w-full min-w-[600px] table-fixed text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-line bg-surface-2 text-xs text-fg-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Request</th>
                  <th className="w-16 px-2 py-2 font-medium">Status</th>
                  <th className="w-20 px-2 py-2 text-right font-medium">Size</th>
                  <th className="w-20 px-2 py-2 text-right font-medium">Time</th>
                  <th className="w-36 px-3 py-2 font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.slice(0, limit).map((r) => (
                  <tr key={r.index} className={cn('hover:bg-surface-2', picked === r.index && 'bg-accent-soft hover:bg-accent-soft')}>
                    <td className="px-3 py-1.5">
                      <button type="button" aria-pressed={picked === r.index} onClick={() => setPicked(r.index)} className="block w-full min-w-0 text-left" title={r.url}>
                        <span className="block truncate font-mono text-xs text-fg">
                          {r.method} {r.path}
                        </span>
                        <span className="block truncate text-xs text-fg-subtle">{r.host}</span>
                      </button>
                    </td>
                    <td className={cn('px-2 py-1.5 tabular-nums', r.status >= 400 || !r.status ? 'font-medium text-danger' : 'text-fg-muted')}>{r.status || 'None'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-fg-muted">{r.cached ? 'Cached' : formatBytes(r.size)}</td>
                    <td className={cn('px-2 py-1.5 text-right tabular-nums', r.time > 1000 ? 'font-medium text-warning' : 'text-fg-muted')}>{ms(r.time)}</td>
                    <td className="px-3 py-1.5">
                      <div className="relative h-2" aria-hidden>
                        <div className="absolute h-2 min-w-0.5 rounded-sm bg-accent" style={{ left: `${(r.start / (span || 1)) * 100}%`, width: `${(r.time / (span || 1)) * 100}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list.length > limit && (
            <div className="p-3 text-center">
              <Button size="sm" onClick={() => setLimit(limit + PAGE)}>
                Show more
              </Button>
            </div>
          )}
        </Pane>
        <Pane title="Details" className="min-h-[460px]">
          {current ? (
            <Details r={current} />
          ) : (
            <EmptyState icon={<MousePointerClick />} title="Choose a request">
              You will see its timing, headers and body, and can copy it as cURL.
            </EmptyState>
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}

function Details({ r }: { r: HarRequest }) {
  const longest = Math.max(...r.parts.map((p) => p.ms), 1)
  const curl = toCurl(r)
  return (
    <div className="space-y-5 p-4 text-[13px]">
      <p className="font-mono text-xs break-all text-fg">
        {r.method} {r.url}
      </p>
      {r.parts.length > 0 && (
        <section>
          <h3 className="font-semibold">Where the time went</h3>
          <ul className="mt-1.5 space-y-1">
            {r.parts.map((p) => (
              <li key={p.label} className="grid grid-cols-[10.5rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-fg-muted">
                <span>{p.label}</span>
                <span className="h-2 rounded-sm bg-accent" style={{ width: `${Math.max(1, (p.ms / longest) * 100)}%` }} aria-hidden />
                <span className="text-right tabular-nums">{ms(p.ms)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-1.5 font-semibold">As cURL</h3>
        <CodeBlock code={curl} label="Copy as cURL" />
        {/authorization|cookie/i.test(curl) && <p className="mt-1 text-xs text-warning">This includes your login, so don’t share it.</p>}
      </section>
      {r.requestBody && <Body title="Sent" text={r.requestBody} />}
      {r.responseBody && <Body title="Received" text={r.responseBody} />}
      <Headers title="Response headers" list={r.responseHeaders} />
      <Headers title="Request headers" list={r.requestHeaders} />
    </div>
  )
}

const BODY_LIMIT = 20_000
function Body({ title, text }: { title: string; text: string }) {
  const shown = text.length > 500_000 ? text : pretty(text)
  return (
    <section>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      <CodeBlock code={shown.slice(0, BODY_LIMIT)} label={`Copy ${title.toLowerCase()} body`} className="max-h-80 overflow-y-auto" />
      {shown.length > BODY_LIMIT && <p className="mt-1 text-xs text-fg-muted">Only the first {formatNumber(BODY_LIMIT)} characters are shown.</p>}
    </section>
  )
}

function Headers({ title, list }: { title: string; list: NameValue[] }) {
  if (!list.length) return null
  return (
    <details>
      <summary className="cursor-pointer font-semibold">
        {title} <span className="font-normal text-fg-subtle">{list.length}</span>
      </summary>
      <dl className="mt-1.5 divide-y divide-line border-y border-line">
        {list.map((h, i) => (
          <div key={i} className="py-1 font-mono text-xs break-all">
            <dt className="inline text-fg">{h.name}: </dt>
            <dd className="inline text-fg-muted">{h.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
