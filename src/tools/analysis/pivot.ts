import { cellText, compareCells } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'
import { toNumber } from './stats'

export type Agg = 'count' | 'countDistinct' | 'sum' | 'avg' | 'min' | 'max' | 'median'

export const AGGS: { value: Agg; label: string }[] = [
  { value: 'count', label: 'Count' },
  { value: 'countDistinct', label: 'Count distinct' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'median', label: 'Median' },
]

export interface PivotValue {
  /** Column index; null = count rows. */
  field: number | null
  agg: Agg
}

export interface PivotConfig {
  rows: number[]
  column: number | null
  values: PivotValue[]
}

export type RowSort = 'label-asc' | 'label-desc' | 'total-desc' | 'total-asc'

export interface PivotResult {
  rowKeys: Cell[][]
  colKeys: Cell[]
  /** cells[row][col][value] */
  cells: (number | null)[][][]
  /** rowTotals[row][value] */
  rowTotals: (number | null)[][]
  /** colTotals[col][value] */
  colTotals: (number | null)[][]
  grand: (number | null)[]
}

/** One running aggregate. Only keeps what the aggregation needs. */
interface Acc {
  n: number
  sum: number
  min: number
  max: number
  set: Set<string> | null
  list: number[] | null
}

const newAcc = (agg: Agg): Acc => ({ n: 0, sum: 0, min: Infinity, max: -Infinity, set: agg === 'countDistinct' ? new Set() : null, list: agg === 'median' ? [] : null })

function addTo(acc: Acc, agg: Agg, v: Cell, countRows: boolean) {
  if (agg === 'count') {
    if (countRows || (v !== null && v !== '')) acc.n++
    return
  }
  if (agg === 'countDistinct') {
    if (v !== null && v !== '') acc.set!.add(cellText(v))
    return
  }
  const x = toNumber(v)
  if (x === null) return
  acc.n++
  acc.sum += x
  if (x < acc.min) acc.min = x
  if (x > acc.max) acc.max = x
  acc.list?.push(x)
}

export function medianOf(values: number[]): number | null {
  if (!values.length) return null
  const s = Float64Array.from(values).sort()
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function resultOf(acc: Acc | undefined, agg: Agg): number | null {
  if (!acc) return agg === 'count' || agg === 'countDistinct' ? 0 : null
  switch (agg) {
    case 'count':
      return acc.n
    case 'countDistinct':
      return acc.set!.size
    case 'sum':
      return acc.n ? acc.sum : null
    case 'avg':
      return acc.n ? acc.sum / acc.n : null
    case 'min':
      return acc.n ? acc.min : null
    case 'max':
      return acc.n ? acc.max : null
    case 'median':
      return medianOf(acc.list!)
  }
}

const NULL_KEY = '\u0000'
const keyOf = (v: Cell) => (v === null || v === '' ? NULL_KEY : `${typeof v === 'number' ? 'n' : 's'}${cellText(v)}`)

/**
 * Incremental pivot: feed rows in chunks (so big tables don't block the UI),
 * then `finish`. Totals are aggregated from raw rows (not by summing cells), so
 * averages, medians and distinct counts are correct at every level.
 */
export class PivotBuilder {
  private rowIndex = new Map<string, number>()
  private colIndex = new Map<string, number>()
  private rowKeys: Cell[][] = []
  private colKeys: Cell[] = []
  /** Per value: map "r|c" → acc, with -1 meaning "all". */
  private accs: Map<string, Acc>[]

  private readonly table: Table
  private readonly config: PivotConfig

  constructor(table: Table, config: PivotConfig) {
    this.table = table
    this.config = config
    this.accs = config.values.map(() => new Map())
  }

  add(start: number, end: number) {
    const { rows } = this.table
    const { rows: rf, column, values } = this.config
    const stop = Math.min(end, rows.length)
    for (let i = start; i < stop; i++) {
      const row = rows[i]
      let rk = ''
      for (let k = 0; k < rf.length; k++) rk += (k ? '\u0001' : '') + keyOf(row[rf[k]] ?? null)
      let r = this.rowIndex.get(rk)
      if (r === undefined) {
        r = this.rowKeys.length
        this.rowIndex.set(rk, r)
        this.rowKeys.push(rf.map((f) => row[f] ?? null))
      }
      let c = -1
      if (column !== null) {
        const ck = keyOf(row[column] ?? null)
        const found = this.colIndex.get(ck)
        if (found === undefined) {
          c = this.colKeys.length
          this.colIndex.set(ck, c)
          this.colKeys.push(row[column] ?? null)
        } else c = found
      }
      for (let vi = 0; vi < values.length; vi++) {
        const { field, agg } = values[vi]
        const v = field === null ? null : (row[field] ?? null)
        const map = this.accs[vi]
        const targets = column === null ? [`${r}|-1`, '-1|-1'] : [`${r}|${c}`, `${r}|-1`, `-1|${c}`, '-1|-1']
        for (const t of targets) {
          let acc = map.get(t)
          if (!acc) map.set(t, (acc = newAcc(agg)))
          addTo(acc, agg, v, field === null)
        }
      }
    }
  }

  finish(sort: RowSort = 'label-asc'): PivotResult {
    const { values } = this.config
    const colOrder = this.colKeys.map((_, i) => i).sort((a, b) => compareCells(this.colKeys[a], this.colKeys[b]))
    const get = (vi: number, r: number, c: number) => resultOf(this.accs[vi].get(`${r}|${c}`), values[vi].agg)
    const rowTotalsRaw = this.rowKeys.map((_, r) => values.map((_, vi) => get(vi, r, -1)))
    const rowOrder = this.rowKeys.map((_, i) => i)
    const byLabel = (a: number, b: number) => {
      const ka = this.rowKeys[a]
      const kb = this.rowKeys[b]
      for (let k = 0; k < ka.length; k++) {
        const d = compareCells(ka[k], kb[k])
        if (d) return d
      }
      return 0
    }
    const total = (r: number) => rowTotalsRaw[r][0] ?? -Infinity
    rowOrder.sort((a, b) => {
      switch (sort) {
        case 'label-desc':
          return -byLabel(a, b)
        case 'total-desc':
          return total(b) - total(a) || byLabel(a, b)
        case 'total-asc':
          return total(a) - total(b) || byLabel(a, b)
        default:
          return byLabel(a, b)
      }
    })
    return {
      rowKeys: rowOrder.map((r) => this.rowKeys[r]),
      colKeys: colOrder.map((c) => this.colKeys[c]),
      cells: rowOrder.map((r) => colOrder.map((c) => values.map((_, vi) => get(vi, r, c)))),
      rowTotals: rowOrder.map((r) => rowTotalsRaw[r]),
      colTotals: colOrder.map((c) => values.map((_, vi) => get(vi, -1, c))),
      grand: values.map((_, vi) => get(vi, -1, -1)),
    }
  }
}

/** Compute a pivot in one go (tests, small tables). */
export function computePivot(table: Table, config: PivotConfig, sort: RowSort = 'label-asc'): PivotResult {
  const b = new PivotBuilder(table, config)
  b.add(0, table.rows.length)
  return b.finish(sort)
}

/** Compute a pivot in chunks, yielding to the browser between them. */
export async function computePivotAsync(table: Table, config: PivotConfig, sort: RowSort, onProgress: (p: number) => void, isCancelled: () => boolean, chunk = 100_000): Promise<PivotResult | null> {
  const b = new PivotBuilder(table, config)
  for (let i = 0; i < table.rows.length; i += chunk) {
    if (isCancelled()) return null
    b.add(i, i + chunk)
    onProgress(Math.min(1, (i + chunk) / table.rows.length))
    await new Promise((r) => setTimeout(r, 0))
  }
  return isCancelled() ? null : b.finish(sort)
}

export const blankLabel = (v: Cell) => (v === null || v === '' ? '(blank)' : cellText(v))

export function valueLabel(v: PivotValue, columns: string[]): string {
  if (v.field === null) return 'Count of rows'
  const agg = AGGS.find((a) => a.value === v.agg)?.label ?? v.agg
  return `${agg} of ${columns[v.field]}`
}

/** Flatten a pivot into a plain table (for export, saving and charting). */
export function pivotToTable(res: PivotResult, config: PivotConfig, columns: string[], name: string, totals = true): Table {
  const multi = config.values.length > 1
  const vLabels = config.values.map((v) => valueLabel(v, columns))
  const head: string[] = config.rows.map((r) => columns[r])
  if (config.column !== null) {
    for (const ck of res.colKeys) for (let vi = 0; vi < vLabels.length; vi++) head.push(multi ? `${blankLabel(ck)} · ${vLabels[vi]}` : blankLabel(ck))
    if (totals) for (const l of vLabels) head.push(multi ? `Total · ${l}` : 'Total')
  } else for (const l of vLabels) head.push(l)

  const rows: Cell[][] = res.rowKeys.map((key, r) => {
    const out: Cell[] = key.map((k) => (k === null || k === '' ? '(blank)' : k))
    if (config.column !== null) {
      for (const cell of res.cells[r]) out.push(...cell)
      if (totals) out.push(...res.rowTotals[r])
    } else out.push(...res.rowTotals[r])
    return out
  })
  if (totals) {
    const out: Cell[] = config.rows.map((_, i) => (i === 0 ? 'Total' : ''))
    if (config.column !== null) {
      for (const ct of res.colTotals) out.push(...ct)
      out.push(...res.grand)
    } else out.push(...res.grand)
    rows.push(out)
  }
  return { name, columns: uniqueHead(head), rows }
}

function uniqueHead(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const k = seen.get(n) ?? 0
    seen.set(n, k + 1)
    return k ? `${n} (${k + 1})` : n
  })
}
