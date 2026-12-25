import { useMemo } from 'react'
import { FileCode2 } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Select } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { useHandoff } from '@/hooks/useHandoff'
import { useToolState } from '@/hooks/useToolState'
import { CodeBlock } from '../daily/CodeBlock'
import { crudQueries, PARAM_STYLES, type ParamStyle } from './crud'
import { parseSchema } from './ddl'
import { SQL_DIALECTS, type SqlDialect } from './rowsToSql'
import { SCHEMA_SAMPLE } from './samples'

const USUAL: Record<SqlDialect, ParamStyle> = { postgresql: 'dollar', mysql: 'question', sqlite: 'question', mssql: 'at' }

export default function CrudQueries() {
  const [input, setInput] = useToolState('input', '')
  const [dialect, setDialect] = useToolState<SqlDialect>('dialect', 'postgresql')
  const [style, setStyle] = useToolState<ParamStyle>('style', 'dollar')
  const [picked, setPicked] = useToolState('table', '')
  useHandoff(setInput)
  const text = useDebounced(input, 200)
  const tables = useMemo(() => parseSchema(text).tables, [text])
  const table = tables.find((t) => t.name === picked) ?? tables[0]
  const queries = useMemo(() => (table ? crudQueries(table, dialect, style) : []), [table, dialect, style])
  const all = queries.map((q) => `-- ${q.title}\n${q.sql}${q.params.length ? `\n-- Values: ${q.params.join(', ')}` : ''}\n`).join('\n')
  return (
    <ToolLayout>
      <Toolbar>
        <Segmented
          label="Database"
          value={dialect}
          onChange={(d) => {
            setDialect(d)
            setStyle(USUAL[d])
          }}
          options={SQL_DIALECTS}
        />
        <Select aria-label="How values are written" value={style} onChange={(e) => setStyle(e.target.value as ParamStyle)} className="h-8 w-auto text-[13px]">
          {PARAM_STYLES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </Toolbar>
      <Panes>
        <Pane title="Your schema" actions={<InputActions value={input} onChange={setInput} sample={SCHEMA_SAMPLE} accept=".sql,.ddl,.txt" />}>
          <CodeEditor label="Schema" language="sql" value={input} onChange={setInput} placeholder="Paste one or more CREATE TABLE statements" />
        </Pane>
        <Pane
          title="Queries"
          meta={
            tables.length > 1 && (
              <Select aria-label="Table" value={table?.name} onChange={(e) => setPicked(e.target.value)} className="h-7 w-auto max-w-44 text-xs">
                {tables.map((t) => (
                  <option key={t.name}>{t.name}</option>
                ))}
              </Select>
            )
          }
          actions={<OutputActions text={all} fileName={`${table?.name ?? 'table'}-queries.sql`} />}
        >
          {!table ? (
            <EmptyState icon={<FileCode2 />} title={text.trim() ? 'There is no CREATE TABLE here' : 'Paste a table to get its queries'}>
              You get list, get, create, update and delete queries that take values safely.
            </EmptyState>
          ) : (
            <div className="space-y-5 p-4">
              {!table.primaryKey.length && <Notice tone="warning">{table.uniques.length ? 'This table has no primary key, so its first unique column is used instead.' : 'This table has no primary key, so there is no safe way to get, update or delete one row.'}</Notice>}
              {queries.map((q) => (
                <section key={q.title}>
                  <h3 className="text-[13px] font-semibold text-fg">{q.title}</h3>
                  <CodeBlock code={q.sql} label={`Copy: ${q.title}`} className="mt-1.5" />
                  {q.params.length > 0 && (
                    <p className="mt-1 text-xs break-words text-fg-muted">
                      Values{style === 'question' || style === 'dollar' ? ', in order' : ''}: <span className="font-mono">{q.params.join(', ')}</span>
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
