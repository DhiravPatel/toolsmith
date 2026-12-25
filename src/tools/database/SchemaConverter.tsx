import { useMemo } from 'react'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Segmented } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { convertSchema } from './convertSchema'
import { parseSchema } from './ddl'
import { SQL_DIALECTS, type SqlDialect } from './rowsToSql'
import { SCHEMA_SAMPLE } from './samples'

export default function SchemaConverter() {
  const [input, setInput] = useToolState('input', '')
  const [to, setTo] = useToolState<SqlDialect>('to', 'mysql')
  useHandoff(setInput)
  const text = useDebounced(input, 200)
  const result = useMemo((): Converted => {
    if (!text.trim()) return null
    const r = convertSchema(parseSchema(text), to, text)
    return r.sql ? { text: r.sql, notes: r.notes } : { error: 'There is no CREATE TABLE statement here to convert.' }
  }, [text, to])
  return (
    <ToolLayout>
      <Toolbar>
        <span className="text-[13px] text-fg-muted">Convert to</span>
        <Segmented<SqlDialect> label="Convert to" value={to} onChange={setTo} options={SQL_DIALECTS} />
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SCHEMA_SAMPLE}
        accept=".sql,.ddl,.txt"
        input={{ title: 'Your schema', label: 'Schema to convert', language: 'sql', placeholder: 'Paste CREATE TABLE statements from any of these databases' }}
        output={{ title: SQL_DIALECTS.find((d) => d.value === to)!.label, label: 'Converted schema', language: 'sql', placeholder: 'The converted schema will show here' }}
        result={result}
        fileName={`schema-${to}.sql`}
        sendTo={['sql-schema', 'seed-data', 'schema-diff']}
      />
    </ToolLayout>
  )
}
