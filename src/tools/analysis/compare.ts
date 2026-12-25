/** Compare two tables row by row using key columns. Pure. */
import { cellText, isEmpty, isNumeric } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'

export type RowStatus = 'added' | 'removed' | 'changed' | 'same'
export interface CompareOptions {
  /** Column names present in both tables. */
  keys: string[]
  ignore: string[]
  ignoreCase: boolean
  trim: boolean
}
export interface RowDiff {
  status: RowStatus
  /** Row index in each table, or -1. */
  a: number
  b: number
  /** Indices into `shared` that differ. */
  changed: number[]
}
export interface Comparison {
  shared: string[]
  onlyA: string[]
  onlyB: string[]
  rows: RowDiff[]
  counts: Record<RowStatus, number>
  /** Changes per shared column. */
  perColumn: number[]
  /** Rows whose key appears more than once in the same table. */
  duplicateKeys: number
}

/** "10", 10 and "10.0" are equal; so are empty text and null. */
function canonical(v: Cell | undefined, o: Pick<CompareOptions, 'ignoreCase' | 'trim'>): string {
  if (v === undefined || isEmpty(v)) return ''
  if (typeof v === 'number') return `#${v}`
  let s = String(v)
  if (o.trim) s = s.trim()
  if (s === '') return ''
  if (s.length < 16 && isNumeric(s)) return `#${Number(s)}`
  return o.ignoreCase || typeof v === 'boolean' ? s.toLowerCase() : s
}

export function compareTables(a: Table, b: Table, o: CompareOptions): Comparison {
  const shared = a.columns.filter((c) => b.columns.includes(c))
  if (!o.keys.length) throw new Error('Choose at least one column that identifies a row, such as an ID.')
  const missing = o.keys.filter((k) => !shared.includes(k))
  if (missing.length) throw new Error(`${missing.join(', ')} must be in both files.`)
  const ia = shared.map((c) => a.columns.indexOf(c))
  const ib = shared.map((c) => b.columns.indexOf(c))
  const ka = o.keys.map((k) => a.columns.indexOf(k))
  const kb = o.keys.map((k) => b.columns.indexOf(k))
  const check = shared.map((c, i) => ({ c, i })).filter(({ c }) => !o.keys.includes(c) && !o.ignore.includes(c)).map(({ i }) => i)
  const keyOf = (r: Cell[], idx: number[]) => idx.map((i) => canonical(r[i], o)).join('\u0000')

  const index = new Map<string, number[]>()
  b.rows.forEach((r, i) => {
    const k = keyOf(r, kb)
    const l = index.get(k)
    if (l) l.push(i)
    else index.set(k, [i])
  })
  let duplicateKeys = 0
  for (const l of index.values()) if (l.length > 1) duplicateKeys += l.length
  const seen = new Map<string, number>()
  const rows: RowDiff[] = []
  const counts: Comparison['counts'] = { added: 0, removed: 0, changed: 0, same: 0 }
  const perColumn = shared.map(() => 0)
  const used = new Uint8Array(b.rows.length)
  a.rows.forEach((r, i) => {
    const k = keyOf(r, ka)
    // Repeated keys are paired in the order they appear.
    const nth = seen.get(k) ?? 0
    seen.set(k, nth + 1)
    const j = index.get(k)?.[nth] ?? -1
    if (j < 0) {
      counts.removed++
      rows.push({ status: 'removed', a: i, b: -1, changed: [] })
      return
    }
    used[j] = 1
    const other = b.rows[j]
    const changed = check.filter((c) => canonical(r[ia[c]], o) !== canonical(other[ib[c]], o))
    for (const c of changed) perColumn[c]++
    const status = changed.length ? 'changed' : 'same'
    counts[status]++
    rows.push({ status, a: i, b: j, changed })
  })
  for (const n of seen.values()) if (n > 1) duplicateKeys += n
  b.rows.forEach((_, j) => {
    if (used[j]) return
    counts.added++
    rows.push({ status: 'added', a: -1, b: j, changed: [] })
  })
  return { shared, onlyA: a.columns.filter((c) => !shared.includes(c)), onlyB: b.columns.filter((c) => !shared.includes(c)), rows, counts, perColumn, duplicateKeys }
}

const LABEL: Record<RowStatus, string> = { added: 'Added', removed: 'Removed', changed: 'Changed', same: 'Same' }

/** A flat table for the grid and for export; changed cells read "before → after". */
export function comparisonTable(a: Table, b: Table, c: Comparison, show: RowStatus[]): Table {
  const ia = c.shared.map((x) => a.columns.indexOf(x))
  const ib = c.shared.map((x) => b.columns.indexOf(x))
  const text = (v: Cell | undefined) => (v === undefined || isEmpty(v) ? '(empty)' : cellText(v))
  return {
    name: 'comparison',
    columns: ['Result', 'What changed', ...c.shared],
    rows: c.rows
      .filter((r) => show.includes(r.status))
      .map((r) => [
        LABEL[r.status],
        r.changed.map((i) => c.shared[i]).join(', '),
        ...c.shared.map((_, i) => (r.changed.includes(i) ? `${text(a.rows[r.a][ia[i]])} → ${text(b.rows[r.b][ib[i]])}` : ((r.a >= 0 ? a.rows[r.a][ia[i]] : b.rows[r.b][ib[i]]) ?? null))),
      ]),
  }
}
