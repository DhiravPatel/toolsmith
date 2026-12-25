import { useMemo } from 'react'
import { ConvertPanes, type Converted } from '@/components/tool/ConvertPanes'
import { ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Checkbox, Field, Input, Select } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import { buildList, type ListForm, type ListOptions } from './listToSql'

const SAMPLE = `ada@example.com
grace@example.com
alan@example.com
ada@example.com
miles.o'brien@example.com`

export default function SqlList() {
  const [input, setInput] = useToolState('input', '')
  const [form, setForm] = useToolState<ListForm>('form', 'in')
  const [column, setColumn] = useToolState('column', 'email')
  const [quote, setQuote] = useToolState<ListOptions['quote']>('quote', 'auto')
  const [unique, setUnique] = useToolState('unique', true)
  const [perLine, setPerLine] = useToolState('perLine', false)
  useHandoff(setInput)
  const text = useDebounced(input, 120)
  const r = useMemo(() => buildList(text, { form, column, quote, unique, perLine }), [text, form, column, quote, unique, perLine])
  const result: Converted = r.count ? { text: r.sql, notes: r.notes } : null
  return (
    <ToolLayout>
      <Toolbar className="items-end gap-3">
        <Field label="Write it as">
          {(p) => (
            <Select {...p} value={form} onChange={(e) => setForm(e.target.value as ListForm)} className="w-auto">
              <option value="in">IN (…)</option>
              <option value="not-in">NOT IN (…)</option>
              <option value="values">Join to a VALUES list</option>
              <option value="array">PostgreSQL array</option>
              <option value="plain">Just the list</option>
            </Select>
          )}
        </Field>
        {form !== 'plain' && (
          <Field label="Column">{(p) => <Input {...p} value={column} onChange={(e) => setColumn(e.target.value)} className="w-40 font-mono" spellCheck={false} />}</Field>
        )}
        <Field label="Quotes">
          {(p) => (
            <Select {...p} value={quote} onChange={(e) => setQuote(e.target.value as ListOptions['quote'])} className="w-auto">
              <option value="auto">Only if needed</option>
              <option value="always">Always</option>
              <option value="never">Never</option>
            </Select>
          )}
        </Field>
        <Checkbox label="Remove duplicates" checked={unique} onChange={(e) => setUnique(e.target.checked)} className="pb-2" />
        <Checkbox label="One value per line" checked={perLine} onChange={(e) => setPerLine(e.target.checked)} className="pb-2" />
        {r.count > 0 && (
          <span className="pb-2 text-sm text-fg-muted">
            {pluralize(r.count, 'value')}
            {r.duplicates > 0 && `, ${pluralize(r.duplicates, 'duplicate')}${unique ? ' removed' : ''}`}
          </span>
        )}
      </Toolbar>
      <ConvertPanes
        value={input}
        onChange={setInput}
        sample={SAMPLE}
        accept=".txt,.csv"
        input={{ title: 'Your list', label: 'List of values', placeholder: 'Paste a column from a spreadsheet, or values split by commas' }}
        output={{ title: 'SQL', label: 'SQL', placeholder: 'The SQL will show here', language: 'sql' }}
        result={result}
        fileName="list.sql"
      />
    </ToolLayout>
  )
}
