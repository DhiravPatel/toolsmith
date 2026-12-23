import { useMemo } from 'react'
import { AlertCircle, Eraser, FlaskConical, Link2, Plus, ShieldOff, Trash2 } from 'lucide-react'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton, SendToMenu } from '@/components/tool/actions'
import { Textarea } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { isTrackingParam, parseUrl, withParams, type ParsedUrl, type QueryParam } from './url'
import { KeyValue } from './shared'

const SAMPLE =
  'https://ada:s3cret@shop.example.com:8443/products/keyboards/mechanical%20kb?color=space%20gray&size=tkl&size=full&utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale&gclid=Cj0KCQiA&q=caf%C3%A9#reviews'

export default function UrlParser() {
  const [input, setInput] = useToolState('input', '')
  useHandoff((t) => setInput(t.trim()))

  const result = useMemo(() => (input.trim() ? parseUrl(input) : null), [input])
  const url = result?.ok ? result.url : null

  const updateParams = (params: QueryParam[]) => {
    if (url) setInput(withParams(url.href, params))
  }

  return (
    <ToolLayout>
      <section className="rounded-[var(--radius-card)] border border-line bg-surface p-3 shadow-card">
        <div className="mb-1.5 flex items-center gap-1">
          <label htmlFor="url-parser-input" className="text-[13px] font-medium text-fg">
            URL
          </label>
          <div className="ml-auto flex items-center gap-0.5">
            <IconButton size="sm" label="Load sample" onClick={() => setInput(SAMPLE)}>
              <FlaskConical aria-hidden />
            </IconButton>
            <IconButton size="sm" label="Clear" onClick={() => setInput('')} disabled={!input}>
              <Eraser aria-hidden />
            </IconButton>
            <SendToMenu text={input} targets={['url-encode', 'qr-code']} disabled={!url} />
            <CopyButton text={url?.href ?? input} disabled={!input} label="Copy URL" />
          </div>
        </div>
        <Textarea
          id="url-parser-input"
          value={input}
          onChange={(e) => setInput(e.target.value.replace(/\n/g, ''))}
          rows={2}
          placeholder="Paste a URL, e.g. https://example.com/path?query=value#section"
          className="max-h-40 min-h-0 break-all [field-sizing:content]"
          aria-invalid={result && !result.ok ? true : undefined}
        />
      </section>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title="Can't parse this URL">
          <div className="flex flex-wrap items-center gap-3">
            <span>{result.error}</span>
            {result.suggestion && (
              <Button size="xs" variant="secondary" onClick={() => setInput(result.suggestion!)}>
                Use {result.suggestion.length > 48 ? result.suggestion.slice(0, 48) + '…' : result.suggestion}
              </Button>
            )}
          </div>
        </Notice>
      )}

      <Panes>
        <Pane title="Parts" fill={false}>
          {url ? (
            <Parts url={url} />
          ) : (
            <EmptyState icon={<Link2 />} title="Paste a URL above">
              It's split into protocol, credentials, host, port, path, query and fragment — all in your browser.
            </EmptyState>
          )}
        </Pane>
        <Pane title="Query parameters" fill={false} meta={url && url.params.length > 0 && <span>{pluralize(url.params.length, 'parameter')}</span>}>
          {url ? <ParamsTable params={url.params} onChange={updateParams} /> : <EmptyState title="No URL yet">Query parameters appear here as an editable table.</EmptyState>}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function Copyable({ value }: { value: string }) {
  return (
    <span className="group flex items-start gap-1">
      <span className="min-w-0 flex-1">{value || <span className="font-sans text-fg-subtle">—</span>}</span>
      {value && (
        <span className="-my-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <CopyButton text={value} size="xs" />
        </span>
      )}
    </span>
  )
}

function Parts({ url }: { url: ParsedUrl }) {
  return (
    <dl>
      <KeyValue label="Protocol">
        <Copyable value={url.protocol} />
      </KeyValue>
      {(url.username || url.password) && (
        <>
          <KeyValue label="Username">
            <Copyable value={url.username} />
          </KeyValue>
          <KeyValue label="Password" hint={url.password ? 'Credentials in URLs are visible in logs and history.' : undefined}>
            <Copyable value={url.password} />
          </KeyValue>
        </>
      )}
      <KeyValue label="Host">
        <Copyable value={url.host} />
      </KeyValue>
      <KeyValue label="Hostname">
        <Copyable value={url.hostname} />
      </KeyValue>
      <KeyValue
        label="Port"
        hint={url.port ? (url.defaultPort && url.port !== url.defaultPort ? `Non-default (default for ${url.protocol} is ${url.defaultPort})` : undefined) : url.defaultPort ? `Not set — ${url.protocol} defaults to ${url.defaultPort}` : undefined}
      >
        {url.port || (url.defaultPort ? <span className="text-fg-muted">{url.defaultPort} (default)</span> : <span className="font-sans text-fg-subtle">—</span>)}
      </KeyValue>
      <KeyValue
        label="Path"
        hint={
          url.segments.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {url.segments.map((s, i) => (
                <Badge key={i} tone="neutral" className="font-mono">
                  <span className="text-fg-subtle">{i + 1}</span> {s}
                </Badge>
              ))}
            </span>
          )
        }
      >
        <Copyable value={url.pathname} />
      </KeyValue>
      <KeyValue label="Search">
        <Copyable value={url.search} />
      </KeyValue>
      <KeyValue label="Hash">
        <Copyable value={url.hash} />
      </KeyValue>
      <KeyValue label="Origin">
        <Copyable value={url.origin} />
      </KeyValue>
    </dl>
  )
}

const cellInput = 'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-[13px] text-fg hover:border-line focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/25'

function ParamsTable({ params, onChange }: { params: QueryParam[]; onChange: (p: QueryParam[]) => void }) {
  const tracking = params.filter((p) => isTrackingParam(p.key)).length
  const keyCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of params) m.set(p.key, (m.get(p.key) ?? 0) + 1)
    return m
  }, [params])

  const edit = (i: number, patch: Partial<QueryParam>) => onChange(params.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  return (
    <div>
      {tracking > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-warning-soft px-3.5 py-2 text-[13px] text-warning">
          <ShieldOff className="size-4" aria-hidden />
          <span className="flex-1">{pluralize(tracking, 'tracking parameter')} found (UTM, click IDs…).</span>
          <Button size="xs" variant="secondary" onClick={() => onChange(params.filter((p) => !isTrackingParam(p.key)))}>
            Strip tracking params
          </Button>
        </div>
      )}
      {params.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-sm text-fg-muted">This URL has no query string.</p>
      ) : (
        <table className="w-full table-fixed text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[11px] tracking-wide text-fg-subtle uppercase">
              <th className="w-[38%] px-3.5 py-1.5 font-medium">Key</th>
              <th className="px-2 py-1.5 font-medium">Value (decoded)</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {params.map((p, i) => {
              const isTracking = isTrackingParam(p.key)
              return (
                <tr key={i} className={cn('border-b border-line last:border-b-0', isTracking && 'bg-warning-soft/60')}>
                  <td className="py-1 pr-1 pl-2">
                    <div className="flex items-center gap-1">
                      <input aria-label={`Key of parameter ${i + 1}`} value={p.key} onChange={(e) => edit(i, { key: e.target.value })} className={cn(cellInput, 'text-[var(--syn-property)]')} />
                      {isTracking && <Badge tone="warning">tracking</Badge>}
                      {!isTracking && (keyCounts.get(p.key) ?? 0) > 1 && (
                        <Badge tone="info" className="hidden sm:inline-flex">
                          dup
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-1 py-1">
                    <input aria-label={`Value of parameter ${i + 1}`} value={p.value} onChange={(e) => edit(i, { value: e.target.value })} className={cellInput} />
                  </td>
                  <td className="py-1 pr-1">
                    <IconButton size="xs" label={`Remove parameter ${p.key || i + 1}`} onClick={() => onChange(params.filter((_, j) => j !== i))}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <div className="border-t border-line p-2">
        <Button size="xs" variant="ghost" icon={<Plus aria-hidden />} onClick={() => onChange([...params, { key: '', value: '' }])}>
          Add parameter
        </Button>
      </div>
    </div>
  )
}
