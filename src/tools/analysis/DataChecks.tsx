import { useMemo, useState } from 'react'
import { CircleCheck, ClipboardCheck, Plus, WandSparkles, X } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Field'
import { EmptyState, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Cell, Dataset, Table } from '@/lib/data/types'
import { useAsyncCompute } from '../sheet/hooks'
import { describeRule, newRule, RULES, runRule, suggestRules, type Rule, type RuleKind } from './checks'
import { NoDataset } from './common'
import { useDatasetChoice } from './theme'

export default function DataChecks() {
  const [ds, choose] = useDatasetChoice()
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a CSV, Excel or JSON file to check it for missing, repeated or invalid values. Files never leave your browser." />
      </ToolLayout>
    )
  return <Checks ds={ds} choose={choose} />
}

function Checks({ ds, choose }: { ds: Dataset; choose: (id: string) => void }) {
  // Kept between visits, so the same rules can check next month's file.
  const [rules, setRules] = useToolState<Rule[]>('rules', [])
  const [selected, setSelected] = useState<string | null>(null)
  const settled = useDebounced(rules, 250)
  const { value: results, busy } = useAsyncCompute(() => settled.map((r) => runRule(ds, r)), [ds, settled])
  const byId = useMemo(() => new Map(results?.map((r) => [r.rule.id, r])), [results])
  const problems = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const r of results ?? []) for (const i of r.failed) m.set(i, [...(m.get(i) ?? []), describeRule(r.rule)])
    return m
  }, [results])
  const current = (selected ? byId.get(selected) : undefined) ?? null
  const rows = useMemo(() => current?.failed ?? [...problems.keys()].sort((a, b) => a - b), [current, problems])
  const table = useMemo((): Table => ({ name: `${ds.name}_problems`, columns: ['Row', 'Should be', ...ds.columns], rows: rows.map((i): Cell[] => [i + 1, (current ? [describeRule(current.rule)] : (problems.get(i) ?? [])).join('; '), ...ds.columns.map((_, c) => ds.rows[i][c] ?? null)]) }), [ds, rows, current, problems])
  const wrongCells = useMemo(() => {
    const m = new Map<string, Set<number>>()
    for (const r of current ? [current] : (results ?? [])) {
      const s = m.get(r.rule.column) ?? new Set<number>()
      for (const i of r.failed) s.add(i)
      m.set(r.rule.column, s)
    }
    return m
  }, [current, results])

  const patch = (id: string, p: Partial<Rule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const suggest = () => {
    setRules(suggestRules(ds))
    setSelected(null)
  }
  const addRule = () => setRules((rs) => [...rs, newRule(ds.columns[0], 'required')])

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" icon={<WandSparkles aria-hidden />} onClick={suggest} title={rules.length ? 'Replaces the rules below' : undefined}>
            {rules.length ? 'Start again with suggested rules' : 'Suggest rules'}
          </Button>
          <Button size="sm" icon={<Plus aria-hidden />} onClick={addRule}>
            Add a rule
          </Button>
        </div>
      </Toolbar>
      {!rules.length ? (
        <EmptyState
          className="flex-1 rounded-[var(--radius-card)] border border-line"
          icon={<ClipboardCheck />}
          title="Say what good data looks like"
          actions={
            <>
              <Button variant="accent" onClick={suggest}>
                Suggest rules
              </Button>
              <Button onClick={addRule}>Add a rule</Button>
            </>
          }
        >
          For example: email is an email address, or total is at least 0. Rows that break a rule are listed for you to fix.
        </EmptyState>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 xl:h-[calc(100dvh-12rem)] xl:min-h-[520px] xl:flex-none xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)]">
          <Pane title="Rules" meta={busy ? <Spinner className="size-3.5" /> : <span>{formatNumber(ds.rows.length)} rows checked</span>} fill={false}>
            <ul className="divide-y divide-line">
              {rules.map((r) => {
                const def = RULES.find((x) => x.kind === r.kind)!
                const res = byId.get(r.id)
                const on = selected === r.id
                return (
                  <li key={r.id} className={cn('px-3 py-2', on && 'bg-accent-soft/50')}>
                    <div className="flex items-center gap-1.5">
                      <Select aria-label="Column" value={r.column} onChange={(e) => patch(r.id, { column: e.target.value })} className="h-8 min-w-0 flex-1 text-[13px]">
                        {!ds.columns.includes(r.column) && <option value={r.column}>{r.column} (not in this file)</option>}
                        {ds.columns.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </Select>
                      <Select aria-label="Rule" value={r.kind} onChange={(e) => patch(r.id, { kind: e.target.value as RuleKind, value: '' })} className="h-8 min-w-0 flex-1 text-[13px]">
                        {RULES.map((x) => (
                          <option key={x.kind} value={x.kind}>
                            {x.label}
                          </option>
                        ))}
                      </Select>
                      <IconButton size="sm" label={`Remove rule: ${describeRule(r)}`} onClick={() => setRules((rs) => rs.filter((x) => x.id !== r.id))}>
                        <X aria-hidden />
                      </IconButton>
                    </div>
                    {def.input && <Input aria-label={def.input.label} placeholder={def.input.placeholder} value={r.value} onChange={(e) => patch(r.id, { value: e.target.value })} className="mt-1.5 h-8 font-mono text-[13px]" spellCheck={false} />}
                    <div className="mt-1 text-[13px]">
                      {!res ? (
                        <span className="text-fg-subtle">Checking…</span>
                      ) : res.error ? (
                        <span className="text-danger">{res.error}</span>
                      ) : res.failed.length ? (
                        <button type="button" aria-pressed={on} onClick={() => setSelected(on ? null : r.id)} className="font-medium text-danger underline-offset-2 hover:underline">
                          {on ? 'Showing' : 'Show'} {pluralize(res.failed.length, 'row')} to fix
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-success">
                          <CircleCheck className="size-3.5" aria-hidden /> Every row passes
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </Pane>
          <Pane
            title="Rows to fix"
            meta={results && <span>{current ? `${formatNumber(rows.length)} for this rule` : `${formatNumber(problems.size)} of ${formatNumber(ds.rows.length)}`}</span>}
            className="min-h-[420px]"
            actions={
              <>
                {current && (
                  <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                    Show all
                  </Button>
                )}
                <ExportMenu table={table} disabled={!rows.length} />
              </>
            }
          >
            {rows.length ? (
              <DataGrid label="Rows to fix" columns={table.columns} rows={table.rows} cellClassName={(r, c) => (c >= 2 && wrongCells.get(ds.columns[c - 2])?.has(rows[r]) ? 'bg-danger-soft font-medium' : undefined)} />
            ) : (
              results && (
                <EmptyState icon={<CircleCheck />} title={results.some((r) => r.error) ? 'Some rules need attention' : 'Every row passes'}>
                  {results.some((r) => r.error) ? 'Fix the rules marked in red, then the rows will be checked.' : `All ${formatNumber(ds.rows.length)} rows follow your rules.`}
                </EmptyState>
              )
            )}
          </Pane>
        </div>
      )}
    </ToolLayout>
  )
}
