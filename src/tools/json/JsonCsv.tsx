import { useMemo } from 'react'
import { AlertCircle, AlertTriangle, ArrowLeftRight, Table2 } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Select, Switch } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, formatNumber } from '@/lib/format'
import type { Cell } from '@/lib/data/types'
import { csvToJson, jsonToCsv, type CsvTable, type Delimiter } from './convert'
import type { Indent } from './lib'

type Direction = 'json2csv' | 'csv2json'
type View = 'text' | 'table'

const JSON_SAMPLE = JSON.stringify(
  [
    { id: 1001, name: 'Ada Lovelace', email: 'ada@example.com', active: true, address: { city: 'London', country: 'GB' }, tags: ['admin', 'beta'] },
    { id: 1002, name: 'Grace Hopper', email: 'grace@example.com', active: false, address: { city: 'New York', country: 'US' }, tags: [] },
    { id: 1003, name: 'Alan Turing', email: 'alan@example.com', active: true, address: { city: 'Wilmslow', country: 'GB' }, score: 98.5 },
  ],
  null,
  2,
)

const CSV_SAMPLE = `id,name,active,score,address.city,address.country,joined
1001,Ada Lovelace,true,91.5,London,GB,2026-01-04
1002,Grace Hopper,false,,New York,US,2025-11-20
1003,"Turing, Alan",true,98,Wilmslow,GB,2026-02-17
`

const DELIMS: { value: Delimiter; label: string }[] = [
  { value: ',', label: 'Comma (,)' },
  { value: ';', label: 'Semicolon (;)' },
  { value: '\t', label: 'Tab' },
  { value: '|', label: 'Pipe (|)' },
]

const PREVIEW_ROWS = 200
const PREVIEW_COLS = 50

export default function JsonCsv() {
  const [input, setInput] = useToolState('input', '')
  const [direction, setDirection] = useToolState<Direction>('direction', 'json2csv')
  const [delimiter, setDelimiter] = useToolState<Delimiter>('delimiter', ',')
  const [inDelimiter, setInDelimiter] = useToolState<Delimiter | ''>('inDelimiter', '')
  const [header, setHeader] = useToolState('header', true)
  const [inferTypes, setInferTypes] = useToolState('inferTypes', true)
  const [unflatten, setUnflatten] = useToolState('unflatten', true)
  const [indent, setIndent] = useToolState<Indent>('indent', 2)
  const [view, setView] = useToolState<View>('view', 'text')
  useHandoff((text) => {
    setInput(text)
    setDirection(/^\s*[[{]/.test(text) ? 'json2csv' : 'csv2json')
  })

  const toCsv = direction === 'json2csv'
  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 100)
  const result = useMemo(() => {
    if (!debounced.trim()) return null
    return toCsv ? jsonToCsv(debounced, { delimiter, header }) : csvToJson(debounced, { delimiter: inDelimiter, header, inferTypes, unflatten, indent })
  }, [debounced, toCsv, delimiter, header, inDelimiter, inferTypes, unflatten, indent])

  const output = result?.ok ? result.text : ''
  const table = result?.ok ? result.table : null
  const warnings = result?.ok && 'warnings' in result ? (result.warnings as string[]) : []

  const swap = () => {
    setDirection(toCsv ? 'csv2json' : 'json2csv')
    if (toCsv) setInDelimiter(delimiter)
    if (output) setInput(output)
  }

  const inLang = toCsv ? 'JSON' : 'CSV'
  const outLang = toCsv ? 'CSV' : 'JSON'
  const ext = toCsv ? (delimiter === '\t' ? 'tsv' : 'csv') : 'json'

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Direction>
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'json2csv', label: 'JSON → CSV' },
            { value: 'csv2json', label: 'CSV → JSON' },
          ]}
        />
        <Button size="sm" variant="ghost" icon={<ArrowLeftRight aria-hidden />} onClick={swap} title="Swap: use the output as the new input">
          Swap
        </Button>
        <ToolbarDivider />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Delimiter
          {toCsv ? (
            <Select value={delimiter} onChange={(e) => setDelimiter(e.target.value as Delimiter)} className="h-8 w-36 text-[13px]">
              {DELIMS.map((d) => (
                <option key={d.label} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          ) : (
            <Select value={inDelimiter} onChange={(e) => setInDelimiter(e.target.value as Delimiter | '')} className="h-8 w-36 text-[13px]">
              <option value="">Auto-detect</option>
              {DELIMS.map((d) => (
                <option key={d.label} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          )}
        </label>
        <Switch label={toCsv ? 'Header row' : 'First row is header'} checked={header} onCheckedChange={setHeader} className="gap-2" />
        {!toCsv && (
          <>
            <Switch label="Infer types" checked={inferTypes} onCheckedChange={setInferTypes} className="gap-2" />
            <Switch label="Unflatten a.b keys" checked={unflatten} onCheckedChange={setUnflatten} disabled={!header} className="gap-2" />
            <Segmented<string>
              label="JSON indent"
              value={String(indent)}
              onChange={(v) => setIndent(v === 'tab' ? 'tab' : (Number(v) as 2 | 4))}
              options={[
                { value: '2', label: '2' },
                { value: '4', label: '4' },
                { value: 'tab', label: 'Tab' },
              ]}
            />
          </>
        )}
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid ${result.source.toUpperCase()}${result.error.line ? ` at line ${result.error.line}${result.error.column ? `, column ${result.error.column}` : ''}` : ''}`}>
          {result.error.message}
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="warning" icon={<AlertTriangle />}>
          {warnings.join(' ')}
        </Notice>
      )}

      <Panes>
        <Pane
          title={inLang}
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={toCsv ? JSON_SAMPLE : CSV_SAMPLE} accept={toCsv ? '.json,.txt,application/json' : '.csv,.tsv,.txt,text/csv'} />}
        >
          <CodeEditor
            label={`${inLang} input`}
            language={toCsv ? 'json' : 'text'}
            value={input}
            onChange={setInput}
            wrap={toCsv ? undefined : false}
            placeholder={toCsv ? 'Paste a JSON array of objects. Nested objects become dotted columns (address.city)…' : 'Paste CSV or TSV…'}
          />
        </Pane>
        <Pane
          title={outLang}
          meta={table && table.columns.length > 0 && <span>{`${formatNumber(table.rows.length)} rows × ${formatNumber(table.columns.length)} columns`}</span>}
          actions={
            <>
              <Segmented<View>
                label="Output view"
                value={view}
                onChange={setView}
                options={[
                  { value: 'text', label: outLang },
                  { value: 'table', label: 'Table' },
                ]}
              />
              <OutputActions text={output} fileName={`data.${ext}`} sendTo={toCsv ? undefined : ['json-formatter', 'json-query', 'json-to-types']} />
            </>
          }
        >
          {view === 'table' ? (
            table && table.columns.length ? (
              <PreviewTable table={table} />
            ) : (
              <EmptyState icon={<Table2 />} title="No rows yet">
                Paste {inLang} on the left to preview it as a table.
              </EmptyState>
            )
          ) : (
            <CodeEditor label={`${outLang} output`} language={toCsv ? 'text' : 'json'} wrap={toCsv ? false : undefined} value={output} readOnly placeholder={`${outLang} appears here.`} />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function cellView(v: Cell | undefined) {
  if (v === null || v === undefined || v === '') return <span className="text-fg-subtle italic">–</span>
  if (typeof v === 'number') return <span className="text-[var(--syn-number)]">{v}</span>
  if (typeof v === 'boolean') return <span className="text-[var(--syn-bool)]">{String(v)}</span>
  return v.length > 120 ? `${v.slice(0, 119)}…` : v
}

function PreviewTable({ table }: { table: CsvTable }) {
  const cols = table.columns.slice(0, PREVIEW_COLS)
  const rows = table.rows.slice(0, PREVIEW_ROWS)
  return (
    <div className="min-w-full">
      <table className="w-max min-w-full border-separate border-spacing-0 text-[12.5px]">
        <thead className="sticky top-0 z-10">
          <tr>
            <th scope="col" className="border-b border-line bg-surface-2 px-2.5 py-1.5 text-right font-mono text-[11px] font-normal text-fg-subtle">
              #
            </th>
            {cols.map((c) => (
              <th key={c} scope="col" className="border-b border-l border-line bg-surface-2 px-2.5 py-1.5 text-left font-mono text-[12px] font-semibold whitespace-nowrap text-fg">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="hover:bg-surface-2">
              <td className="border-b border-line px-2.5 py-1 text-right font-mono text-[11px] text-fg-subtle tabular-nums">{i + 1}</td>
              {cols.map((c, j) => (
                <td key={c} className="max-w-80 truncate border-b border-l border-line px-2.5 py-1 font-mono whitespace-nowrap text-fg">
                  {cellView(r[j])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(table.rows.length > PREVIEW_ROWS || table.columns.length > PREVIEW_COLS) && (
        <p className="px-3 py-2 text-xs text-fg-subtle">
          Previewing {formatNumber(rows.length)} of {formatNumber(table.rows.length)} rows
          {table.columns.length > PREVIEW_COLS ? ` and ${PREVIEW_COLS} of ${formatNumber(table.columns.length)} columns` : ''}. Copy or download for the full result.
        </p>
      )}
    </div>
  )
}
