import { useMemo } from 'react'
import { Info, Waypoints } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import { parseSchema } from './ddl'
import { SCHEMA_OUTPUTS, schemaCode, type SchemaOutput } from './schemaCode'
import { Diagram } from './Diagram'
import { SCHEMA_SAMPLE } from './samples'

type View = 'diagram' | SchemaOutput

export default function SchemaViewer() {
  const [input, setInput] = useToolState('input', '')
  const [view, setView] = useToolState<View>('view', 'diagram')
  useHandoff(setInput)
  const debounced = useDebounced(input, 200)
  const schema = useMemo(() => parseSchema(debounced), [debounced])
  const out = SCHEMA_OUTPUTS.find((o) => o.value === view)
  const text = useMemo(() => (view === 'diagram' ? '' : schemaCode(schema, view)), [schema, view])
  const n = schema.tables.length
  const missing = [...new Set(schema.tables.flatMap((t) => t.foreignKeys.map((f) => f.refTable)))].filter((r) => !schema.tables.some((t) => t.name === r))
  const notes = [...schema.notes, ...(missing.length ? [`Some links point to tables that are not in this script: ${missing.join(', ')}.`] : [])]
  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<View> label="Show" value={view} onChange={setView} options={[{ value: 'diagram', label: 'Diagram' }, ...SCHEMA_OUTPUTS.map(({ value, label }) => ({ value, label }))]} />
      </Toolbar>
      {debounced.trim() && !n && (
        <Notice tone="danger" title="No tables found">
          Paste a script that has CREATE TABLE in it. For an existing database, run pg_dump --schema-only or SHOW CREATE TABLE to get one.
        </Notice>
      )}
      {notes.length > 0 && (
        <Notice tone="warning" icon={<Info />}>
          <ul className="space-y-0.5">
            {notes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Panes className="lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Pane title="CREATE TABLE script" actions={<InputActions value={input} onChange={setInput} sample={SCHEMA_SAMPLE} accept=".sql,.ddl,.txt" />}>
          <CodeEditor label="CREATE TABLE script" language="sql" value={input} onChange={setInput} placeholder="Paste CREATE TABLE statements from PostgreSQL, MySQL, SQLite or SQL Server" />
        </Pane>
        <Pane title={out?.label ?? 'Diagram'} meta={n > 0 && <span>{pluralize(n, 'table')}</span>} actions={out && <OutputActions text={text} fileName={out.file} sendTo={out.value === 'markdown' ? ['markdown'] : undefined} />}>
          {!n ? (
            <EmptyState icon={<Waypoints />} title="Your tables will show here">
              Paste a script on the left, or load the sample to see how it looks.
            </EmptyState>
          ) : out ? (
            <CodeEditor label={out.label} language={out.editor} value={text} readOnly />
          ) : (
            <Diagram schema={schema} />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
