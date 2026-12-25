import { useMemo } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage, pluralize } from '@/lib/format'
import { parseJson } from './lib'
import { validateSchema, type SchemaIssue } from './schema'
import { DEFAULT_TYPEGEN, generateTypes } from './typegen'

const DATA = `{
  "id": "ord_8f2k1",
  "email": "ada@example",
  "items": [
    { "sku": "KB-01", "qty": 1 },
    { "sku": "MS-02", "qty": "2" }
  ]
}`
const SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["id", "email", "items", "total"],
  "properties": {
    "id": { "type": "string", "pattern": "^ord_" },
    "email": { "type": "string", "format": "email" },
    "total": { "type": "number", "minimum": 0 },
    "items": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["sku", "qty"],
        "properties": {
          "sku": { "type": "string" },
          "qty": { "type": "integer", "minimum": 1 }
        }
      }
    }
  }
}`

export default function JsonSchema() {
  const [data, setData] = useToolState('data', '')
  const [schema, setSchema] = useToolState('schema', '')
  useHandoff((t) => (/"\$schema"/.test(t) ? setSchema(t) : setData(t)))
  const d = useDebounced(data, 150)
  const s = useDebounced(schema, 150)
  const parsedData = useMemo(() => (d.trim() ? parseJson(d) : null), [d])
  const result = useMemo<{ issues: SchemaIssue[] } | { error: string } | null>(() => {
    if (!d.trim() || !s.trim() || !parsedData) return null
    if (!parsedData.ok) return { error: `The data is not valid JSON: ${parsedData.error.message}` }
    const sc = parseJson(s)
    if (!sc.ok) return { error: `The schema is not valid JSON: ${sc.error.message}` }
    try {
      return { issues: validateSchema(sc.value, parsedData.value) }
    } catch (e) {
      return { error: `The schema has a mistake: ${errorMessage(e)}` }
    }
  }, [d, s, parsedData])
  return (
    <ToolLayout>
      <Toolbar>
        <Button
          size="sm"
          onClick={() => {
            setData(DATA)
            setSchema(SCHEMA)
          }}
        >
          Try an example
        </Button>
        <Button size="sm" disabled={!parsedData?.ok} onClick={() => parsedData?.ok && setSchema(generateTypes(parsedData.value, { ...DEFAULT_TYPEGEN, lang: 'jsonschema' }))}>
          Write a schema from my data
        </Button>
      </Toolbar>
      <Panes minHeight="min-h-[360px]">
        <Pane title="JSON data" actions={<InputActions value={data} onChange={setData} accept=".json" />}>
          <CodeEditor label="JSON data" value={data} onChange={setData} language="json" placeholder="Paste the JSON to check…" />
        </Pane>
        <Pane title="JSON Schema" actions={<InputActions value={schema} onChange={setSchema} accept=".json" />}>
          <CodeEditor label="JSON Schema" value={schema} onChange={setSchema} language="json" placeholder="Paste the schema that describes it…" />
        </Pane>
      </Panes>
      {result && 'error' in result ? (
        <Notice tone="danger" icon={<AlertCircle />}>
          {result.error}
        </Notice>
      ) : (
        <Pane title="Result" meta={result && result.issues.length > 0 && pluralize(result.issues.length, 'problem')} fill={false} className="max-h-80 shrink-0">
          {!result ? (
            <EmptyState className="py-8" title="Add data and a schema to check them" />
          ) : !result.issues.length ? (
            <EmptyState className="py-8" icon={<CheckCircle2 className="text-success" />} title="The data matches the schema" />
          ) : (
            <ul>
              {result.issues.map((x) => (
                <li key={x.path + x.message} className="grid gap-x-4 border-b border-line px-3.5 py-2 text-[13px] last:border-b-0 sm:grid-cols-[14rem_1fr]">
                  <code className="font-mono font-medium break-all text-fg">{x.path}</code>
                  <span className="text-fg-muted">{x.message}</span>
                </li>
              ))}
            </ul>
          )}
        </Pane>
      )}
    </ToolLayout>
  )
}
