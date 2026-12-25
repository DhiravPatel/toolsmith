import { useMemo, useState } from 'react'
import { AlertCircle, CircleCheck, CopyCheck, FlaskConical } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { EmptyState, Notice, Spinner } from '@/components/ui/misc'
import { useDatasets } from '@/store/datasets'
import { cellText, isEmpty } from '@/lib/data/infer'
import { formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Dataset, Table } from '@/lib/data/types'
import { FieldChips, NoDataset, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { useDatasetChoice } from '../analysis/theme'
import { useAsyncCompute } from './hooks'
import { fuzzyGroups, keepBest } from './fuzzy'

const EXAMPLE: Table = {
  name: 'customers',
  columns: ['name', 'company', 'city', 'phone'],
  rows: [
    ['Jon Smith', 'Acme Inc.', 'London', null], ['John Smith', 'ACME, Inc', 'London', '+44 20 7946 0958'], ['Priya Raman', 'Northwind', 'Mumbai', '+91 22 5550 1234'],
    ['Garcia, Sofia', 'Contoso', 'Madrid', '+34 91 555 0101'], ['Sofía García', 'Contoso Ltd', 'Madrid', null], ['Omar Haddad', 'Fabrikam', 'Amman', '+962 6 555 0110'],
    ['Katherine Johnson', 'Orbital Labs', 'Hampton', null], ['Catherine Johnson', 'Orbital Labs', 'Hampton', '+1 757 555 0144'], ['Kenji Sato', 'Hikari', 'Osaka', '+81 6 5550 0199'],
  ],
}
const SHOWN = 200

export default function FuzzyDuplicates() {
  const [ds, choose] = useDatasetChoice()
  const add = useDatasets((s) => s.add)
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a list of customers, companies or products to find entries that are nearly the same. Files never leave your browser." />
        <Button className="self-center" variant="ghost" icon={<FlaskConical aria-hidden />} onClick={() => add(EXAMPLE, 'Example')}>
          Try an example with near-duplicates
        </Button>
      </ToolLayout>
    )
  return <Finder key={ds.id} ds={ds} choose={choose} />
}

function guess(ds: Dataset): number[] {
  const i = ds.columns.findIndex((c) => /(^|_|\b)(full_?name|name|company|title|customer|address|email)(_|\b|$)/i.test(c))
  return i >= 0 ? [i] : []
}

function Finder({ ds, choose }: { ds: Dataset; choose: (id: string) => void }) {
  const [cols, setCols] = useState(() => guess(ds))
  const [min, setMin] = useState(0.7)
  const [skip, setSkip] = useState<Set<number>>(new Set())
  const { value: groups, busy, error } = useAsyncCompute(async (cancelled) => {
    const g = await fuzzyGroups(ds, cols, min, cancelled)
    setSkip(new Set())
    return g
  }, [ds, cols, min], cols.length > 0)
  const cleaned = useMemo(() => (groups ? keepBest(ds, groups, skip) : null), [ds, groups, skip])
  const removed = cleaned ? ds.rows.length - cleaned.rows.length : 0
  // The compared columns first, so the differences are easy to see.
  const order = [...cols, ...ds.columns.map((_, i) => i).filter((i) => !cols.includes(i))]

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
      </Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-13rem)] lg:min-h-[520px] lg:flex-none lg:grid-cols-[290px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Pane title="Options" fill={false} bodyClassName="space-y-4 p-4">
          <OptionGroup label="Compare these columns">
            <FieldChips label="Columns to compare" columns={ds.columns} value={cols} onChange={setCols} />
          </OptionGroup>
          <Field label="How alike" hint="Capitals, accents, punctuation and word order never matter.">
            {(p) => (
              <Select {...p} value={min} onChange={(e) => setMin(Number(e.target.value))}>
                <option value={1}>Same words exactly</option>
                <option value={0.85}>Very alike</option>
                <option value={0.7}>Alike, a typo or two</option>
                <option value={0.55}>Loosely alike</option>
              </Select>
            )}
          </Field>
          {groups && groups.length > 0 && (
            <p className="text-[13px] text-fg-muted">
              Removing them takes out {pluralize(removed, 'row')} and leaves {formatNumber(cleaned!.rows.length)}. The most complete row in each group is kept.
            </p>
          )}
        </Pane>
        <Pane
          title="Near-duplicates"
          meta={busy ? <Spinner className="size-3.5" /> : groups && <span>{pluralize(groups.length, 'group')}</span>}
          fill={false}
          className="min-h-[420px]"
          actions={
            cleaned && removed > 0 && (
              <>
                <SaveDatasetButton table={() => cleaned} source="Near-duplicates removed" label="Save without them" />
                <ExportMenu table={cleaned} />
              </>
            )
          }
        >
          {!cols.length ? (
            <EmptyState icon={<CopyCheck />} title="Choose what to compare">
              Pick a column such as a name or company. Add a second one, such as city, to be stricter.
            </EmptyState>
          ) : (
            groups &&
            (groups.length ? (
              <ul className="divide-y divide-line">
                {groups.slice(0, SHOWN).map((g, gi) => {
                  const off = skip.has(gi)
                  const kept = off ? -1 : g.rows.reduce((a, b) => (ds.rows[b].filter((v) => !isEmpty(v)).length > ds.rows[a].filter((v) => !isEmpty(v)).length ? b : a))
                  return (
                    <li key={gi} className="px-4 py-3">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <span className="text-fg-muted">
                          {pluralize(g.rows.length, 'row')}, {g.score === 1 ? 'same words' : `at least ${Math.floor(g.score * 100)}% alike`}
                        </span>
                        <Button size="xs" variant="ghost" onClick={() => setSkip((s) => { const n = new Set(s); if (!n.delete(gi)) n.add(gi); return n })}>
                          {off ? 'Remove duplicates here' : 'These are different, keep all'}
                        </Button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[13px]">
                          <thead>
                            <tr className="border-b border-line-strong text-left text-xs text-fg-muted">
                              <th className="w-14 py-1 pr-3 font-medium">Row</th>
                              {order.slice(0, 7).map((c) => (
                                <th key={c} className="py-1 pr-4 font-medium whitespace-nowrap">
                                  {ds.columns[c]}
                                </th>
                              ))}
                              <th className="w-16 py-1" />
                            </tr>
                          </thead>
                          <tbody>
                            {g.rows.slice(0, 50).map((r) => (
                              <tr key={r} className={cn('border-b border-line last:border-0', !off && r !== kept && 'text-fg-subtle')}>
                                <td className="py-1 pr-3 tabular-nums">{r + 1}</td>
                                {order.slice(0, 7).map((c) => (
                                  <td key={c} className={cn('max-w-56 truncate py-1 pr-4', cols.includes(c) && 'font-medium')}>
                                    {cellText(ds.rows[r][c] ?? null)}
                                  </td>
                                ))}
                                <td className={cn('py-1 text-right text-xs', off || r === kept ? 'text-success' : 'text-danger')}>{off || r === kept ? 'Keep' : 'Remove'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </li>
                  )
                })}
                {groups.length > SHOWN && <li className="px-4 py-3 text-[13px] text-fg-muted">Showing the first {SHOWN} of {formatNumber(groups.length)} groups. Saving and exporting use them all.</li>}
              </ul>
            ) : (
              <EmptyState icon={<CircleCheck />} title="No near-duplicates found">
                Try “Loosely alike”, or compare a different column.
              </EmptyState>
            ))
          )}
        </Pane>
      </div>
    </ToolLayout>
  )
}
