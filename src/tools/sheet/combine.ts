import { cellText } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'

/* ------------------------------------------------------------------ */
/* Append (union)                                                     */
/* ------------------------------------------------------------------ */

export interface AppendOptions {
  /** Match columns by header name (union, missing → null) or by position. */
  match: 'name' | 'position'
  /** When set, prepend a column with each row's source table name. */
  sourceColumn?: string
  /** Name of the result table. */
  name?: string
}

export function appendTables(tables: Table[], opts: AppendOptions): Table {
  const name = opts.name ?? 'appended'
  if (!tables.length) return { name, columns: [], rows: [] }
  let columns: string[]
  let maps: number[][]
  if (opts.match === 'name') {
    columns = []
    const index = new Map<string, number>()
    maps = tables.map((t) =>
      t.columns.map((c) => {
        let i = index.get(c)
        if (i === undefined) {
          i = columns.length
          index.set(c, i)
          columns.push(c)
        }
        return i
      }),
    )
  } else {
    const width = Math.max(...tables.map((t) => t.columns.length))
    columns = Array.from({ length: width }, (_, i) => tables.find((t) => i < t.columns.length)!.columns[i])
    maps = tables.map((t) => t.columns.map((_, i) => i))
  }
  const src = opts.sourceColumn?.trim()
  const offset = src ? 1 : 0
  const width = columns.length + offset
  const rows: Cell[][] = []
  tables.forEach((t, ti) => {
    const map = maps[ti]
    for (const r of t.rows) {
      const out: Cell[] = new Array(width).fill(null)
      if (src) out[0] = t.name
      for (let c = 0; c < map.length; c++) out[map[c] + offset] = r[c] ?? null
      rows.push(out)
    }
  })
  if (src) {
    let s = src
    for (let n = 2; columns.includes(s); n++) s = `${src}_${n}`
    columns = [s, ...columns]
  }
  return { name, columns, rows }
}

/* ------------------------------------------------------------------ */
/* Join                                                               */
/* ------------------------------------------------------------------ */

export type JoinType = 'inner' | 'left' | 'right' | 'full'

export interface JoinOptions {
  /** Key column indices in the left table. */
  leftKeys: number[]
  /** Key column indices in the right table (same length as leftKeys). */
  rightKeys: number[]
  type: JoinType
  /** Appended to clashing non-key column names: [left, right]. */
  suffixes?: [string, string]
  /** Compare keys case-insensitively. */
  ignoreCase?: boolean
  name?: string
}

export interface JoinStats {
  /** Left rows with at least one match. */
  leftMatched: number
  leftUnmatched: number
  rightMatched: number
  rightUnmatched: number
  /** Rows in the result. */
  rows: number
}

/** Key for hashing; null when any part is empty (empty keys never match, as in SQL). */
function joinKey(row: Cell[], cols: number[], ignoreCase: boolean): string | null {
  let key = ''
  for (let i = 0; i < cols.length; i++) {
    const v = row[cols[i]] ?? null
    if (v === null) return null
    let s = cellText(v).trim()
    if (s === '') return null
    if (ignoreCase) s = s.toLowerCase()
    key += i ? '\u0001' + s : s
  }
  return key
}

/**
 * Hash join in O(n + m + output). Output columns: every left column, then
 * the right table's non-key columns. Key columns keep the left name and,
 * for right/full joins, are filled from the right side on unmatched rows.
 * Clashing names get the suffixes.
 */
export function joinTables(left: Table, right: Table, opts: JoinOptions): { table: Table; stats: JoinStats } {
  const { leftKeys, rightKeys, type } = opts
  if (!leftKeys.length || leftKeys.length !== rightKeys.length) throw new Error('Pick the same number of key columns on each side.')
  const [ls, rs] = opts.suffixes ?? ['_left', '_right']
  const ic = Boolean(opts.ignoreCase)
  const rightKeySet = new Set(rightKeys)
  const rightCols = right.columns.map((_, i) => i).filter((i) => !rightKeySet.has(i))
  const leftNames = new Set(left.columns)
  const rightNames = new Set(rightCols.map((i) => right.columns[i]))
  const columns = [...left.columns.map((c) => (rightNames.has(c) && !leftKeys.includes(left.columns.indexOf(c)) ? c + ls : c)), ...rightCols.map((i) => (leftNames.has(right.columns[i]) ? right.columns[i] + rs : right.columns[i]))]
  // Suffixes could still collide with existing names; make them unique.
  const seen = new Map<string, number>()
  for (let i = 0; i < columns.length; i++) {
    const n = seen.get(columns[i]) ?? 0
    seen.set(columns[i], n + 1)
    if (n) columns[i] = `${columns[i]}_${n + 1}`
  }

  const index = new Map<string, number[]>()
  for (let j = 0; j < right.rows.length; j++) {
    const k = joinKey(right.rows[j], rightKeys, ic)
    if (k === null) continue
    const list = index.get(k)
    if (list) list.push(j)
    else index.set(k, [j])
  }

  const lw = left.columns.length
  const width = columns.length
  const rows: Cell[][] = []
  const rightHit = new Uint8Array(right.rows.length)
  let leftMatched = 0
  const emitPair = (l: Cell[] | null, r: Cell[] | null) => {
    const out: Cell[] = new Array(width).fill(null)
    if (l) for (let c = 0; c < lw; c++) out[c] = l[c] ?? null
    else if (r) leftKeys.forEach((lk, i) => (out[lk] = r[rightKeys[i]] ?? null))
    if (r) for (let c = 0; c < rightCols.length; c++) out[lw + c] = r[rightCols[c]] ?? null
    rows.push(out)
  }

  for (const l of left.rows) {
    const k = joinKey(l, leftKeys, ic)
    const matches = k === null ? undefined : index.get(k)
    if (matches) {
      leftMatched++
      for (const j of matches) {
        rightHit[j] = 1
        emitPair(l, right.rows[j])
      }
    } else if (type === 'left' || type === 'full') emitPair(l, null)
  }
  let rightMatched = 0
  for (let j = 0; j < right.rows.length; j++) {
    if (rightHit[j]) rightMatched++
    else if (type === 'right' || type === 'full') emitPair(null, right.rows[j])
  }

  return {
    table: { name: opts.name ?? `${left.name}_${type}_${right.name}`, columns, rows },
    stats: { leftMatched, leftUnmatched: left.rows.length - leftMatched, rightMatched, rightUnmatched: right.rows.length - rightMatched, rows: rows.length },
  }
}

/** Suggest key pairs: columns with the same name (case-insensitive) on both sides. */
export function suggestKeys(left: string[], right: string[]): [number, number] | null {
  const lower = right.map((c) => c.toLowerCase())
  const idLike = (c: string) => /(^|_|\b)(id|key|code|sku|email)$/i.test(c)
  let fallback: [number, number] | null = null
  for (let i = 0; i < left.length; i++) {
    const j = lower.indexOf(left[i].toLowerCase())
    if (j < 0) continue
    if (idLike(left[i])) return [i, j]
    fallback ??= [i, j]
  }
  return fallback
}
