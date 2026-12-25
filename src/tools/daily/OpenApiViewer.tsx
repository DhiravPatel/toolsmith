import { useMemo, useState } from 'react'
import { AlertCircle, SearchX } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { useHandoff } from '@/hooks/useHandoff'
import { useToolState } from '@/hooks/useToolState'
import { cn } from '@/lib/cn'
import { errorMessage, pluralize } from '@/lib/format'
import { CodeBlock } from './CodeBlock'
import { OPENAPI_SAMPLE } from './dailySamples'
import { endpointCurl, readApi, type Api, type Endpoint, type SchemaField } from './openapi'

export default function OpenApiViewer() {
  const [input, setInput] = useToolState('input', '')
  const [editing, setEditing] = useState(!input)
  const [picked, setPicked] = useToolState('endpoint', '')
  const [query, setQuery] = useState('')
  const text = useDebounced(input, 250)
  const { api, error } = useMemo((): { api: Api | null; error: string | null } => {
    if (!text.trim()) return { api: null, error: null }
    try {
      return { api: readApi(text), error: null }
    } catch (e) {
      return { api: null, error: errorMessage(e) }
    }
  }, [text])
  const load = (t: string) => {
    setInput(t)
    setEditing(!t.trim())
  }
  useHandoff(load)

  // Stay on the editor while the file can't be read, so it can be fixed.
  if (editing || !api)
    return (
      <ToolLayout>
        {error && (
          <Notice tone="danger" icon={<AlertCircle />}>
            {error}
          </Notice>
        )}
        <Pane
          title="OpenAPI or Swagger file"
          className="min-h-[460px] flex-1"
          actions={
            <>
              <InputActions value={input} onChange={load} sample={OPENAPI_SAMPLE} accept=".yaml,.yml,.json" />
              {api && (
                <Button size="xs" variant="primary" onClick={() => setEditing(false)}>
                  View {pluralize(api.endpoints.length, 'endpoint')}
                </Button>
              )}
            </>
          }
        >
          {/* A paste into the empty editor goes straight to the result. */}
          <CodeEditor label="OpenAPI file" language={/^\s*\{/.test(input) ? 'json' : 'yaml'} value={input} onChange={(v) => (!input && v.length > 40 ? load(v) : setInput(v))} placeholder="Paste or open an OpenAPI 3 or Swagger 2 file, in YAML or JSON" />
        </Pane>
      </ToolLayout>
    )

  const q = query.trim().toLowerCase()
  const list = api.endpoints.filter((e) => !q || `${e.method} ${e.path} ${e.summary} ${e.group}`.toLowerCase().includes(q))
  const current = api.endpoints.find((e) => e.id === picked) ?? api.endpoints[0]
  return (
    <ToolLayout>
      <Toolbar className="justify-between">
        <p className="min-w-0 text-[13px] text-fg-muted">
          <span className="font-semibold text-fg">{api.title}</span> {api.version && `version ${api.version}`}
          {api.server && <span className="font-mono text-xs break-all"> · {api.server}</span>}
        </p>
        <Button size="sm" onClick={() => setEditing(true)}>
          Edit or replace file
        </Button>
      </Toolbar>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Pane title="Endpoints" meta={<span>{api.endpoints.length}</span>} className="min-h-80">
          <div className="sticky top-0 z-10 border-b border-line bg-surface p-2">
            <Input type="search" aria-label="Find an endpoint" placeholder="Find an endpoint" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 text-[13px]" />
          </div>
          {!list.length && <EmptyState icon={<SearchX />} title="No endpoints match" />}
          {[...new Set(list.map((e) => e.group))].map((g) => (
            <section key={g}>
              <h3 className="px-3.5 pt-3 pb-1 text-xs font-medium text-fg-subtle">{g}</h3>
              <ul>
                {list.filter((e) => e.group === g).map((e) => (
                  <li key={e.id}>
                    <button type="button" aria-pressed={e === current} onClick={() => setPicked(e.id)} className={cn('grid w-full grid-cols-[3.5rem_minmax(0,1fr)] gap-x-1 px-3.5 py-1.5 text-left hover:bg-surface-2', e === current && 'bg-accent-soft hover:bg-accent-soft')}>
                      <Method m={e.method} />
                      <span className={cn('font-mono text-xs break-all', e.deprecated && 'line-through')}>{e.path}</span>
                      {e.summary && <span className="col-start-2 text-xs text-fg-muted">{e.summary}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Pane>
        <Pane title={current.summary || current.path} className="min-h-[520px]" meta={current.deprecated && <Badge tone="warning">Don’t use: deprecated</Badge>}>
          <Details key={current.id} e={current} server={api.server} />
        </Pane>
      </div>
    </ToolLayout>
  )
}

const Method = ({ m }: { m: string }) => <span className={cn('font-mono text-xs font-semibold', m === 'DELETE' ? 'text-danger' : m === 'GET' ? 'text-success' : 'text-accent')}>{m}</span>

function Details({ e, server }: { e: Endpoint; server: string }) {
  return (
    <div className="space-y-6 p-4 text-[13px]">
      <div>
        <p className="font-mono break-all">
          <Method m={e.method} /> {e.path}
        </p>
        {e.about && <p className="mt-1 whitespace-pre-wrap text-fg-muted">{e.about}</p>}
      </div>
      <section>
        <h3 className="mb-1.5 font-semibold">Try it</h3>
        <CodeBlock code={endpointCurl(e, server)} label="Copy cURL" />
      </section>
      {e.params.length > 0 && (
        <section>
          <h3 className="mb-1.5 font-semibold">Parameters</h3>
          <Fields list={e.params.map((p) => ({ name: p.name, type: `${p.type}, in ${p.where}`, required: p.required, about: p.about, depth: 0 }))} />
        </section>
      )}
      {e.body && (
        <section>
          <h3 className="font-semibold">Body to send</h3>
          <p className="mb-1.5 text-xs text-fg-muted">
            {e.body.type}
            {!e.body.required && ', optional'}
          </p>
          {e.body.fields.length ? <Fields list={e.body.fields} /> : <CodeBlock code={show(e.body.example)} label="Copy example body" />}
        </section>
      )}
      <section>
        <h3 className="mb-1.5 font-semibold">Answers</h3>
        <ul className="divide-y divide-line border-y border-line">
          {e.responses.map((r) => (
            <li key={r.status} className="py-2.5">
              <p>
                <span className={cn('font-mono font-semibold', /^[45]/.test(r.status) ? 'text-danger' : 'text-success')}>{r.status}</span> <span className="text-fg-muted">{r.about}</span>
              </p>
              {r.example !== undefined && <CodeBlock code={show(r.example)} label={`Copy ${r.status} example`} className="mt-2" />}
              {r.fields.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-fg-muted">Fields</summary>
                  <div className="mt-1.5">
                    <Fields list={r.fields} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))

function Fields({ list }: { list: SchemaField[] }) {
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {list.map((f, i) => (
        <li key={i} className="py-1.5 pr-3" style={{ paddingLeft: 12 + f.depth * 18 }}>
          <span className="font-mono font-medium break-all">{f.name}</span> <span className="font-mono text-xs break-words text-fg-muted">{f.type}</span>
          {f.required && <span className="text-xs text-warning"> required</span>}
          {f.about && <p className="text-xs text-fg-muted">{f.about}</p>}
        </li>
      ))}
    </ul>
  )
}
