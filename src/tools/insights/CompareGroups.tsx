import { useMemo, useState, type ReactNode } from 'react'
import { Scale } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { Field, Input, Segmented, Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Dataset } from '@/lib/data/types'
import { formatNumber, pluralize } from '@/lib/format'
import { ColumnSelect, OptionGroup } from '../analysis/common'
import { useAsyncCompute } from '../sheet/hooks'
import { testExample } from './insightSamples'
import { chance, num, pct, signed } from './say'
import { Answer, Meter, MiniTable, Studio, WithData } from './shell'
import { compareGroups, compareRates, sampleSize, type Difference } from './significance'
import { guessColumns } from './when'

type Mode = 'counts' | 'file' | 'plan'

export default function CompareGroups() {
  const [mode, setMode] = useToolState<Mode>('mode', 'counts')
  return (
    <ToolLayout>
      <Toolbar><Segmented<Mode> label="What do you have" size="md" value={mode} onChange={setMode} options={[{ value: 'counts', label: 'I have the counts' }, { value: 'file', label: 'I have a file' }, { value: 'plan', label: 'Plan a test' }]} /></Toolbar>
      {mode === 'counts' ? <Counts /> : mode === 'plan' ? <Plan /> : (
        <WithData hint="Open a file with one row for each person or order, a column for the group, and a column for the result." example={testExample}>
          {(ds, picker) => <FromFile ds={ds} picker={picker} />}
        </WithData>
      )}
    </ToolLayout>
  )
}

const real = (d: Difference) => d.p < 0.05
/** Percentage points when comparing rates, plain numbers when comparing averages. */
const range = (d: Difference, rate: boolean) => `${signed(d.low, rate ? (x) => points(x).replace(' points', '') : num)} and ${signed(d.high, rate ? points : num)}`
const points = (x: number) => `${Number((x * 100).toFixed(2))} points`

function verdict(a: string, b: string, d: Difference): string {
  if (!real(d)) return `There is no clear difference between ${a} and ${b} yet.`
  return `${b} is ${d.diff > 0 ? 'higher' : 'lower'} than ${a}, and it is unlikely to be chance.`
}
const explain = (d: Difference, rate: boolean) => `If there were no real difference, a gap this big would show up ${chance(d.p)} of the time. The real gap is probably between ${range(d, rate)}.`

function Counts() {
  const [v, setV] = useToolState('counts', { n1: '1000', x1: '100', n2: '1000', x2: '130' })
  const [n1, x1, n2, x2] = [v.n1, v.x1, v.n2, v.x2].map((s) => (s.trim() ? Number(s) : NaN))
  const whole = [n1, x1, n2, x2].every((n) => Number.isInteger(n) && n >= 0)
  const problem = !whole ? 'Fill in all four boxes with whole numbers.' : !n1 || !n2 ? 'Each group needs at least one visitor.' : x1 > n1 || x2 > n2 ? 'There can’t be more successes than people.' : null
  const d = problem ? null : compareRates(x1, n1, x2, n2)
  const few = !problem && Math.min(x1, n1 - x1, x2, n2 - x2) < 5
  const box = (key: keyof typeof v, label: string) => <Field label={label}>{(p) => <Input {...p} inputMode="numeric" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value.replace(/[^\d]/g, '') })} className="font-mono" />}</Field>
  const most = d ? Math.max(x1 / n1, x2 / n2) || 1 : 1
  return (
    <div className="grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      <Pane title="Your numbers" fill={false} bodyClassName="space-y-5 p-4">
        {(['A', 'B'] as const).map((g, i) => (
          <fieldset key={g} className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-[13px] font-semibold">Group {g}</legend>
            {box(i ? 'n2' : 'n1', `People in ${g}`)}
            {box(i ? 'x2' : 'x1', `Successes in ${g}`)}
          </fieldset>
        ))}
        <p className="text-xs text-fg-muted">A success is whatever you count: a purchase, a sign-up or a click.</p>
      </Pane>
      <Pane title="Result" fill={false} footer={few && 'One of the groups has fewer than 5 successes or misses, so treat this as a rough guide.'}>
        {d ? (
          <>
            <Answer detail={explain(d, true)}>{verdict('A', 'B', d)}</Answer>
            <MiniTable label="Rates" left={2} head={['Group', '', 'Rate', 'Successes', 'People']} rows={[['A', x1, n1], ['B', x2, n2]].map(([g, x, n]) => ({ key: String(g), cells: [g, <Meter key="m" share={Number(x) / Number(n) / most} className="max-w-64" />, pct(Number(x) / Number(n), 2), formatNumber(Number(x)), formatNumber(Number(n))] }))} />
            {x1 > 0 && <p className="px-4 py-3 text-[13px] text-fg-muted">B’s rate is {pct(Math.abs((x2 / n2) / (x1 / n1) - 1))} {d.diff >= 0 ? 'higher' : 'lower'} than A’s.</p>}
          </>
        ) : (
          <EmptyState icon={<Scale />} title={problem} />
        )}
      </Pane>
    </div>
  )
}

function Plan() {
  const [v, setV] = useToolState('plan', { base: '5', lift: '10', perDay: '' })
  const [base, lift, perDay] = [Number(v.base) / 100, Number(v.lift) / 100, Number(v.perDay)]
  const n = sampleSize(base, lift)
  const box = (key: keyof typeof v, label: string, hint: string) => <Field label={label} hint={hint}>{(p) => <Input {...p} inputMode="decimal" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value.replace(/[^\d.]/g, '') })} className="font-mono" />}</Field>
  return (
    <div className="grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      <Pane title="Your test" fill={false} bodyClassName="space-y-4 p-4">
        {box('base', 'Success rate now (%)', 'For example, 5 if 5 in 100 visitors buy.')}
        {box('lift', 'Smallest improvement worth finding (%)', '10 means going from 5% to 5.5%.')}
        {box('perDay', 'People per day, in total (optional)', 'To work out how long the test takes.')}
      </Pane>
      <Pane title="How many people you need" fill={false}>
        {n ? (
          <>
            <Answer detail={perDay > 0 ? `With ${formatNumber(perDay)} people a day in total, that takes about ${pluralize(Math.ceil((2 * n) / perDay), 'day')}.` : undefined}>You need about {formatNumber(n)} people in each group, {formatNumber(2 * n)} in total.</Answer>
            <p className="px-4 py-3 text-[13px] text-fg-muted">With that many, a real change from {pct(base, 2)} to {pct(base * (1 + lift), 2)} is found 8 times in 10. Decide the number before you start, and don’t stop early because the result looks good: that makes false wins much more likely.</p>
          </>
        ) : (
          <EmptyState icon={<Scale />} title="Fill in the rate and the improvement">Both rates must be between 0 and 100%.</EmptyState>
        )}
      </Pane>
    </div>
  )
}

function FromFile({ ds, picker }: { ds: Dataset; picker: ReactNode }) {
  const guess = useMemo(() => guessColumns(ds), [ds])
  const [group, setGroup] = useState<number | null>(() => guess.groups.find((i) => /variant|group|version|test|arm|cohort/i.test(ds.columns[i])) ?? guess.groups[0] ?? null)
  const [outcome, setOutcome] = useState<number | null>(() => guess.groups.find((i) => i !== group && new Set(ds.rows.slice(0, 2000).map((r) => r[i])).size === 2 && /bought|buy|paid|convert|success|sign|click|won|churn|return/i.test(ds.columns[i])) ?? guess.numbers[0] ?? null)
  const numeric = outcome !== null && /number|integer/.test(guess.types[outcome])
  const answers = useMemo(() => (outcome === null || numeric ? [] : [...new Set(ds.rows.map((r) => r[outcome] ?? null).filter((v) => !isEmpty(v)).map(cellText))].slice(0, 100)), [ds, outcome, numeric])
  const [chosen, setChosen] = useState<string | null>(null)
  const [baseline, setBaseline] = useState<string | null>(null)
  const success = numeric ? null : ((chosen !== null && answers.includes(chosen) ? chosen : answers.find((a) => /^(yes|true|y|1|paid|won)$/i.test(a))) ?? answers[0] ?? null)
  const ready = group !== null && outcome !== null && group !== outcome && (numeric || success !== null)
  const { value: r, busy, error } = useAsyncCompute(() => ({ ...compareGroups(ds, { group: group!, outcome: outcome!, success, baseline }), rate: !numeric }), [ds, group, outcome, success, baseline, numeric], ready)
  const base = r?.groups[0]
  const best = r?.groups.filter((g) => g.versus).sort((a, b) => a.versus!.p - b.versus!.p)[0]
  const most = r ? Math.max(...r.groups.map((g) => Math.abs(g.mean))) || 1 : 1
  const show = (x: number) => (r?.rate ? pct(x, 2) : num(x))
  return (
    <Studio
      picker={picker} title="Result" busy={busy} error={error}
      options={
        <>
          <OptionGroup label="Groups"><ColumnSelect label="Groups" columns={ds.columns} value={group} onChange={(g) => { setGroup(g); setBaseline(null) }} /></OptionGroup>
          <OptionGroup label="Result to compare"><ColumnSelect label="Result to compare" columns={ds.columns} value={outcome} onChange={setOutcome} /></OptionGroup>
          {!numeric && answers.length > 0 && (
            <OptionGroup label="Counts as a success">
              <Select aria-label="Counts as a success" value={success ?? ''} onChange={(e) => setChosen(e.target.value)} className="h-8 text-[13px]">{answers.map((a) => <option key={a}>{a}</option>)}</Select>
            </OptionGroup>
          )}
          {r && r.groups.length > 1 && (
            <OptionGroup label="Compare with">
              <Select aria-label="Compare with" value={base!.name} onChange={(e) => setBaseline(e.target.value)} className="h-8 text-[13px]">{r.groups.map((g) => g.name).sort().map((g) => <option key={g}>{g}</option>)}</Select>
            </OptionGroup>
          )}
        </>
      }
      notes={r ? [
        'This assumes each row is a different person or order. If the same person appears many times, the result will look surer than it is.',
        r.groups.length > 2 && 'Comparing several groups at once makes a lucky result more likely, so the chances here are adjusted for that (Holm’s method).',
        r.skipped > 0 && `${pluralize(r.skipped, 'row')} had no group or result.`,
        (r.rate ? r.groups.some((g) => Math.min(g.hits, g.n - g.hits) < 5) : r.groups.some((g) => g.n < 30)) && 'At least one group is small, so treat this as a rough guide.',
      ] : []}
    >
      {r && base ? (
        <>
          <Answer detail={best?.versus && explain(best.versus, r.rate)}>{best?.versus ? verdict(base.name, best.name, best.versus) : 'There is only one group with enough rows, so there is nothing to compare it with.'}</Answer>
          <MiniTable
            label="Groups" left={2} minWidth={680} head={['Group', '', r.rate ? 'Rate' : 'Average', 'Rows', 'Difference', 'Chance of seeing this by luck']}
            rows={r.groups.map((g) => ({
              key: g.name,
              cells: [g.name, <Meter key="m" share={Math.abs(g.mean) / most} className="min-w-8" />, show(g.mean), formatNumber(g.n), g.versus ? signed(g.versus.diff, r.rate ? points : num) : 'Compared with this', g.versus ? <span key="p" className={real(g.versus) ? 'font-semibold' : undefined}>{chance(g.versus.p)}</span> : ''],
            }))}
          />
        </>
      ) : (
        !busy && <EmptyState icon={<Scale />} title="Choose the groups and the result">They must be two different columns.</EmptyState>
      )}
    </Studio>
  )
}
