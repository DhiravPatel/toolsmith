import { useId, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Filter, Plus, Replace, Trash2, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Checkbox, Input, Segmented, Select } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { cellText } from '@/lib/data/infer'
import { formatNumber } from '@/lib/format'
import type { Cell, Table } from '@/lib/data/types'
import { useAsyncCompute, useColumnChoice } from './hooks'
import { detectDateOrder, parseDateToIso, parseNumberLoose, type DayOrder } from './normalize'
import {
  FILTER_OPS,
  addComputedColumn,
  changeType,
  countMatches,
  deleteColumns,
  fillEmpty,
  findReplace,
  keepMatching,
  newCondition,
  mergeColumns,
  moveColumn,
  normalizeNumbers,
  removeDuplicates,
  removeEmptyColumns,
  removeEmptyRows,
  renameColumn,
  sortTable,
  splitColumn,
  standardizeDates,
  transformText,
  type ArithOp,
  type FillMode,
  type FilterCondition,
  type FilterOp,
  type FilterSpec,
  type OpResult,
  type SortKey,
  type TargetType,
  type TextTransform,
} from './ops'
import { ColumnChecklist, ColumnSelect, MiniLabel, Section } from './shared'

export type Apply = (label: string, fn: (t: Table) => OpResult) => Promise<void>

interface PanelProps {
  table: Table
  selected: number | null
  apply: Apply
  busy: boolean
}

/* ------------------------------------------------------------------ */
/* Filter                                                             */
/* ------------------------------------------------------------------ */

export function FilterPanel({ table, selected, apply, busy, filter, setFilter, visible, error }: PanelProps & { filter: FilterSpec; setFilter: (f: FilterSpec) => void; visible: number; error: string | null }) {
  const update = (id: string, patch: Partial<FilterCondition>) => setFilter({ ...filter, conditions: filter.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
  const add = () => setFilter({ ...filter, conditions: [...filter.conditions, newCondition(table.columns[selected ?? 0] ?? '')] })
  const remove = (id: string) => setFilter({ ...filter, conditions: filter.conditions.filter((c) => c.id !== id) })
  const active = filter.conditions.length > 0
  return (
    <>
      <Section title="Conditions" aside={active && <Badge tone="accent">{formatNumber(visible)} match</Badge>}>
        {filter.conditions.length > 1 && (
          <Segmented<'and' | 'or'>
            label="Combine conditions with"
            value={filter.logic}
            onChange={(logic) => setFilter({ ...filter, logic })}
            options={[
              { value: 'and', label: 'Match all (AND)' },
              { value: 'or', label: 'Match any (OR)' },
            ]}
          />
        )}
        {filter.conditions.map((c, i) => (
          <ConditionRow key={c.id} index={i} cond={c} columns={table.columns} onChange={(p) => update(c.id, p)} onRemove={() => remove(c.id)} />
        ))}
        {!active && <p className="text-[13px] text-fg-muted">Add conditions to filter the rows shown. The view updates as you type; your data is unchanged until you keep only matching rows.</p>}
        <Button size="sm" variant="secondary" icon={<Plus aria-hidden />} onClick={add} className="w-full">
          Add condition
        </Button>
        <Checkbox label="Match case" checked={filter.matchCase} onChange={(e) => setFilter({ ...filter, matchCase: e.target.checked })} />
        {error && <Notice tone="danger">{error}</Notice>}
      </Section>
      {active && (
        <Section title="Apply">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={<Filter aria-hidden />}
              disabled={busy || Boolean(error)}
              onClick={async () => {
                await apply('Keep matching rows', (t) => keepMatching(t, filter))
                setFilter({ ...filter, conditions: [] })
              }}
            >
              Keep only matching rows
            </Button>
            <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={() => setFilter({ ...filter, conditions: [] })}>
              Clear filter
            </Button>
          </div>
        </Section>
      )}
    </>
  )
}

function ConditionRow({ cond, columns, onChange, onRemove, index }: { cond: FilterCondition; columns: string[]; onChange: (p: Partial<FilterCondition>) => void; onRemove: () => void; index: number }) {
  const arity = FILTER_OPS.find((o) => o.value === cond.op)?.arity ?? 1
  const missing = !columns.includes(cond.column)
  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-surface-2/40 p-2">
      <div className="flex items-center gap-1.5">
        <Select aria-label={`Condition ${index + 1} column`} value={missing ? '' : cond.column} onChange={(e) => onChange({ column: e.target.value })} className="h-8 min-w-0 flex-1 text-[13px]">
          {missing && <option value="">(missing column)</option>}
          {columns.map((c, i) => (
            <option key={`${c}-${i}`} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <IconButton size="xs" label={`Remove condition ${index + 1}`} onClick={onRemove}>
          <Trash2 aria-hidden />
        </IconButton>
      </div>
      <Select aria-label={`Condition ${index + 1} operator`} value={cond.op} onChange={(e) => onChange({ op: e.target.value as FilterOp })} className="h-8 text-[13px]">
        {FILTER_OPS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {arity >= 1 && (
        <div className="flex items-center gap-1.5">
          <Input
            aria-label={`Condition ${index + 1} value`}
            value={cond.value}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder={cond.op === 'regex' ? 'e.g. ^A.*@example\\.com$' : arity === 2 ? 'From' : 'Value'}
            className={`h-8 text-[13px] ${cond.op === 'regex' ? 'font-mono' : ''}`}
          />
          {arity === 2 && (
            <>
              <span className="text-xs text-fg-subtle">and</span>
              <Input aria-label={`Condition ${index + 1} upper value`} value={cond.value2 ?? ''} onChange={(e) => onChange({ value2: e.target.value })} placeholder="To" className="h-8 text-[13px]" />
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Sort                                                               */
/* ------------------------------------------------------------------ */

export function SortPanel({ table, selected, apply, busy, sort, setSort }: PanelProps & { sort: SortKey[]; setSort: (s: SortKey[]) => void }) {
  const used = new Set(sort.map((k) => k.column))
  const add = () => {
    const prefer = selected !== null ? table.columns[selected] : undefined
    const column = prefer && !used.has(prefer) ? prefer : (table.columns.find((c) => !used.has(c)) ?? table.columns[0])
    setSort([...sort, { column, dir: 'asc' }])
  }
  const move = (i: number, d: number) => {
    const next = sort.slice()
    const [k] = next.splice(i, 1)
    next.splice(i + d, 0, k)
    setSort(next)
  }
  return (
    <>
      <Section title="Sort by">
        {sort.map((k, i) => (
          <div key={`${k.column}-${i}`} className="space-y-1.5 rounded-lg border border-line bg-surface-2/40 p-2">
            <div className="flex items-center gap-1">
              <span className="w-10 shrink-0 text-[11px] font-medium text-fg-subtle">{i === 0 ? 'Sort' : 'Then'}</span>
              <Select aria-label={`Sort level ${i + 1} column`} value={k.column} onChange={(e) => setSort(sort.map((s, j) => (j === i ? { ...s, column: e.target.value } : s)))} className="h-8 min-w-0 flex-1 text-[13px]">
                {table.columns.map((c, ci) => (
                  <option key={`${c}-${ci}`} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-1">
              <Segmented<'asc' | 'desc'>
                label={`Sort level ${i + 1} direction`}
                value={k.dir}
                onChange={(dir) => setSort(sort.map((s, j) => (j === i ? { ...s, dir } : s)))}
                options={[
                  { value: 'asc', label: 'Ascending' },
                  { value: 'desc', label: 'Descending' },
                ]}
              />
              <span className="flex-1" />
              <IconButton size="xs" label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp aria-hidden />
              </IconButton>
              <IconButton size="xs" label="Move down" disabled={i === sort.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown aria-hidden />
              </IconButton>
              <IconButton size="xs" label="Remove sort level" onClick={() => setSort(sort.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </IconButton>
            </div>
          </div>
        ))}
        {!sort.length && <p className="text-[13px] text-fg-muted">Sort by one or more columns. Empty cells always go last. You can also sort from a column header.</p>}
        <Button size="sm" icon={<Plus aria-hidden />} onClick={add} className="w-full" disabled={!table.columns.length}>
          {sort.length ? 'Add another level' : 'Add sort column'}
        </Button>
      </Section>
      {sort.length > 0 && (
        <Section title="Apply">
          <p className="text-[13px] text-fg-muted">The grid shows the sorted order. Apply it to reorder the rows themselves (affects exports of the full table and undo).</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={async () => {
                await apply('Sort rows', (t) => sortTable(t, sort))
                setSort([])
              }}
            >
              Apply sort to rows
            </Button>
            <Button size="sm" variant="ghost" icon={<X aria-hidden />} onClick={() => setSort([])}>
              Clear sort
            </Button>
          </div>
        </Section>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Duplicates                                                         */
/* ------------------------------------------------------------------ */

export function DedupePanel({ table, selected, apply, busy }: PanelProps) {
  const [scope, setScope] = useState<'all' | 'some'>(selected !== null ? 'some' : 'all')
  const [cols, setCols] = useState<number[]>(selected !== null ? [selected] : [])
  const [keep, setKeep] = useState<'first' | 'last'>('first')
  const [ignoreCase, setIgnoreCase] = useState(false)
  const [trim, setTrim] = useState(true)
  const valid = cols.filter((c) => c < table.columns.length)
  return (
    <Section title="Remove duplicate rows">
      <Segmented<'all' | 'some'>
        label="Compare"
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: 'All columns' },
          { value: 'some', label: 'Selected columns' },
        ]}
      />
      {scope === 'some' && <ColumnChecklist label="Columns to compare" columns={table.columns} value={valid} onChange={setCols} />}
      <div className="space-y-1">
        <MiniLabel>When duplicates are found</MiniLabel>
        <Segmented<'first' | 'last'>
          label="Keep"
          value={keep}
          onChange={setKeep}
          options={[
            { value: 'first', label: 'Keep first' },
            { value: 'last', label: 'Keep last' },
          ]}
        />
      </div>
      <Checkbox label="Ignore case" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
      <Checkbox label="Ignore leading/trailing spaces" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
      <Button
        size="sm"
        variant="primary"
        className="w-full"
        disabled={busy || (scope === 'some' && !valid.length)}
        onClick={() => apply('Remove duplicates', (t) => removeDuplicates(t, { columns: scope === 'some' ? valid : undefined, keep, ignoreCase, trim }))}
      >
        Remove duplicates
      </Button>
    </Section>
  )
}

/* ------------------------------------------------------------------ */
/* Find & replace                                                     */
/* ------------------------------------------------------------------ */

export function FindPanel({ table, selected, apply, busy }: PanelProps) {
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [col, setCol] = useColumnChoice(selected, table.columns.length, -1)
  const [matchCase, setMatchCase] = useState(false)
  const [wholeCell, setWholeCell] = useState(false)
  const [regex, setRegex] = useState(false)
  const opts = { find, replace, column: col < 0 ? null : col, matchCase, wholeCell, regex }
  const dFind = useDebounced(find, 250)
  const preview = useAsyncCompute(() => countMatches(table, { ...opts, find: dFind }), [table, dFind, opts.column, matchCase, wholeCell, regex], Boolean(dFind))
  const id = useId()
  return (
    <Section title="Find & replace">
      <div className="space-y-1">
        <MiniLabel htmlFor={`${id}-f`}>Find</MiniLabel>
        <Input id={`${id}-f`} value={find} onChange={(e) => setFind(e.target.value)} placeholder={regex ? 'Regular expression' : 'Text to find'} className={`h-8 text-[13px] ${regex ? 'font-mono' : ''}`} />
      </div>
      <div className="space-y-1">
        <MiniLabel htmlFor={`${id}-r`}>Replace with</MiniLabel>
        <Input id={`${id}-r`} value={replace} onChange={(e) => setReplace(e.target.value)} placeholder={regex ? 'Use $1, $2 for groups' : 'Leave empty to delete'} className="h-8 text-[13px]" />
      </div>
      <div className="space-y-1">
        <MiniLabel>Look in</MiniLabel>
        <ColumnSelect label="Column to search" columns={table.columns} value={col} onChange={setCol} allLabel="All columns" />
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <Checkbox label="Match case" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />
        <Checkbox label="Match entire cell" checked={wholeCell} onChange={(e) => setWholeCell(e.target.checked)} />
        <Checkbox label="Regular expression" checked={regex} onChange={(e) => setRegex(e.target.checked)} />
      </div>
      {find && (
        <p className="text-[13px] text-fg-muted" aria-live="polite">
          {preview.error ? (
            <span className="text-danger">{preview.error}</span>
          ) : preview.busy || !preview.value ? (
            'Counting…'
          ) : (
            <>
              <strong className="text-fg">{formatNumber(preview.value.matches)}</strong> match{preview.value.matches === 1 ? '' : 'es'} in <strong className="text-fg">{formatNumber(preview.value.cells)}</strong> cell{preview.value.cells === 1 ? '' : 's'}
            </>
          )}
        </p>
      )}
      <Button size="sm" variant="primary" className="w-full" icon={<Replace aria-hidden />} disabled={busy || !find || Boolean(preview.error) || preview.value?.cells === 0} onClick={() => apply('Replace all', (t) => findReplace(t, opts))}>
        Replace all
      </Button>
    </Section>
  )
}

/* ------------------------------------------------------------------ */
/* Columns                                                            */
/* ------------------------------------------------------------------ */

export function ColumnsPanel({ table, selected, apply, busy, onRenamed, onSelect }: PanelProps & { onRenamed: (from: string, to: string) => void; onSelect: (col: number | null) => void }) {
  const [col, setCol] = useColumnChoice(selected, table.columns.length)
  const name = table.columns[col] ?? ''
  const [rename, setRename] = useState('')
  const [type, setType] = useState<TargetType>('number')
  const [order, setOrder] = useState<DayOrder>('dmy')
  const [delim, setDelim] = useState(',')
  const [parts, setParts] = useState(0)
  const [dropOriginal, setDropOriginal] = useState(false)
  const [mergeCols, setMergeCols] = useState<number[]>([])
  const [sep, setSep] = useState(' ')
  const [mergeName, setMergeName] = useState('')
  const [dropMerged, setDropMerged] = useState(false)
  const id = useId()
  if (!table.columns.length) return <Section title="Columns">This table has no columns.</Section>
  return (
    <>
      <Section title="Column">
        <ColumnSelect label="Column to edit" columns={table.columns} value={col} onChange={(v) => { setCol(v); onSelect(v) }} />
        <div className="flex flex-wrap gap-1.5">
          <Button size="xs" icon={<ArrowLeft aria-hidden />} disabled={busy || col === 0} onClick={async () => { await apply('Move column', (t) => moveColumn(t, col, -1)); onSelect(col - 1) }}>
            Move left
          </Button>
          <Button size="xs" icon={<ArrowRight aria-hidden />} disabled={busy || col >= table.columns.length - 1} onClick={async () => { await apply('Move column', (t) => moveColumn(t, col, 1)); onSelect(col + 1) }}>
            Move right
          </Button>
          <Button size="xs" variant="ghost" className="text-danger" icon={<Trash2 aria-hidden />} disabled={busy} onClick={async () => { await apply(`Delete “${name}”`, (t) => deleteColumns(t, [col])); onSelect(null) }}>
            Delete
          </Button>
        </div>
        <form
          className="flex gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault()
            const to = rename.trim()
            if (!to || to === name) return
            await apply('Rename column', (t) => renameColumn(t, col, to))
            onRenamed(name, to)
            setRename('')
          }}
        >
          <Input aria-label="New column name" value={rename} onChange={(e) => setRename(e.target.value)} placeholder={`Rename “${name}”…`} className="h-8 text-[13px]" />
          <Button size="sm" type="submit" disabled={busy || !rename.trim()}>
            Rename
          </Button>
        </form>
      </Section>

      <Section title="Change type">
        <Segmented<TargetType>
          label="Convert to"
          value={type}
          onChange={setType}
          options={[
            { value: 'number', label: 'Number' },
            { value: 'text', label: 'Text' },
            { value: 'date', label: 'Date (ISO)' },
          ]}
        />
        {type === 'date' && <OrderPicker value={order} onChange={setOrder} />}
        <p className="text-xs text-fg-subtle">Values that can’t be converted are left as they are.</p>
        <Button size="sm" disabled={busy} onClick={() => apply(`Convert “${name}”`, (t) => changeType(t, col, type, order))}>
          Convert “{name}”
        </Button>
      </Section>

      <Section title="Split column">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <MiniLabel htmlFor={`${id}-d`}>Delimiter</MiniLabel>
            <Input id={`${id}-d`} value={delim} onChange={(e) => setDelim(e.target.value)} className="h-8 font-mono text-[13px]" placeholder="," />
          </div>
          <div className="space-y-1">
            <MiniLabel htmlFor={`${id}-n`}>Columns (0 = auto)</MiniLabel>
            <Input id={`${id}-n`} type="number" min={0} max={50} value={parts} onChange={(e) => setParts(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} className="h-8 text-[13px]" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            [',', 'Comma'],
            [' ', 'Space'],
            [';', 'Semicolon'],
            ['-', 'Dash'],
            ['|', 'Pipe'],
            ['@', '@'],
          ].map(([d, l]) => (
            <button key={l} type="button" onClick={() => setDelim(d)} className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-fg-muted hover:bg-surface-2 hover:text-fg">
              {l}
            </button>
          ))}
        </div>
        <Checkbox label="Remove the original column" checked={dropOriginal} onChange={(e) => setDropOriginal(e.target.checked)} />
        <Button size="sm" disabled={busy || !delim} onClick={() => apply(`Split “${name}”`, (t) => splitColumn(t, col, delim, parts, dropOriginal))}>
          Split “{name}”
        </Button>
      </Section>

      <Section title="Merge columns">
        <ColumnChecklist label="Columns to merge" columns={table.columns} value={mergeCols.filter((c) => c < table.columns.length)} onChange={setMergeCols} />
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <MiniLabel htmlFor={`${id}-s`}>Separator</MiniLabel>
            <Input id={`${id}-s`} value={sep} onChange={(e) => setSep(e.target.value)} className="h-8 font-mono text-[13px]" />
          </div>
          <div className="space-y-1">
            <MiniLabel htmlFor={`${id}-mn`}>New column</MiniLabel>
            <Input id={`${id}-mn`} value={mergeName} onChange={(e) => setMergeName(e.target.value)} placeholder="merged" className="h-8 text-[13px]" />
          </div>
        </div>
        <Checkbox label="Remove the merged columns" checked={dropMerged} onChange={(e) => setDropMerged(e.target.checked)} />
        <Button size="sm" disabled={busy || mergeCols.length < 2} onClick={async () => { await apply('Merge columns', (t) => mergeColumns(t, mergeCols, sep, mergeName.trim(), { removeOriginals: dropMerged })); setMergeCols([]) }}>
          Merge {mergeCols.length >= 2 ? `${mergeCols.length} columns` : 'columns'}
        </Button>
      </Section>

      <ComputedColumn table={table} col={col} apply={apply} busy={busy} />
    </>
  )
}

function OrderPicker({ value, onChange, suggestion }: { value: DayOrder; onChange: (v: DayOrder) => void; suggestion?: DayOrder | null }) {
  return (
    <div className="space-y-1">
      <MiniLabel>Ambiguous dates like 03/04/2024 are</MiniLabel>
      <Segmented<DayOrder>
        label="Ambiguous date order"
        value={value}
        onChange={onChange}
        options={[
          { value: 'dmy', label: <>Day first (DD/MM){suggestion === 'dmy' && <Check className="text-success" aria-label="suggested" />}</> },
          { value: 'mdy', label: <>Month first (MM/DD){suggestion === 'mdy' && <Check className="text-success" aria-label="suggested" />}</> },
        ]}
      />
    </div>
  )
}

type ComputedKind = 'template' | 'arith' | 'constant'

function ComputedColumn({ table, col, apply, busy }: { table: Table; col: number; apply: Apply; busy: boolean }) {
  const [kind, setKind] = useState<ComputedKind>('template')
  const [name, setName] = useState('')
  const [template, setTemplate] = useState('')
  const [left, setLeft] = useState(0)
  const [op, setOp] = useState<ArithOp>('+')
  const [rightKind, setRightKind] = useState<'column' | 'value'>('column')
  const [right, setRight] = useState(1)
  const [constant, setConstant] = useState('')
  const [constantArith, setConstantArith] = useState('1')
  const id = useId()
  const cols = table.columns
  const clamp = (i: number) => Math.min(Math.max(0, i), cols.length - 1)
  const constNum = Number(constantArith)
  const ready = kind === 'template' ? template.trim() !== '' : kind === 'arith' ? rightKind === 'column' || Number.isFinite(constNum) : true
  const run = () =>
    apply('Add column', (t) =>
      addComputedColumn(
        t,
        name.trim() || (kind === 'template' ? 'combined' : kind === 'arith' ? 'result' : 'constant'),
        kind === 'template'
          ? { kind, template }
          : kind === 'constant'
            ? { kind, value: constant }
            : { kind, left: { kind: 'column', col: clamp(left) }, op, right: rightKind === 'column' ? { kind: 'column', col: clamp(right) } : { kind: 'value', value: constNum } },
        col,
      ),
    )
  return (
    <Section title="Add computed column">
      <Segmented<ComputedKind>
        label="Formula type"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'template', label: 'Text template' },
          { value: 'arith', label: 'Arithmetic' },
          { value: 'constant', label: 'Constant' },
        ]}
      />
      <div className="space-y-1">
        <MiniLabel htmlFor={`${id}-n`}>New column name</MiniLabel>
        <Input id={`${id}-n`} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'template' ? 'full_name' : kind === 'arith' ? 'total' : 'source'} className="h-8 text-[13px]" />
      </div>
      {kind === 'template' && (
        <div className="space-y-1">
          <MiniLabel htmlFor={`${id}-t`}>Template</MiniLabel>
          <Input id={`${id}-t`} value={template} onChange={(e) => setTemplate(e.target.value)} placeholder={`{${cols[0] ?? 'first'}} {${cols[1] ?? 'last'}}`} className="h-8 font-mono text-[13px]" />
          <Select aria-label="Insert a column placeholder" value="" onChange={(e) => e.target.value && setTemplate((t) => `${t}{${e.target.value}}`)} className="h-8 text-[13px]">
            <option value="">Insert column…</option>
            {cols.map((c, i) => (
              <option key={`${c}-${i}`} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
      )}
      {kind === 'arith' && (
        <div className="space-y-1.5">
          <ColumnSelect label="Left operand" columns={cols} value={clamp(left)} onChange={setLeft} />
          <div className="flex items-center gap-1.5">
            <Select aria-label="Operator" value={op} onChange={(e) => setOp(e.target.value as ArithOp)} className="h-8 w-16 text-[13px]">
              <option value="+">+</option>
              <option value="-">−</option>
              <option value="*">×</option>
              <option value="/">÷</option>
            </Select>
            <Segmented<'column' | 'value'>
              label="Right operand type"
              value={rightKind}
              onChange={setRightKind}
              options={[
                { value: 'column', label: 'Column' },
                { value: 'value', label: 'Number' },
              ]}
            />
          </div>
          {rightKind === 'column' ? (
            <ColumnSelect label="Right operand" columns={cols} value={clamp(right)} onChange={setRight} />
          ) : (
            <Input aria-label="Right operand number" type="number" value={constantArith} onChange={(e) => setConstantArith(e.target.value)} className="h-8 text-[13px]" />
          )}
          <p className="text-xs text-fg-subtle">Messy numbers like “$1,200” are understood. Non-numeric cells give an empty result.</p>
        </div>
      )}
      {kind === 'constant' && <Input aria-label="Constant value" value={constant} onChange={(e) => setConstant(e.target.value)} placeholder="Value for every row" className="h-8 text-[13px]" />}
      <Button size="sm" variant="primary" icon={<Plus aria-hidden />} disabled={busy || !ready} onClick={run}>
        Add after “{cols[col]}”
      </Button>
    </Section>
  )
}

/* ------------------------------------------------------------------ */
/* Clean                                                              */
/* ------------------------------------------------------------------ */

const TEXT_OPS: { value: TextTransform; label: string }[] = [
  { value: 'trim', label: 'Trim spaces' },
  { value: 'collapse', label: 'Collapse spaces' },
  { value: 'upper', label: 'UPPER' },
  { value: 'lower', label: 'lower' },
  { value: 'title', label: 'Title Case' },
]

/** First few distinct non-empty values of a column, for previews. */
function sampleValues(rows: Cell[][], col: number, n = 4): Cell[] {
  const out: Cell[] = []
  const seen = new Set<string>()
  for (let i = 0; i < rows.length && out.length < n && i < 50_000; i++) {
    const v = rows[i][col] ?? null
    if (v === null || v === '') continue
    const k = cellText(v)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(v)
  }
  return out
}

function Preview({ items }: { items: { from: Cell; to: Cell | null }[] }) {
  if (!items.length) return null
  return (
    <ul className="space-y-0.5 rounded-lg border border-line bg-surface-2/50 p-2 font-mono text-[11.5px]">
      {items.map((it, i) => (
        <li key={i} className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-fg-muted">{cellText(it.from)}</span>
          <ArrowRight className="size-3 shrink-0 text-fg-subtle" aria-hidden />
          {it.to === null ? <span className="text-danger">unchanged</span> : <span className="truncate text-fg">{cellText(it.to)}</span>}
        </li>
      ))}
    </ul>
  )
}

export function CleanPanel({ table, selected, apply, busy }: PanelProps) {
  const [textCol, setTextCol] = useColumnChoice(selected, table.columns.length, -1)
  const [fillCol, setFillCol] = useColumnChoice(selected, table.columns.length)
  const [fillMode, setFillMode] = useState<FillMode>('value')
  const [fillValue, setFillValue] = useState('')
  const [dateCol, setDateCol] = useColumnChoice(selected, table.columns.length)
  const [numCol, setNumCol] = useColumnChoice(selected, table.columns.length)
  const [orderChoice, setOrderChoice] = useState<DayOrder | null>(null)

  const detection = useMemo(() => {
    if (!table.columns.length) return null
    function* values() {
      for (const r of table.rows) yield r[dateCol] ?? null
    }
    return detectDateOrder(values(), 50_000)
  }, [table, dateCol])
  const order: DayOrder = orderChoice ?? detection?.suggestion ?? 'dmy'
  const datePreview = useMemo(() => sampleValues(table.rows, dateCol).map((v) => ({ from: v, to: parseDateToIso(v, order) })), [table, dateCol, order])
  const numPreview = useMemo(() => sampleValues(table.rows, numCol).map((v) => ({ from: v, to: parseNumberLoose(v) })), [table, numCol])
  const name = (c: number) => table.columns[c] ?? ''
  if (!table.columns.length) return <Section title="Clean">This table has no columns.</Section>

  return (
    <>
      <Section title="Text">
        <ColumnSelect label="Columns to clean" columns={table.columns} value={textCol} onChange={setTextCol} allLabel="All columns" />
        <div className="flex flex-wrap gap-1.5">
          {TEXT_OPS.map((o) => (
            <Button key={o.value} size="xs" disabled={busy} onClick={() => apply(o.label, (t) => transformText(t, textCol < 0 ? null : [textCol], o.value))}>
              {o.label}
            </Button>
          ))}
        </div>
      </Section>

      <Section title="Empty rows & columns">
        <div className="flex flex-wrap gap-1.5">
          <Button size="xs" disabled={busy} onClick={() => apply('Remove empty rows', removeEmptyRows)}>
            Remove empty rows
          </Button>
          <Button size="xs" disabled={busy} onClick={() => apply('Remove empty columns', removeEmptyColumns)}>
            Remove empty columns
          </Button>
        </div>
      </Section>

      <Section title="Fill empty cells">
        <ColumnSelect label="Column to fill" columns={table.columns} value={fillCol} onChange={setFillCol} />
        <Segmented<FillMode>
          label="Fill with"
          value={fillMode}
          onChange={setFillMode}
          options={[
            { value: 'value', label: 'A value' },
            { value: 'previous', label: 'Value above' },
            { value: 'next', label: 'Value below' },
          ]}
        />
        {fillMode === 'value' && <Input aria-label="Fill value" value={fillValue} onChange={(e) => setFillValue(e.target.value)} placeholder="e.g. 0 or N/A" className="h-8 text-[13px]" />}
        <Button size="sm" disabled={busy || (fillMode === 'value' && fillValue === '')} onClick={() => apply(`Fill “${name(fillCol)}”`, (t) => fillEmpty(t, fillCol, fillMode, fillValue))}>
          Fill empty cells
        </Button>
      </Section>

      <Section title="Standardise dates">
        <ColumnSelect label="Date column" columns={table.columns} value={dateCol} onChange={(v) => { setDateCol(v); setOrderChoice(null) }} />
        {detection && detection.total > 0 && (
          <p className="text-xs text-fg-muted">
            {detection.dmy > 0 && <>{formatNumber(detection.dmy)} day-first · </>}
            {detection.mdy > 0 && <>{formatNumber(detection.mdy)} month-first · </>}
            {detection.ambiguous > 0 ? <>{formatNumber(detection.ambiguous)} ambiguous</> : 'No ambiguous day/month values'}
            {detection.invalid > 0 && <> · <span className="text-warning">{formatNumber(detection.invalid)} not dates</span></>}
          </p>
        )}
        <OrderPicker value={order} onChange={setOrderChoice} suggestion={detection?.suggestion} />
        <Preview items={datePreview} />
        <p className="text-xs text-fg-subtle">Understands ISO, DD/MM/YYYY, MM/DD/YYYY, “Mar 5, 2024”, “5 March 2024”, Excel serial numbers and Unix timestamps.</p>
        <Button size="sm" disabled={busy} onClick={() => apply(`Standardise dates in “${name(dateCol)}”`, (t) => standardizeDates(t, dateCol, order))}>
          Convert to YYYY-MM-DD
        </Button>
      </Section>

      <Section title="Normalise numbers">
        <ColumnSelect label="Number column" columns={table.columns} value={numCol} onChange={setNumCol} />
        <Preview items={numPreview} />
        <p className="text-xs text-fg-subtle">Handles “1,234.50”, “1.234,50”, “$12”, “(15)” as negative and “12%” as 0.12.</p>
        <Button size="sm" disabled={busy} onClick={() => apply(`Normalise numbers in “${name(numCol)}”`, (t) => normalizeNumbers(t, numCol))}>
          Convert to numbers
        </Button>
      </Section>
    </>
  )
}

/** Tab strip for the side panel. */
export function PanelTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; icon: ReactNode }[] }) {
  return (
    <div role="tablist" aria-label="Operations" className="grid shrink-0 grid-cols-3 gap-1 border-b border-line p-1.5">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors [&_svg]:size-3.5 ${value === t.value ? 'bg-accent-soft text-accent-soft-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'}`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  )
}
