import { cellText, compareCells, isNumeric } from '@/lib/data/infer'
import type { Cell, Table } from '@/lib/data/types'
import { parseDateToIso, parseNumberLoose, type DayOrder } from './normalize'

/**
 * Pure, immutable table operations for the spreadsheet studio. Inputs are
 * never mutated: unchanged rows are shared between the old and new table,
 * so undo snapshots are cheap references.
 */

export interface OpResult {
  table: Table
  /** Short human summary, e.g. "Removed 12 duplicate rows". */
  message: string
  /** Number of rows/cells affected. */
  changed: number
}

const isBlank = (v: Cell) => v === null || (typeof v === 'string' && v.trim() === '')

/** Build a cell from user-typed text, keeping numbers numeric. */
export function cellFromText(text: string, preferNumber = true): Cell {
  if (text === '') return null
  const t = text.trim()
  if (preferNumber && isNumeric(t)) return Number(t)
  return text
}

/** Replace the rows of a table, keeping its name. */
const withRows = (t: Table, rows: Cell[][], columns = t.columns): Table => ({ name: t.name, columns, rows })

/* ------------------------------------------------------------------ */
/* Filter                                                             */
/* ------------------------------------------------------------------ */

export type FilterOp = 'eq' | 'neq' | 'contains' | 'not_contains' | 'starts' | 'ends' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'empty' | 'not_empty' | 'regex'

export const FILTER_OPS: { value: FilterOp; label: string; arity: 0 | 1 | 2 }[] = [
  { value: 'eq', label: 'equals', arity: 1 },
  { value: 'neq', label: 'does not equal', arity: 1 },
  { value: 'contains', label: 'contains', arity: 1 },
  { value: 'not_contains', label: 'does not contain', arity: 1 },
  { value: 'starts', label: 'starts with', arity: 1 },
  { value: 'ends', label: 'ends with', arity: 1 },
  { value: 'gt', label: '>', arity: 1 },
  { value: 'gte', label: '≥', arity: 1 },
  { value: 'lt', label: '<', arity: 1 },
  { value: 'lte', label: '≤', arity: 1 },
  { value: 'between', label: 'between', arity: 2 },
  { value: 'empty', label: 'is empty', arity: 0 },
  { value: 'not_empty', label: 'is not empty', arity: 0 },
  { value: 'regex', label: 'matches regex', arity: 1 },
]

export interface FilterCondition {
  id: string
  /** Column name (names survive column reordering). */
  column: string
  op: FilterOp
  value: string
  value2?: string
}

export interface FilterSpec {
  conditions: FilterCondition[]
  logic: 'and' | 'or'
  matchCase: boolean
}

let condSeq = 0
export const newCondition = (column: string): FilterCondition => ({ id: `c${++condSeq}`, column, op: 'contains', value: '' })

type RowPredicate = (row: Cell[]) => boolean

const toNum = (v: Cell): number | null => (typeof v === 'number' ? v : typeof v === 'string' && isNumeric(v.trim()) ? Number(v.trim()) : null)

/** Ordered comparison: numeric when both sides are numbers, else natural text. */
function compareTo(v: Cell, target: string, targetNum: number | null): number {
  const n = toNum(v)
  if (n !== null && targetNum !== null) return n - targetNum
  return compareCells(cellText(v), target)
}

function conditionPredicate(cond: FilterCondition, col: number, matchCase: boolean): RowPredicate {
  const fold = (s: string) => (matchCase ? s : s.toLowerCase())
  const target = fold(cond.value)
  const targetNum = isNumeric(cond.value.trim()) ? Number(cond.value.trim()) : null
  const text = (row: Cell[]) => fold(cellText(row[col]))
  switch (cond.op) {
    case 'eq':
      return (row) => {
        const n = targetNum !== null ? toNum(row[col]) : null
        return n !== null ? n === targetNum : text(row) === target
      }
    case 'neq':
      return (row) => {
        const n = targetNum !== null ? toNum(row[col]) : null
        return n !== null ? n !== targetNum : text(row) !== target
      }
    case 'contains':
      return (row) => text(row).includes(target)
    case 'not_contains':
      return (row) => !text(row).includes(target)
    case 'starts':
      return (row) => text(row).startsWith(target)
    case 'ends':
      return (row) => text(row).endsWith(target)
    case 'gt':
      return (row) => !isBlank(row[col]) && compareTo(row[col], cond.value, targetNum) > 0
    case 'gte':
      return (row) => !isBlank(row[col]) && compareTo(row[col], cond.value, targetNum) >= 0
    case 'lt':
      return (row) => !isBlank(row[col]) && compareTo(row[col], cond.value, targetNum) < 0
    case 'lte':
      return (row) => !isBlank(row[col]) && compareTo(row[col], cond.value, targetNum) <= 0
    case 'between': {
      const hi = cond.value2 ?? ''
      const hiNum = isNumeric(hi.trim()) ? Number(hi.trim()) : null
      return (row) => !isBlank(row[col]) && compareTo(row[col], cond.value, targetNum) >= 0 && compareTo(row[col], hi, hiNum) <= 0
    }
    case 'empty':
      return (row) => isBlank(row[col])
    case 'not_empty':
      return (row) => !isBlank(row[col])
    case 'regex': {
      const re = new RegExp(cond.value, matchCase ? '' : 'i')
      return (row) => re.test(cellText(row[col]))
    }
  }
}

export type CompiledFilter = { ok: true; test: RowPredicate | null } | { ok: false; error: string }

/**
 * Compile a filter spec into one row predicate. Conditions on unknown
 * columns, or that still lack a value, are skipped. `test` is null when no
 * condition is active (keep every row).
 */
export function compileFilter(columns: string[], spec: FilterSpec): CompiledFilter {
  const preds: RowPredicate[] = []
  for (const c of spec.conditions) {
    const col = columns.indexOf(c.column)
    if (col < 0) continue
    const arity = FILTER_OPS.find((o) => o.value === c.op)?.arity ?? 1
    if (arity >= 1 && c.value === '' && c.op !== 'eq' && c.op !== 'neq') continue
    if (arity === 2 && (c.value2 ?? '') === '') continue
    try {
      preds.push(conditionPredicate(c, col, spec.matchCase))
    } catch (e) {
      return { ok: false, error: `Invalid regular expression for “${c.column}”: ${e instanceof Error ? e.message : String(e)}` }
    }
  }
  if (!preds.length) return { ok: true, test: null }
  if (preds.length === 1) return { ok: true, test: preds[0] }
  return { ok: true, test: spec.logic === 'and' ? (row) => preds.every((p) => p(row)) : (row) => preds.some((p) => p(row)) }
}

/** Indices of rows passing `test`, optionally restricted to `base`. */
export function filterIndices(rows: Cell[][], test: RowPredicate, base?: number[]): number[] {
  const out: number[] = []
  if (base) {
    for (const i of base) if (test(rows[i])) out.push(i)
  } else {
    for (let i = 0; i < rows.length; i++) if (test(rows[i])) out.push(i)
  }
  return out
}

/** Keep only rows matching the filter (as a real operation, not a view). */
export function keepMatching(table: Table, spec: FilterSpec): OpResult {
  const f = compileFilter(table.columns, spec)
  if (!f.ok) throw new Error(f.error)
  if (!f.test) return { table, message: 'No active conditions', changed: 0 }
  const test = f.test
  const rows = table.rows.filter((r) => test(r))
  const removed = table.rows.length - rows.length
  return { table: withRows(table, rows), message: `Kept ${rows.length.toLocaleString('en-US')} rows, removed ${removed.toLocaleString('en-US')}`, changed: removed }
}

/** Row predicate for the global search box (case-insensitive substring in any cell). */
export function searchPredicate(query: string): RowPredicate | null {
  const q = query.trim()
  if (!q) return null
  // A case-insensitive regex avoids lower-casing millions of cells.
  const re = new RegExp(escapeRegExp(q), 'i')
  return (row) => {
    for (let c = 0; c < row.length; c++) {
      const v = row[c]
      if (v === null) continue
      if (typeof v === 'string' ? re.test(v) : re.test(String(v))) return true
    }
    return false
  }
}

/* ------------------------------------------------------------------ */
/* Sort                                                               */
/* ------------------------------------------------------------------ */

export interface SortKey {
  column: string
  dir: 'asc' | 'desc'
}

/** Above this many distinct values, text is ordered by code point (fast) rather than by collator. */
const COLLATE_LIMIT = 200_000
const plainCompare = (a: Cell, b: Cell) => {
  const ae = a === null || a === ''
  const be = b === null || b === ''
  if (ae || be) return ae && be ? 0 : ae ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const as = cellText(a).toLowerCase()
  const bs = cellText(b).toLowerCase()
  return as < bs ? -1 : as > bs ? 1 : 0
}

/**
 * Rank every row's value in a column: equal values share a rank, empty
 * values get `nullRank`. Sorting distinct values once (instead of comparing
 * cells n·log n times) keeps million-row sorts fast.
 */
function columnRanks(rows: Cell[][], col: number, indices: number[]): { ranks: Int32Array; nullRank: number } {
  const ranks = new Int32Array(rows.length)
  // Fast path: purely numeric columns rank by binary search in sorted distinct values.
  let numeric = true
  let count = 0
  for (const i of indices) {
    const v = rows[i][col] ?? null
    if (v === null || v === '') continue
    if (typeof v !== 'number' || Number.isNaN(v)) {
      numeric = false
      break
    }
    count++
  }
  if (numeric) {
    const sorted = new Float64Array(count)
    let k = 0
    for (const i of indices) {
      const v = rows[i][col]
      if (typeof v === 'number') sorted[k++] = v
    }
    sorted.sort()
    let d = 0
    for (let j = 0; j < sorted.length; j++) if (j === 0 || sorted[j] !== sorted[d - 1]) sorted[d++] = sorted[j]
    const distinct = sorted.subarray(0, d)
    for (const i of indices) {
      const v = rows[i][col]
      if (typeof v !== 'number') {
        ranks[i] = d
        continue
      }
      let lo = 0
      let hi = d - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (distinct[mid] < v) lo = mid + 1
        else hi = mid
      }
      ranks[i] = lo
    }
    return { ranks, nullRank: d }
  }

  const distinct = new Map<Cell, number>()
  for (const i of indices) {
    const v = rows[i][col] ?? null
    if (v !== null && v !== '' && !distinct.has(v)) distinct.set(v, 0)
  }
  const values = [...distinct.keys()]
  const cmp = values.length > COLLATE_LIMIT ? plainCompare : compareCells
  values.sort(cmp)
  let rank = 0
  for (let j = 0; j < values.length; j++) {
    if (j > 0 && cmp(values[j - 1], values[j]) !== 0) rank++
    distinct.set(values[j], rank)
  }
  const nullRank = values.length ? rank + 1 : 0
  for (const i of indices) {
    const v = rows[i][col] ?? null
    ranks[i] = v === null || v === '' ? nullRank : distinct.get(v)!
  }
  return { ranks, nullRank }
}

const IDX_SPACE = 2 ** 21 // row indices packed into the low bits of a float key

/**
 * Stable multi-column sort of row indices. Empty cells sort last in both
 * directions. Unknown columns are ignored.
 */
export function sortIndices(table: Table, keys: SortKey[], base?: number[]): number[] {
  const indices = base ? base.slice() : Array.from({ length: table.rows.length }, (_, i) => i)
  const active = keys.map((k) => ({ col: table.columns.indexOf(k.column), desc: k.dir === 'desc' })).filter((k) => k.col >= 0)
  if (!active.length) return indices
  const ranked = active.map((k) => ({ ...columnRanks(table.rows, k.col, indices), desc: k.desc }))
  // Direction-adjusted rank: empties stay last either way.
  const adjusted = (r: { nullRank: number; desc: boolean }, v: number) => (r.desc && v !== r.nullRank ? r.nullRank - 1 - v : v)

  // Fast path: pack all ranks plus the row index into one float and use the native numeric sort.
  const space = ranked.reduce((p, r) => p * (r.nullRank + 1), 1)
  if (table.rows.length <= IDX_SPACE && space * IDX_SPACE <= Number.MAX_SAFE_INTEGER) {
    const packed = new Float64Array(indices.length)
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]
      let key = 0
      for (const r of ranked) key = key * (r.nullRank + 1) + adjusted(r, r.ranks[i])
      packed[k] = key * IDX_SPACE + i
    }
    packed.sort()
    for (let k = 0; k < packed.length; k++) indices[k] = packed[k] % IDX_SPACE
    return indices
  }

  indices.sort((a, b) => {
    for (const r of ranked) {
      const ra = adjusted(r, r.ranks[a])
      const rb = adjusted(r, r.ranks[b])
      if (ra !== rb) return ra - rb
    }
    return a - b
  })
  return indices
}

/** Apply a sort permanently (reorders the rows). */
export function sortTable(table: Table, keys: SortKey[]): OpResult {
  const idx = sortIndices(table, keys)
  return { table: withRows(table, idx.map((i) => table.rows[i])), message: `Sorted ${table.rows.length.toLocaleString('en-US')} rows`, changed: table.rows.length }
}

/* ------------------------------------------------------------------ */
/* Duplicates                                                         */
/* ------------------------------------------------------------------ */

export interface DedupeOptions {
  /** Column indices to compare; empty/undefined = all columns. */
  columns?: number[]
  keep: 'first' | 'last'
  ignoreCase?: boolean
  trim?: boolean
}

const needsTrim = (v: string) => v.length > 0 && (v.charCodeAt(0) <= 32 || v.charCodeAt(v.length - 1) <= 32 || /^\s|\s$/.test(v))

function rowKey(row: Cell[], cols: number[] | null, ignoreCase: boolean, trim: boolean): string {
  // Native join is fastest for the common "all columns, as-is" case; null → "".
  let key: string
  if (!cols && !trim) key = row.join('\u0001')
  else {
    key = ''
    const m = cols ? cols.length : row.length
    for (let j = 0; j < m; j++) {
      const v = row[cols ? cols[j] : j] ?? null
      key += (typeof v === 'string' ? (trim && needsTrim(v) ? v.trim() : v) : cellText(v)) + '\u0001'
    }
  }
  return ignoreCase ? key.toLowerCase() : key
}

export function removeDuplicates(table: Table, opts: DedupeOptions): OpResult {
  const cols = opts.columns?.length ? opts.columns : null
  const seen = new Set<string>()
  const n = table.rows.length
  const keep = new Uint8Array(n)
  const ic = Boolean(opts.ignoreCase)
  const tr = Boolean(opts.trim)
  const first = opts.keep === 'first'
  for (let k = 0; k < n; k++) {
    const i = first ? k : n - 1 - k
    const size = seen.size
    seen.add(rowKey(table.rows[i], cols, ic, tr))
    if (seen.size !== size) keep[i] = 1
  }
  const rows: Cell[][] = []
  for (let i = 0; i < n; i++) if (keep[i]) rows.push(table.rows[i])
  const removed = n - rows.length
  return { table: withRows(table, rows), message: removed ? `Removed ${removed.toLocaleString('en-US')} duplicate row${removed === 1 ? '' : 's'}` : 'No duplicates found', changed: removed }
}

/* ------------------------------------------------------------------ */
/* Find & replace                                                     */
/* ------------------------------------------------------------------ */

export interface FindOptions {
  find: string
  replace: string
  /** Column index, or null for all columns. */
  column: number | null
  matchCase: boolean
  wholeCell: boolean
  regex: boolean
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Build the search regex (throws on an invalid pattern). */
export function findRegex(opts: Pick<FindOptions, 'find' | 'matchCase' | 'wholeCell' | 'regex'>): RegExp {
  const src = opts.regex ? opts.find : escapeRegExp(opts.find)
  return new RegExp(opts.wholeCell ? `^(?:${src})$` : src, opts.matchCase ? 'g' : 'gi')
}

/** Non-global twin of a regex, for cheap `test` calls without lastIndex state. */
const tester = (re: RegExp) => new RegExp(re.source, re.flags.replace('g', ''))
const asText = (v: Cell) => (typeof v === 'string' ? v : cellText(v))

/** Count matching cells and total matches without changing anything. */
export function countMatches(table: Table, opts: FindOptions): { cells: number; matches: number } {
  if (!opts.find) return { cells: 0, matches: 0 }
  const re = findRegex(opts)
  const test = tester(re)
  const cols = opts.column === null ? table.columns.map((_, i) => i) : [opts.column]
  let cells = 0
  let matches = 0
  for (const row of table.rows) {
    for (const c of cols) {
      const v = row[c]
      if (v === null || v === undefined) continue
      const text = asText(v)
      if (!test.test(text)) continue
      cells++
      matches += text.match(re)?.length ?? 1
    }
  }
  return { cells, matches }
}

export function findReplace(table: Table, opts: FindOptions): OpResult {
  if (!opts.find) return { table, message: 'Nothing to find', changed: 0 }
  const re = findRegex(opts)
  const test = tester(re)
  const cols = opts.column === null ? table.columns.map((_, i) => i) : [opts.column]
  let changed = 0
  const rows = table.rows.map((row) => {
    let copy: Cell[] | null = null
    for (const c of cols) {
      const v = row[c]
      if (v === null || v === undefined) continue
      const before = asText(v)
      if (!test.test(before)) continue
      re.lastIndex = 0
      const after = opts.regex ? before.replace(re, opts.replace) : before.replace(re, () => opts.replace)
      if (after === before) continue
      copy ??= row.slice()
      copy[c] = after === '' ? null : typeof v === 'number' && isNumeric(after.trim()) ? Number(after) : after
      changed++
    }
    return copy ?? row
  })
  return { table: withRows(table, rows), message: changed ? `Replaced in ${changed.toLocaleString('en-US')} cell${changed === 1 ? '' : 's'}` : 'No matches', changed }
}

/* ------------------------------------------------------------------ */
/* Cells & columns                                                    */
/* ------------------------------------------------------------------ */

export function editCell(table: Table, row: number, col: number, text: string): OpResult {
  const old = table.rows[row]?.[col] ?? null
  const value = cellFromText(text, typeof old === 'number' || old === null)
  if (value === old) return { table, message: 'Unchanged', changed: 0 }
  const rows = table.rows.slice()
  const copy = rows[row].slice()
  copy[col] = value
  rows[row] = copy
  return { table: withRows(table, rows), message: 'Cell updated', changed: 1 }
}

/** Map every row through `fn` to build a new column layout. */
function remap(table: Table, columns: string[], fn: (row: Cell[]) => Cell[]): Table {
  return withRows(table, table.rows.map(fn), columns)
}

export function renameColumn(table: Table, col: number, name: string): OpResult {
  const clean = name.trim()
  if (!clean) throw new Error('Column name cannot be empty.')
  if (table.columns.some((c, i) => i !== col && c === clean)) throw new Error(`A column named “${clean}” already exists.`)
  const columns = table.columns.slice()
  const old = columns[col]
  columns[col] = clean
  return { table: withRows(table, table.rows, columns), message: `Renamed “${old}” to “${clean}”`, changed: 1 }
}

export function deleteColumns(table: Table, cols: number[]): OpResult {
  const drop = new Set(cols)
  const keep = table.columns.map((_, i) => i).filter((i) => !drop.has(i))
  const t = remap(
    table,
    keep.map((i) => table.columns[i]),
    (r) => keep.map((i) => r[i] ?? null),
  )
  return { table: t, message: `Deleted ${drop.size} column${drop.size === 1 ? '' : 's'}`, changed: drop.size }
}

export function moveColumn(table: Table, col: number, delta: number): OpResult {
  const to = Math.max(0, Math.min(table.columns.length - 1, col + delta))
  if (to === col) return { table, message: 'Column unchanged', changed: 0 }
  const order = table.columns.map((_, i) => i)
  order.splice(col, 1)
  order.splice(to, 0, col)
  const t = remap(
    table,
    order.map((i) => table.columns[i]),
    (r) => order.map((i) => r[i] ?? null),
  )
  return { table: t, message: `Moved “${table.columns[col]}”`, changed: 1 }
}

/** Insert new columns after `after` (-1 = at the start, length-1 = at the end). */
function insertColumns(table: Table, after: number, names: string[], values: (row: Cell[], index: number) => Cell[]): Table {
  const at = after + 1
  const columns = [...table.columns.slice(0, at), ...names, ...table.columns.slice(at)]
  const rows = table.rows.map((r, i) => {
    const out = r.slice(0, at)
    out.push(...values(r, i))
    for (let c = at; c < table.columns.length; c++) out.push(r[c] ?? null)
    return out
  })
  return withRows(table, rows, columns)
}

/** Pick a name not already used by the table. */
export function freeName(columns: string[], wanted: string): string {
  const base = wanted.trim() || 'column'
  if (!columns.includes(base)) return base
  for (let n = 2; ; n++) if (!columns.includes(`${base}_${n}`)) return `${base}_${n}`
}

export type Operand = { kind: 'column'; col: number } | { kind: 'value'; value: number }
export type ArithOp = '+' | '-' | '*' | '/'

export type ComputedSpec =
  | { kind: 'template'; template: string }
  | { kind: 'arith'; left: Operand; op: ArithOp; right: Operand }
  | { kind: 'constant'; value: string }

/** "{first} {last}" → function filling column values (unknown names stay literal). */
export function compileTemplate(columns: string[], template: string): (row: Cell[]) => string {
  const parts: (string | number)[] = []
  const re = /\{([^{}]+)\}/g
  let last = 0
  for (let m = re.exec(template); m; m = re.exec(template)) {
    const col = columns.indexOf(m[1].trim())
    if (col < 0) continue
    parts.push(template.slice(last, m.index), col)
    last = m.index + m[0].length
  }
  parts.push(template.slice(last))
  return (row) => {
    let s = ''
    for (const p of parts) s += typeof p === 'number' ? cellText(row[p] ?? null) : p
    return s
  }
}

const round = (n: number) => Math.round(n * 1e10) / 1e10

export function addComputedColumn(table: Table, name: string, spec: ComputedSpec, after = table.columns.length - 1): OpResult {
  const colName = freeName(table.columns, name)
  let fn: (row: Cell[]) => Cell
  if (spec.kind === 'template') {
    const tpl = compileTemplate(table.columns, spec.template)
    fn = (r) => {
      const s = tpl(r)
      return s === '' ? null : s
    }
  } else if (spec.kind === 'constant') {
    const v = cellFromText(spec.value)
    fn = () => v
  } else {
    const get = (o: Operand, r: Cell[]) => (o.kind === 'value' ? o.value : parseNumberLoose(r[o.col] ?? null))
    const { op, left, right } = spec
    fn = (r) => {
      const a = get(left, r)
      const b = get(right, r)
      if (a === null || b === null) return null
      const v = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? null : a / b
      return v === null || !Number.isFinite(v) ? null : round(v)
    }
  }
  return { table: insertColumns(table, after, [colName], (r) => [fn(r)]), message: `Added column “${colName}”`, changed: table.rows.length }
}

export type TargetType = 'number' | 'text' | 'date'

export function changeType(table: Table, col: number, to: TargetType, order: DayOrder = 'dmy'): OpResult {
  let changed = 0
  let failed = 0
  const rows = table.rows.map((r) => {
    const v = r[col] ?? null
    if (v === null) return r
    let next: Cell
    if (to === 'text') next = typeof v === 'string' ? v : cellText(v)
    else if (to === 'number') next = parseNumberLoose(v)
    else next = parseDateToIso(v, order)
    if (next === null) {
      if (!(typeof v === 'string' && v.trim() === '')) failed++
      return r
    }
    if (next === v) return r
    changed++
    const copy = r.slice()
    copy[col] = next
    return copy
  })
  const label = to === 'date' ? 'ISO dates' : to
  return {
    table: withRows(table, rows),
    message: `Converted ${changed.toLocaleString('en-US')} value${changed === 1 ? '' : 's'} to ${label}${failed ? ` · ${failed.toLocaleString('en-US')} left unchanged (not convertible)` : ''}`,
    changed,
  }
}

/** Split one column by a delimiter into `parts` new columns (0 = as many as needed, max 50). */
export function splitColumn(table: Table, col: number, delimiter: string, parts = 0, removeOriginal = false): OpResult {
  if (!delimiter) throw new Error('Enter a delimiter to split on.')
  let n = parts
  if (n <= 0) {
    n = 1
    for (const r of table.rows) {
      const v = r[col]
      if (v === null || v === undefined) continue
      const count = cellText(v).split(delimiter).length
      if (count > n) n = Math.min(50, count)
    }
  }
  n = Math.max(1, Math.min(50, n))
  const base = table.columns[col]
  const names: string[] = []
  const used = removeOriginal ? table.columns.filter((_, i) => i !== col) : table.columns.slice()
  for (let i = 1; i <= n; i++) {
    const name = freeName(used, `${base}_${i}`)
    used.push(name)
    names.push(name)
  }
  const pieces = (r: Cell[]): Cell[] => {
    const v = r[col]
    const out: Cell[] = new Array(n).fill(null)
    if (v === null || v === undefined) return out
    const split = cellText(v).split(delimiter)
    for (let i = 0; i < n && i < split.length; i++) out[i] = cellFromText(i === n - 1 && split.length > n ? split.slice(i).join(delimiter).trim() : split[i].trim())
    return out
  }
  let t = insertColumns(table, col, names, pieces)
  if (removeOriginal) t = deleteColumns(t, [col]).table
  return { table: t, message: `Split “${base}” into ${n} column${n === 1 ? '' : 's'}`, changed: table.rows.length }
}

export function mergeColumns(table: Table, cols: number[], separator: string, name: string, opts: { removeOriginals?: boolean; skipEmpty?: boolean } = {}): OpResult {
  if (cols.length < 2) throw new Error('Pick at least two columns to merge.')
  const skip = opts.skipEmpty ?? true
  const after = Math.max(...cols)
  const colName = freeName(opts.removeOriginals ? table.columns.filter((_, i) => !cols.includes(i)) : table.columns, name || cols.map((c) => table.columns[c]).join('_'))
  let t = insertColumns(table, after, [colName], (r) => {
    const vals: string[] = []
    for (const c of cols) {
      const v = r[c] ?? null
      if (skip && isBlank(v)) continue
      vals.push(cellText(v))
    }
    const s = vals.join(separator)
    return [s === '' ? null : s]
  })
  if (opts.removeOriginals) t = deleteColumns(t, cols).table
  return { table: t, message: `Merged ${cols.length} columns into “${colName}”`, changed: table.rows.length }
}

/* ------------------------------------------------------------------ */
/* Clean                                                              */
/* ------------------------------------------------------------------ */

export type TextTransform = 'trim' | 'collapse' | 'upper' | 'lower' | 'title'

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-_/(."'])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())

const TRANSFORMS: Record<TextTransform, (s: string) => string> = {
  trim: (s) => s.trim(),
  collapse: (s) => s.replace(/\s+/g, ' ').trim(),
  upper: (s) => s.toUpperCase(),
  lower: (s) => s.toLowerCase(),
  title: titleCase,
}

/** Apply a text transform to string cells of the given columns (null = all). */
export function transformText(table: Table, cols: number[] | null, kind: TextTransform): OpResult {
  const fn = TRANSFORMS[kind]
  const targets = cols ?? table.columns.map((_, i) => i)
  let changed = 0
  const rows = table.rows.map((r) => {
    let copy: Cell[] | null = null
    for (const c of targets) {
      const v = r[c]
      if (typeof v !== 'string') continue
      const next = fn(v)
      if (next === v) continue
      copy ??= r.slice()
      copy[c] = next === '' ? null : next
      changed++
    }
    return copy ?? r
  })
  return { table: withRows(table, rows), message: `Updated ${changed.toLocaleString('en-US')} cell${changed === 1 ? '' : 's'}`, changed }
}

export function removeEmptyRows(table: Table): OpResult {
  const rows = table.rows.filter((r) => r.some((v) => !isBlank(v)))
  const removed = table.rows.length - rows.length
  return { table: withRows(table, rows), message: `Removed ${removed.toLocaleString('en-US')} empty row${removed === 1 ? '' : 's'}`, changed: removed }
}

export function removeEmptyColumns(table: Table): OpResult {
  const empty = table.columns.map((_, c) => c).filter((c) => table.rows.every((r) => isBlank(r[c] ?? null)))
  if (!empty.length) return { table, message: 'No empty columns', changed: 0 }
  const r = deleteColumns(table, empty)
  return { ...r, message: `Removed ${empty.length} empty column${empty.length === 1 ? '' : 's'}` }
}

export type FillMode = 'value' | 'previous' | 'next'

export function fillEmpty(table: Table, col: number, mode: FillMode, value = ''): OpResult {
  const n = table.rows.length
  const fills: Cell[] = new Array(n)
  if (mode === 'value') {
    const v = cellFromText(value)
    for (let i = 0; i < n; i++) fills[i] = v
  } else if (mode === 'previous') {
    let last: Cell = null
    for (let i = 0; i < n; i++) {
      const v = table.rows[i][col] ?? null
      if (!isBlank(v)) last = v
      fills[i] = last
    }
  } else {
    let next: Cell = null
    for (let i = n - 1; i >= 0; i--) {
      const v = table.rows[i][col] ?? null
      if (!isBlank(v)) next = v
      fills[i] = next
    }
  }
  let changed = 0
  const rows = table.rows.map((r, i) => {
    if (!isBlank(r[col] ?? null) || fills[i] === null) return r
    const copy = r.slice()
    copy[col] = fills[i]
    changed++
    return copy
  })
  return { table: withRows(table, rows), message: `Filled ${changed.toLocaleString('en-US')} empty cell${changed === 1 ? '' : 's'}`, changed }
}

/** Standardise dates in a column to ISO YYYY-MM-DD. */
export function standardizeDates(table: Table, col: number, order: DayOrder): OpResult {
  const r = changeType(table, col, 'date', order)
  return { ...r, message: r.message.replace('to ISO dates', 'to YYYY-MM-DD') }
}

/** Normalise messy numbers ("$1,234.50", "(15)", "12%") in a column. */
export function normalizeNumbers(table: Table, col: number): OpResult {
  return changeType(table, col, 'number')
}

/* ------------------------------------------------------------------ */
/* Column statistics                                                  */
/* ------------------------------------------------------------------ */

export interface ColumnStats {
  count: number
  empty: number
  distinct: number
  numeric: number
  min: number | null
  max: number | null
  sum: number
  avg: number | null
  /** Shortest/longest text for non-numeric columns. */
  minText: string | null
  maxText: string | null
}

export function columnStats(rows: Cell[][], col: number, view?: number[]): ColumnStats {
  const distinct = new Set<Cell>()
  let empty = 0
  let numeric = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  let minText: string | null = null
  let maxText: string | null = null
  const n = view ? view.length : rows.length
  for (let k = 0; k < n; k++) {
    const v = rows[view ? view[k] : k][col] ?? null
    if (isBlank(v)) {
      empty++
      continue
    }
    distinct.add(v)
    const num = toNum(v)
    if (num !== null) {
      numeric++
      sum += num
      if (num < min) min = num
      if (num > max) max = num
    }
  }
  if (numeric < n - empty) {
    // Text extremes over distinct values only (far fewer collator calls).
    const cmp = distinct.size > COLLATE_LIMIT ? plainCompare : compareCells
    for (const v of distinct) {
      if (toNum(v) !== null) continue
      const s = cellText(v)
      if (minText === null || cmp(s, minText) < 0) minText = s
      if (maxText === null || cmp(s, maxText) > 0) maxText = s
    }
  }
  return {
    count: n,
    empty,
    distinct: distinct.size,
    numeric,
    min: numeric ? min : null,
    max: numeric ? max : null,
    sum: round(sum),
    avg: numeric ? round(sum / numeric) : null,
    minText,
    maxText,
  }
}

/* ------------------------------------------------------------------ */
/* View computation (filter → search → sort), chunked for big tables  */
/* ------------------------------------------------------------------ */

export interface ViewSpec {
  filter: FilterSpec
  search: string
  sort: SortKey[]
}

const CHUNK = 100_000

/**
 * Compute the visible row indices. Yields between chunks so async callers
 * can keep the UI responsive; returns null when every row is visible in
 * original order (no index array needed).
 */
export function* viewSteps(table: Table, spec: ViewSpec): Generator<number, number[] | null, void> {
  const f = compileFilter(table.columns, spec.filter)
  if (!f.ok) throw new Error(f.error)
  const search = searchPredicate(spec.search)
  const tests = [f.test, search].filter((t): t is RowPredicate => t !== null)
  const sorting = spec.sort.some((k) => table.columns.includes(k.column))
  if (!tests.length && !sorting) return null
  let indices: number[] | undefined
  if (tests.length) {
    const test = tests.length === 1 ? tests[0] : (r: Cell[]) => tests.every((t) => t(r))
    indices = []
    const n = table.rows.length
    for (let start = 0; start < n; start += CHUNK) {
      const end = Math.min(n, start + CHUNK)
      for (let i = start; i < end; i++) if (test(table.rows[i])) indices.push(i)
      if (end < n) yield end / n
    }
  }
  if (sorting) {
    yield 1
    indices = sortIndices(table, spec.sort, indices)
  }
  return indices ?? null
}

export function computeViewSync(table: Table, spec: ViewSpec): number[] | null {
  const gen = viewSteps(table, spec)
  for (;;) {
    const s = gen.next()
    if (s.done) return s.value
  }
}

export async function computeViewAsync(table: Table, spec: ViewSpec, isCancelled: () => boolean, onProgress?: (p: number) => void): Promise<number[] | null | undefined> {
  const gen = viewSteps(table, spec)
  for (;;) {
    const s = gen.next()
    if (s.done) return s.value
    onProgress?.(s.value)
    await new Promise((r) => setTimeout(r))
    if (isCancelled()) return undefined
  }
}

/** Materialise a view into a table (rows are shared, not copied). */
export function viewTable(table: Table, view: number[] | null | undefined, name = table.name): Table {
  return { name, columns: table.columns, rows: view ? view.map((i) => table.rows[i]) : table.rows }
}
