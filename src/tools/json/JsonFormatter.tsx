import { useMemo } from 'react'
import { AlertCircle, CheckCircle2, Wand2 } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { usePrefs } from '@/store/prefs'
import { formatBytes, formatNumber } from '@/lib/format'
import { JsonTree } from './JsonTree'
import { jsonStats, parseJson, repairJson, sortKeysDeep, stringify, type Indent } from './lib'

const SAMPLE = `{"id":"ord_8f2k1","createdAt":"2026-03-14T09:26:53Z","customer":{"name":"Ada Lovelace","email":"ada@example.com","vip":true},"items":[{"sku":"KB-01","name":"Mechanical Keyboard","qty":1,"price":129},{"sku":"MS-02","name":"Wireless Mouse","qty":2,"price":39.5}],"shipping":{"method":"express","address":{"city":"London","country":"GB"}},"notes":null}`

type Mode = 'format' | 'minify'
type View = 'code' | 'tree'

export default function JsonFormatter() {
  const defaultIndent = usePrefs((s) => s.indent)
  const [input, setInput] = useToolState('input', '')
  const [mode, setMode] = useToolState<Mode>('mode', 'format')
  const [view, setView] = useToolState<View>('view', 'code')
  const [indent, setIndent] = useToolState<Indent>('indent', defaultIndent)
  const [sortKeys, setSortKeys] = useToolState('sortKeys', false)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 80)
  const result = useMemo(() => (debounced.trim() ? parseJson(debounced) : null), [debounced])

  const output = useMemo(() => {
    if (!result?.ok) return ''
    const v = sortKeys ? sortKeysDeep(result.value) : result.value
    return stringify(v, mode === 'minify' ? 0 : indent)
  }, [result, sortKeys, mode, indent])

  const stats = useMemo(() => (result?.ok ? jsonStats(result.value) : null), [result])
  const repaired = useMemo(() => {
    if (!result || result.ok) return null
    const fixed = repairJson(debounced)
    return parseJson(fixed).ok ? fixed : null
  }, [result, debounced])

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Mode>
          label="Mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'format', label: 'Format' },
            { value: 'minify', label: 'Minify' },
          ]}
        />
        {mode === 'format' && (
          <Segmented<string>
            label="Indent"
            value={String(indent)}
            onChange={(v) => setIndent(v === 'tab' ? 'tab' : (Number(v) as 2 | 4))}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'tab', label: 'Tab' },
            ]}
          />
        )}
        <ToolbarDivider />
        <Switch label="Sort keys" checked={sortKeys} onCheckedChange={setSortKeys} className="gap-2" />
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={`Invalid JSON${result.error.line ? ` at line ${result.error.line}, column ${result.error.column}` : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span>{result.error.message}</span>
            {repaired && (
              <Button size="xs" variant="secondary" icon={<Wand2 aria-hidden />} onClick={() => setInput(stringify(JSON.parse(repaired), indent))}>
                Repair automatically
              </Button>
            )}
          </div>
        </Notice>
      )}

      <Panes>
        <Pane
          title="Input"
          meta={input && <span>{formatBytes(new Blob([input]).size)}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".json,.txt,application/json" />}
        >
          <CodeEditor label="JSON input" language="json" value={input} onChange={setInput} placeholder="Paste or type JSON, or drop a file…" />
        </Pane>
        <Pane
          title="Output"
          meta={
            result?.ok ? (
              <>
                <Badge tone="success">
                  <CheckCircle2 className="size-3" aria-hidden /> Valid
                </Badge>
                <span>{formatBytes(new Blob([output]).size)}</span>
              </>
            ) : null
          }
          actions={
            <>
              <Segmented<View>
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: 'code', label: 'Code' },
                  { value: 'tree', label: 'Tree' },
                ]}
              />
              <OutputActions text={output} fileName={mode === 'minify' ? 'data.min.json' : 'data.json'} sendTo={['json-diff', 'json-yaml', 'json-csv', 'json-to-types', 'json-query', 'json-xml', 'spreadsheet']} />
            </>
          }
          footer={
            stats && (
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                <span>{formatNumber(stats.keys)} {stats.keys === 1 ? 'key' : 'keys'}</span>
                <span>{formatNumber(stats.objects)} {stats.objects === 1 ? 'object' : 'objects'}</span>
                <span>{formatNumber(stats.arrays)} {stats.arrays === 1 ? 'array' : 'arrays'}</span>
                <span>depth {stats.depth}</span>
              </span>
            )
          }
        >
          {view === 'tree' && result?.ok ? (
            <JsonTree value={sortKeys ? sortKeysDeep(result.value) : result.value} />
          ) : (
            <CodeEditor label="Formatted JSON" language="json" value={output} readOnly placeholder="Formatted JSON appears here." />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
