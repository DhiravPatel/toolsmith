import { useMemo } from 'react'
import { AlertCircle } from 'lucide-react'
import { format, type KeywordCase, type SqlLanguage } from 'sql-formatter'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Select } from '@/components/ui/Field'
import { Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage, formatBytes } from '@/lib/format'
import { DIALECTS, minifySql, usesBackslashEscapes } from './sqlLib'

const SAMPLE = `-- Monthly revenue by customer tier
with orders_2026 as (select o.id, o.customer_id, o.total_cents, date_trunc('month', o.created_at) as month from orders o where o.created_at >= '2026-01-01' and o.status <> 'cancelled')
select c.tier, o.month, count(distinct o.customer_id) as customers, sum(o.total_cents) / 100.0 as revenue
from orders_2026 o join customers c on c.id = o.customer_id
group by c.tier, o.month having sum(o.total_cents) > 0 order by o.month desc, revenue desc limit 50;
update customers set tier = 'gold' where lifetime_cents > 500000;`

type Mode = 'format' | 'minify'
type Indent = '2' | '4' | 'tab'

/** sql-formatter errors read like "Parse error: Unexpected "x" at line 3 column 5.\nSQL dialect used: …" */
function describeError(err: unknown): { title: string; detail: string } {
  const msg = errorMessage(err)
  const pos = /at line (\d+) column (\d+)/.exec(msg)
  const first = msg.split('\n')[0].replace(/^Parse error:\s*/, '')
  const hint = /dialect/i.test(msg) ? ' Check that the selected dialect matches your SQL.' : ''
  return { title: pos ? `Could not parse SQL at line ${pos[1]}, column ${pos[2]}` : 'Could not format SQL', detail: first + hint }
}

export default function SqlFormatter() {
  const [input, setInput] = useToolState('input', '')
  const [mode, setMode] = useToolState<Mode>('mode', 'format')
  const [dialect, setDialect] = useToolState<SqlLanguage>('dialect', 'postgresql')
  const [keywordCase, setKeywordCase] = useToolState<KeywordCase>('keywordCase', 'upper')
  const [indent, setIndent] = useToolState<Indent>('indent', '2')
  const [linesBetween, setLinesBetween] = useToolState('linesBetween', 1)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 100_000 ? 300 : 120)
  const result = useMemo((): { ok: true; text: string } | { ok: false; title: string; detail: string } | null => {
    if (!debounced.trim()) return null
    try {
      if (mode === 'minify') return { ok: true, text: minifySql(debounced, { backslashEscapes: usesBackslashEscapes(dialect) }) }
      const text = format(debounced, {
        language: dialect,
        keywordCase,
        dataTypeCase: keywordCase,
        functionCase: keywordCase,
        useTabs: indent === 'tab',
        tabWidth: indent === '4' ? 4 : 2,
        linesBetweenQueries: linesBetween,
      })
      return { ok: true, text }
    } catch (e) {
      return { ok: false, ...describeError(e) }
    }
  }, [debounced, mode, dialect, keywordCase, indent, linesBetween])

  const output = result?.ok ? result.text : ''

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
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          <span className="sr-only sm:not-sr-only">Dialect</span>
          <Select value={dialect} onChange={(e) => setDialect(e.target.value as SqlLanguage)} className="h-8 w-auto text-[13px]">
            {DIALECTS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </label>
        {mode === 'format' && (
          <>
            <ToolbarDivider />
            <Segmented<KeywordCase>
              label="Keyword case"
              value={keywordCase}
              onChange={setKeywordCase}
              options={[
                { value: 'upper', label: 'UPPER' },
                { value: 'lower', label: 'lower' },
                { value: 'preserve', label: 'Preserve' },
              ]}
            />
            <Segmented<Indent>
              label="Indent"
              value={indent}
              onChange={setIndent}
              options={[
                { value: '2', label: '2 spaces' },
                { value: '4', label: '4 spaces' },
                { value: 'tab', label: 'Tab' },
              ]}
            />
            <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
              <span title="Blank lines between queries">Blank lines</span>
              <Select value={linesBetween} onChange={(e) => setLinesBetween(Number(e.target.value))} className="h-8 w-[4.5rem] text-[13px]">
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
          </>
        )}
      </Toolbar>

      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title={result.title}>
          {result.detail}
        </Notice>
      )}

      <Panes>
        <Pane title="SQL" meta={input && <span>{formatBytes(new Blob([input]).size)}</span>} actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".sql,.txt,text/plain" />}>
          <CodeEditor label="SQL input" language="sql" value={input} onChange={setInput} placeholder="Paste SQL to format or minify…" />
        </Pane>
        <Pane
          title={mode === 'minify' ? 'Minified' : 'Formatted'}
          meta={output && <span>{formatBytes(new Blob([output]).size)}</span>}
          actions={<OutputActions text={output} fileName={mode === 'minify' ? 'query.min.sql' : 'query.sql'} sendTo={['sql', 'text-diff', 'string-escape']} />}
        >
          <CodeEditor label="Formatted SQL" language="sql" value={output} readOnly placeholder="Formatted SQL appears here." />
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
