import { useMemo } from 'react'
import { toast } from 'sonner'
import { DatabaseZap, Dices, Download, Sprout } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { useDatasets } from '@/store/datasets'
import { downloadText } from '@/lib/download'
import { formatNumber, pluralize } from '@/lib/format'
import { parseSchema } from './ddl'
import { seedSql, seedTables } from './seedRows'
import { SQL_DIALECTS, type SqlDialect } from './rowsToSql'
import { SCHEMA_SAMPLE } from './samples'

const PREVIEW = 25
const MAX = 50_000

export default function SeedData() {
  const [input, setInput] = useToolState('input', '')
  const [dialect, setDialect] = useToolState<SqlDialect>('dialect', 'postgresql')
  const [rows, setRows] = useToolState('rows', 50)
  const [perTable, setPerTable] = useToolState<Record<string, number>>('perTable', {})
  const [emptyPct, setEmptyPct] = useToolState('emptyPct', 15)
  const [seed, setSeed] = useToolState('seed', 'toolsmith')
  const add = useDatasets((s) => s.add)
  useHandoff(setInput)
  const text = useDebounced(input, 250)
  const o = useDebounced(useMemo(() => ({ rows, perTable, emptyPct, seed }), [rows, perTable, emptyPct, seed]), 250)
  const schema = useMemo(() => parseSchema(text), [text])
  const made = useMemo(() => seedTables(schema, o), [schema, o])
  const preview = useMemo(() => seedSql(schema, made.tables, dialect, PREVIEW), [schema, made, dialect])
  const total = made.tables.reduce((a, t) => a + t.data.rows.length, 0)
  const cut = made.tables.some((t) => t.data.rows.length > PREVIEW)
  const clamp = (v: string) => Math.max(0, Math.min(MAX, Math.floor(Number(v) || 0)))
  const notes = [...schema.notes, ...made.notes]

  return (
    <ToolLayout>
      <Toolbar className="items-end gap-3">
        <Field label="Database">
          {(p) => (
            <Select {...p} value={dialect} onChange={(e) => setDialect(e.target.value as SqlDialect)} className="w-auto">
              {SQL_DIALECTS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Rows per table">{(p) => <Input {...p} type="number" min={0} max={MAX} value={rows} onChange={(e) => setRows(clamp(e.target.value))} className="w-28" />}</Field>
        <Field label="Optional columns left empty">
          {(p) => (
            <Select {...p} value={emptyPct} onChange={(e) => setEmptyPct(Number(e.target.value))} className="w-auto">
              <option value={0}>Never</option>
              <option value={15}>Sometimes</option>
              <option value={50}>Half the time</option>
              <option value={100}>Always</option>
            </Select>
          )}
        </Field>
        <Button icon={<Dices aria-hidden />} onClick={() => setSeed(Math.random().toString(36).slice(2, 10))} disabled={!schema.tables.length}>
          Different data
        </Button>
      </Toolbar>
      {text.trim() && !schema.tables.length && <Notice tone="danger">There is no CREATE TABLE statement here.</Notice>}
      {notes.length > 0 && (
        <Notice tone="warning">
          <ul className="space-y-0.5">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Panes className="lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-h-0 flex-col gap-3">
          <Pane title="Your schema" className="min-h-[300px] flex-1" actions={<InputActions value={input} onChange={setInput} sample={SCHEMA_SAMPLE} accept=".sql,.ddl,.txt" />}>
            <CodeEditor label="Schema" language="sql" value={input} onChange={setInput} placeholder="Paste CREATE TABLE statements" />
          </Pane>
          {made.tables.length > 0 && (
            <Pane title="Rows in each table" fill={false} className="max-h-60">
              <ul className="divide-y divide-line">
                {made.tables.map(({ table }) => (
                  <li key={table.name} className="flex items-center gap-2 px-3.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{table.name}</span>
                    <Input type="number" min={0} max={MAX} aria-label={`Rows in ${table.name}`} value={perTable[table.name] ?? rows} onChange={(e) => setPerTable((x) => ({ ...x, [table.name]: clamp(e.target.value) }))} className="h-7 w-28 text-right text-[13px]" />
                  </li>
                ))}
              </ul>
            </Pane>
          )}
        </div>
        <Pane
          title="Test data"
          meta={total > 0 && <span>{pluralize(total, 'row')}{cut && `, showing ${PREVIEW} per table`}</span>}
          actions={
            total > 0 && (
              <>
                <CopyButton text={() => seedSql(schema, made.tables, dialect)} />
                <Button
                  size="sm"
                  icon={<DatabaseZap aria-hidden />}
                  className="max-sm:hidden"
                  onClick={() => {
                    for (const t of made.tables) add(t.data, 'Test data')
                    toast.success(`Saved ${pluralize(made.tables.length, 'table')}`, { description: 'Open them in SQL on files or any data tool.' })
                  }}
                >
                  Save as datasets
                </Button>
                <Button size="sm" variant="accent" icon={<Download aria-hidden />} onClick={() => downloadText(seedSql(schema, made.tables, dialect), 'seed.sql')}>
                  Download
                </Button>
              </>
            )
          }
          footer={total > 0 ? `Tables are in the order they need to be filled. ${formatNumber(total)} rows in all. Everything here is made up.` : undefined}
        >
          {total ? (
            <CodeEditor label="Test data SQL" language="sql" value={preview} readOnly />
          ) : (
            <EmptyState icon={<Sprout />} title="Realistic rows for your tables">
              Paste your schema. Foreign keys will point to real rows, and unique columns stay unique.
            </EmptyState>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
