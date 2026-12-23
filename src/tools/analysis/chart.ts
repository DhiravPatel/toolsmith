import { cellText, compareCells } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'
import { toNumber } from './stats'

export type ChartType = 'bar' | 'hbar' | 'stacked' | 'line' | 'area' | 'stackedArea' | 'scatter' | 'pie' | 'donut'
export type ChartAgg = 'none' | 'sum' | 'count' | 'avg' | 'min' | 'max'
export type ChartSort = 'none' | 'x-asc' | 'x-desc' | 'y-desc' | 'y-asc'

export interface ChartSpec {
  x: number
  ys: number[]
  agg: ChartAgg
  /** Split the (first) Y measure into one series per value of this column. */
  series: number | null
  sort: ChartSort
  /** Keep only the N largest categories (0 = all). */
  topN: number
}

export type Datum = Record<string, string | number | null>

export interface ChartData {
  /** One object per X category: { x, [seriesKey]: value }. */
  data: Datum[]
  /** Series keys in display (colour) order. */
  keys: string[]
  /** Categories dropped by top-N. */
  hidden: number
  /** Rows not plotted (cap without aggregation). */
  capped: number
  /** Series folded into "Other". */
  folded: number
}

export const X_KEY = '__x'
export const OTHER = 'Other'
/** A categorical palette has 8 validated slots; more series fold into "Other". */
export const MAX_SERIES = 8
export const MAX_RAW_POINTS = 5000
const BLANK = '(blank)'

const label = (v: Cell) => (v === null || v === '' ? BLANK : cellText(v))

interface Acc {
  n: number
  sum: number
  min: number
  max: number
}

function finish(a: Acc | undefined, agg: ChartAgg): number | null {
  if (!a) return null
  switch (agg) {
    case 'count':
      return a.n
    case 'sum':
      return a.n ? a.sum : null
    case 'avg':
      return a.n ? a.sum / a.n : null
    case 'min':
      return a.n ? a.min : null
    case 'max':
      return a.n ? a.max : null
    default:
      return a.n ? a.sum : null
  }
}

/**
 * Turn a table into chart-ready data: group by X, aggregate Y(s) (or split one
 * Y by a series column), fold excess series into "Other", apply top-N and sort.
 * Without aggregation, rows are plotted as-is (capped at MAX_RAW_POINTS).
 */
export function buildChartData(t: Table, spec: ChartSpec): ChartData {
  const { x, ys, agg, series } = spec
  const measures = series !== null ? ys.slice(0, 1) : ys
  if (agg === 'none') return rawData(t, spec, measures)

  // Group: category → seriesKey → acc. Keep each category's first raw X value for sorting.
  const groups = new Map<string, { raw: Cell; accs: Map<string, Acc> }>()
  const seriesTotals = new Map<string, number>()
  for (const row of t.rows) {
    const xv = row[x] ?? null
    const key = label(xv)
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { raw: xv, accs: new Map() }))
    const targets: [string, Cell][] = series !== null ? [[label(row[series] ?? null), measures.length ? row[measures[0]] : null]] : measures.length ? measures.map((m) => [t.columns[m], row[m]]) : [['Count', null]]
    for (const [sk, v] of targets) {
      let a = g.accs.get(sk)
      if (!a) g.accs.set(sk, (a = { n: 0, sum: 0, min: Infinity, max: -Infinity }))
      if (agg === 'count') {
        if (!measures.length || (v !== null && v !== '')) {
          a.n++
          seriesTotals.set(sk, (seriesTotals.get(sk) ?? 0) + 1)
        }
        continue
      }
      const n = toNumber(v)
      if (n === null) continue
      a.n++
      a.sum += n
      if (n < a.min) a.min = n
      if (n > a.max) a.max = n
      seriesTotals.set(sk, (seriesTotals.get(sk) ?? 0) + Math.abs(n))
    }
  }

  // Series keys: measures in order, or series values by total (largest first), folding the tail.
  let keys: string[]
  let folded = 0
  let foldSet = new Set<string>()
  if (series !== null) {
    const ranked = [...seriesTotals.keys()].sort((a, b) => (seriesTotals.get(b) ?? 0) - (seriesTotals.get(a) ?? 0) || compareCells(a, b))
    if (ranked.length > MAX_SERIES) {
      keys = ranked.slice(0, MAX_SERIES - 1)
      foldSet = new Set(ranked.slice(MAX_SERIES - 1))
      folded = foldSet.size
      keys.push(OTHER)
    } else keys = ranked
  } else keys = measures.length ? measures.map((m) => t.columns[m]) : ['Count']

  let data: Datum[] = []
  for (const [cat, g] of groups) {
    const d: Datum = { [X_KEY]: cat }
    if (foldSet.size) {
      // Merge folded series' accumulators into one "Other" acc.
      const other: Acc = { n: 0, sum: 0, min: Infinity, max: -Infinity }
      for (const [sk, a] of g.accs) {
        if (!foldSet.has(sk)) continue
        other.n += a.n
        other.sum += a.sum
        other.min = Math.min(other.min, a.min)
        other.max = Math.max(other.max, a.max)
      }
      if (other.n) g.accs.set(OTHER, other)
    }
    for (const k of keys) d[k] = finish(g.accs.get(k), agg)
    data.push(d)
  }
  const rawX = new Map([...groups].map(([k, g]) => [k, g.raw]))
  const total = (d: Datum) => keys.reduce((s, k) => s + (typeof d[k] === 'number' ? (d[k] as number) : 0), 0)

  let hidden = 0
  if (spec.topN > 0 && data.length > spec.topN) {
    hidden = data.length - spec.topN
    data = [...data].sort((a, b) => total(b) - total(a)).slice(0, spec.topN)
  }
  data = sortData(data, spec.sort, (d) => rawX.get(String(d[X_KEY])) ?? null, total)
  return { data, keys, hidden, capped: 0, folded }
}

function sortData(data: Datum[], sort: ChartSort, rawOf: (d: Datum) => Cell, total: (d: Datum) => number): Datum[] {
  const byX = (a: Datum, b: Datum) => compareCells(rawOf(a), rawOf(b))
  switch (sort) {
    case 'x-asc':
      return [...data].sort(byX)
    case 'x-desc':
      return [...data].sort((a, b) => byX(b, a))
    case 'y-desc':
      return [...data].sort((a, b) => total(b) - total(a))
    case 'y-asc':
      return [...data].sort((a, b) => total(a) - total(b))
    default:
      // "none": first-seen order, or rank order after top-N.
      return data
  }
}

function rawData(t: Table, spec: ChartSpec, measures: number[]): ChartData {
  const { x, series } = spec
  const n = t.rows.length
  const take = sampleIndices(n, MAX_RAW_POINTS)
  const keys = series !== null ? [] : measures.map((m) => t.columns[m])
  const seen = new Set<string>()
  let data: Datum[] = take.map((i) => {
    const row = t.rows[i]
    const xv = row[x] ?? null
    const d: Datum = { [X_KEY]: typeof xv === 'number' ? xv : label(xv) }
    if (series !== null) {
      const sk = label(row[series] ?? null)
      if (!seen.has(sk)) {
        seen.add(sk)
        keys.push(sk)
      }
      d[sk] = measures.length ? toNumber(row[measures[0]] ?? null) : null
    } else for (const m of measures) d[t.columns[m]] = toNumber(row[m] ?? null)
    return d
  })
  let folded = 0
  if (keys.length > MAX_SERIES) {
    const keep = new Set(keys.slice(0, MAX_SERIES - 1))
    folded = keys.length - keep.size
    data = data.map((d) => {
      const out: Datum = { [X_KEY]: d[X_KEY] }
      for (const [k, v] of Object.entries(d)) if (k !== X_KEY) out[keep.has(k) ? k : OTHER] = v
      return out
    })
    keys.splice(MAX_SERIES - 1, keys.length, OTHER)
  }
  const total = (d: Datum) => keys.reduce((s, k) => s + (typeof d[k] === 'number' ? (d[k] as number) : 0), 0)
  let hidden = 0
  if (spec.topN > 0 && data.length > spec.topN) {
    hidden = data.length - spec.topN
    data = [...data].sort((a, b) => total(b) - total(a)).slice(0, spec.topN)
  }
  data = sortData(data, spec.sort, (d) => d[X_KEY] as Cell, total)
  return { data, keys, hidden, capped: n - take.length, folded }
}

/** Evenly spaced row indices (deterministic sample) — all rows when n ≤ max. */
export function sampleIndices(n: number, max: number): number[] {
  if (n <= max) return Array.from({ length: n }, (_, i) => i)
  const step = n / max
  return Array.from({ length: max }, (_, i) => Math.floor(i * step))
}

export interface ScatterSeries {
  key: string
  points: { x: number; y: number }[]
}

/** Scatter points (numeric X and Y), optionally split by a series column, sampled to ≤ max. */
export function buildScatter(t: Table, x: number, y: number, series: number | null, maxSeries = 3, max = MAX_RAW_POINTS): { series: ScatterSeries[]; total: number; sampled: boolean; folded: number } {
  const valid: number[] = []
  for (let i = 0; i < t.rows.length; i++) if (toNumber(t.rows[i][x] ?? null) !== null && toNumber(t.rows[i][y] ?? null) !== null) valid.push(i)
  const pick = sampleIndices(valid.length, max).map((k) => valid[k])
  const groups = new Map<string, { x: number; y: number }[]>()
  const counts = new Map<string, number>()
  if (series !== null) for (const i of valid) counts.set(label(t.rows[i][series] ?? null), (counts.get(label(t.rows[i][series] ?? null)) ?? 0) + 1)
  const ranked = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
  const keep = new Set(ranked.length > maxSeries ? ranked.slice(0, maxSeries - 1) : ranked)
  for (const i of pick) {
    const row = t.rows[i]
    const raw = series === null ? t.columns[y] : label(row[series] ?? null)
    const key = series === null || keep.has(raw) ? raw : OTHER
    let g = groups.get(key)
    if (!g) groups.set(key, (g = []))
    g.push({ x: toNumber(row[x] ?? null)!, y: toNumber(row[y] ?? null)! })
  }
  const order = series === null ? [t.columns[y]] : [...ranked.filter((k) => keep.has(k)), ...(ranked.length > keep.size ? [OTHER] : [])]
  return {
    series: order.filter((k) => groups.has(k)).map((key) => ({ key, points: groups.get(key)! })),
    total: valid.length,
    sampled: pick.length < valid.length,
    folded: ranked.length > keep.size ? ranked.length - keep.size : 0,
  }
}

/** Fold categories beyond `max` (by value) into "Other" — for pie/donut slices. */
export function foldSlices(data: Datum[], key: string, max = MAX_SERIES): Datum[] {
  if (data.length <= max) return data
  const sorted = [...data].sort((a, b) => Number(b[key] ?? 0) - Number(a[key] ?? 0))
  const head = sorted.slice(0, max - 1)
  const rest = sorted.slice(max - 1).reduce((s, d) => s + (typeof d[key] === 'number' ? (d[key] as number) : 0), 0)
  return [...head, { [X_KEY]: OTHER, [key]: rest }]
}

/** Chart data as TSV (for "copy data"). */
export function chartDataToTsv(data: Datum[], keys: string[], xName: string): string {
  const esc = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '))
  return [[xName, ...keys].map(esc).join('\t'), ...data.map((d) => [d[X_KEY], ...keys.map((k) => d[k])].map(esc).join('\t'))].join('\n')
}
