/**
 * DuckDB-WASM integration for the SQL workbench.
 *
 * The top half of this file is pure (identifier sanitising, SQL splitting,
 * Arrow → Cell conversion, column planning) and unit-tested without DuckDB.
 * The engine itself is loaded lazily with a dynamic import, once per tab.
 */
import { Bool, Float64, Table as ArrowTable, Utf8, makeData, makeVector, tableToIPC, type Vector } from 'apache-arrow'
import type { AsyncDuckDB, AsyncDuckDBConnection } from '@duckdb/duckdb-wasm'
import type { Cell, Table } from '@/lib/data/types'

/* ------------------------------------------------------------------ */
/* Identifiers                                                         */
/* ------------------------------------------------------------------ */

const RESERVED = new Set(
  'all analyse analyze and any array as asc asymmetric both case cast check collate column constraint create default deferrable desc describe distinct do else end except false fetch for foreign from grant group having in initially intersect into lateral leading limit offset on only or order placing primary references returning select show some summarize symmetric table then to trailing true union unique using variadic when where window with pivot unpivot qualify'.split(
    ' ',
  ),
)

/** Turn any label into a plain, unquoted-safe SQL identifier: "Sales 2025 (EU)" → "sales_2025_eu". */
export function sanitizeIdentifier(name: string, fallback = 'data'): string {
  let s = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!s) s = fallback
  if (/^\d/.test(s)) s = `t_${s}`
  if (RESERVED.has(s)) s = `${s}_t`
  return s.slice(0, 63)
}

/** Make names unique, case-insensitively (DuckDB identifiers are case-insensitive): a, A, a → a, A_2, a_3. */
export function uniqueIdentifiers(names: string[], taken: Iterable<string> = []): string[] {
  const used = new Set(Array.from(taken, (n) => n.toLowerCase()))
  return names.map((raw) => {
    const base = raw || 'column'
    let name = base
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}_${k}`
    used.add(name.toLowerCase())
    return name
  })
}

/**
 * Assign a stable table name to each dataset. A dataset keeps its previous
 * name while that still fits its (sanitised) dataset name, so removing one
 * dataset never renames another.
 */
export function assignTableNames(datasets: { id: string; name: string }[], previous: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const out = new Map<string, string>()
  const used = new Set<string>()
  for (const d of datasets) {
    const prev = previous.get(d.id)
    const base = sanitizeIdentifier(d.name)
    if (prev && (prev === base || new RegExp(`^${base}_\\d+$`).test(prev)) && !used.has(prev.toLowerCase())) {
      out.set(d.id, prev)
      used.add(prev.toLowerCase())
    }
  }
  for (const d of datasets) {
    if (out.has(d.id)) continue
    const [name] = uniqueIdentifiers([sanitizeIdentifier(d.name)], used)
    used.add(name.toLowerCase())
    out.set(d.id, name)
  }
  return out
}

export const quoteIdent = (s: string) => `"${s.replace(/"/g, '""')}"`
export const quoteLiteral = (s: string) => `'${s.replace(/'/g, "''")}'`
/** Quote only when needed, for inserting names into the editor. */
export const identForEditor = (s: string) => (/^[a-z_][a-z0-9_]*$/.test(s) && !RESERVED.has(s) ? s : quoteIdent(s))

/* ------------------------------------------------------------------ */
/* SQL splitting                                                       */
/* ------------------------------------------------------------------ */

/** Split a script into statements on `;`, respecting quotes, comments and $$ blocks. Drops empty/comment-only statements. */
export function splitSql(sql: string): string[] {
  const out: string[] = []
  let start = 0
  let i = 0
  let hasCode = false
  const n = sql.length
  const push = (end: number) => {
    const stmt = sql.slice(start, end).trim()
    if (hasCode && stmt) out.push(stmt)
    hasCode = false
  }
  while (i < n) {
    const c = sql[i]
    const next = sql[i + 1]
    if (c === '-' && next === '-') {
      const e = sql.indexOf('\n', i)
      i = e === -1 ? n : e + 1
    } else if (c === '/' && next === '*') {
      const e = sql.indexOf('*/', i + 2)
      i = e === -1 ? n : e + 2
    } else if (c === "'" || c === '"') {
      hasCode = true
      i++
      while (i < n) {
        if (sql[i] === c) {
          if (sql[i + 1] === c) i += 2
          else break
        } else i++
      }
      i++
    } else if (c === '$' && next === '$') {
      hasCode = true
      const e = sql.indexOf('$$', i + 2)
      i = e === -1 ? n : e + 2
    } else if (c === ';') {
      push(i)
      i++
      start = i
    } else {
      if (!/\s/.test(c)) hasCode = true
      i++
    }
  }
  push(n)
  return out
}

/* ------------------------------------------------------------------ */
/* Arrow → Cell conversion                                             */
/* ------------------------------------------------------------------ */

/** Arrow type ids (stable across apache-arrow versions). */
export const ArrowType = {
  Null: 1,
  Int: 2,
  Float: 3,
  Binary: 4,
  Utf8: 5,
  Bool: 6,
  Decimal: 7,
  Date: 8,
  Time: 9,
  Timestamp: 10,
  Interval: 11,
  List: 12,
  Struct: 13,
  Union: 14,
  FixedSizeBinary: 15,
  FixedSizeList: 16,
  Map: 17,
  Duration: 18,
  LargeBinary: 19,
  LargeUtf8: 20,
  Dictionary: -1,
} as const

/** Minimal structural views of Arrow objects, so tests need no Arrow tables and both Arrow versions fit. */
export interface ArrowTypeLike {
  typeId: number
  unit?: number
  timezone?: string | null
  scale?: number
  dictionary?: ArrowTypeLike
  toString(): string
}
export interface ArrowVectorLike {
  length: number
  get(i: number): unknown
  [Symbol.iterator](): Iterator<unknown>
}
export interface ArrowFieldLike {
  name: string
  type: ArrowTypeLike
}
export interface ArrowBatchLike {
  numRows: number
  schema: { fields: ArrowFieldLike[] }
  getChildAt(i: number): ArrowVectorLike | null
}

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER)

/** BigInt → number when it is exactly representable, else its decimal string. */
export function bigintToCell(v: bigint): number | string {
  return v <= MAX_SAFE && v >= MIN_SAFE ? Number(v) : v.toString()
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Epoch milliseconds → "YYYY-MM-DD". */
export function formatDate(ms: number): string {
  const d = new Date(ms)
  if (isNaN(d.getTime())) return String(ms)
  return d.toISOString().slice(0, 10)
}

/** Epoch milliseconds → "YYYY-MM-DD HH:MM:SS[.mmm]" (UTC); ISO with Z when the column is time-zone aware. */
export function formatTimestamp(ms: number, zoned = false): string {
  const d = new Date(ms)
  if (isNaN(d.getTime())) return String(ms)
  const iso = d.toISOString()
  const trimmed = iso.endsWith('.000Z') ? iso.slice(0, 19) : iso.slice(0, 23)
  return zoned ? `${trimmed}Z` : trimmed.replace('T', ' ')
}

/** Time-of-day value in the given Arrow time unit (0 s, 1 ms, 2 µs, 3 ns) → "HH:MM:SS[.ffffff]". */
export function formatTime(v: number | bigint, unit = 2): string {
  const perSecond = [1n, 1000n, 1_000_000n, 1_000_000_000n][unit] ?? 1_000_000n
  const big = typeof v === 'bigint' ? v : BigInt(Math.trunc(v))
  const secs = Number(big / perSecond)
  const frac = big % perSecond
  const base = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`
  if (frac === 0n) return base
  return `${base}.${frac.toString().padStart(String(perSecond).length - 1, '0').replace(/0+$/, '')}`
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
/** Binary → "\x0a1b…" (first 64 bytes). */
export function formatBinary(bytes: Uint8Array): string {
  const n = Math.min(bytes.length, 64)
  let s = '\\x'
  for (let i = 0; i < n; i++) s += HEX[bytes[i]]
  return bytes.length > n ? `${s}…` : s
}

function jsonReplacer(_key: string, v: unknown): unknown {
  if (typeof v === 'bigint') return bigintToCell(v)
  if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return Array.from(v as unknown as ArrayLike<number | bigint>, (x) => (typeof x === 'bigint' ? bigintToCell(x) : x))
  if (v instanceof Date) return v.toISOString()
  return v
}

/** Nested values (lists, structs, maps) → compact JSON text. */
export function nestedToText(v: unknown): string {
  try {
    return JSON.stringify(v, jsonReplacer) ?? String(v)
  } catch {
    return String(v)
  }
}

/** Build a converter from raw Arrow values of one column to Cells. */
export function cellConverter(type: ArrowTypeLike): (v: unknown) => Cell {
  const id = type.typeId === ArrowType.Dictionary && type.dictionary ? type.dictionary.typeId : type.typeId
  const generic = (v: unknown): Cell => {
    if (v === null || v === undefined) return null
    switch (typeof v) {
      case 'string':
      case 'boolean':
        return v
      case 'number':
        return Number.isFinite(v) ? v : Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity'
      case 'bigint':
        return bigintToCell(v)
    }
    if (v instanceof Date) return isNaN(v.getTime()) ? null : formatTimestamp(v.getTime())
    if (v instanceof Uint8Array) return formatBinary(v)
    return nestedToText(v)
  }
  switch (id) {
    case ArrowType.Date:
      return (v) => (v === null || v === undefined ? null : typeof v === 'number' ? formatDate(v) : v instanceof Date ? formatDate(v.getTime()) : generic(v))
    case ArrowType.Timestamp: {
      const zoned = !!type.timezone
      return (v) => (v === null || v === undefined ? null : typeof v === 'number' ? formatTimestamp(v, zoned) : v instanceof Date ? formatTimestamp(v.getTime(), zoned) : generic(v))
    }
    case ArrowType.Time:
      return (v) => (typeof v === 'number' || typeof v === 'bigint' ? formatTime(v, type.unit ?? 2) : generic(v))
    case ArrowType.Decimal: {
      const scale = type.scale ?? 0
      return (v) => {
        if (typeof v === 'number' || v === null || v === undefined) return generic(v)
        // Raw decimal (when not cast to double): render its digits with the scale applied.
        const digits = String(v)
        if (!/^-?\d+$/.test(digits) || scale === 0) return digits
        const neg = digits.startsWith('-')
        const abs = (neg ? digits.slice(1) : digits).padStart(scale + 1, '0')
        const text = `${neg ? '-' : ''}${abs.slice(0, -scale)}.${abs.slice(-scale)}`
        const num = Number(text)
        return Number.isFinite(num) && String(num) === text.replace(/\.?0+$/, '') ? num : text
      }
    }
    default:
      return generic
  }
}

/** Short SQL-ish type label from an Arrow type, for result headers. */
export function arrowTypeLabel(type: ArrowTypeLike): string {
  return type.toString()
}

/** Accumulates Arrow record batches into a row-major Table, with a row cap. */
export class ResultCollector {
  columns: string[] = []
  types: string[] = []
  rows: Cell[][] = []
  truncated = false
  private converters: ((v: unknown) => Cell)[] = []
  private readonly maxRows: number
  constructor(maxRows: number) {
    this.maxRows = maxRows
  }

  setSchema(fields: ArrowFieldLike[]) {
    if (this.columns.length || !fields.length) return
    this.columns = fields.map((f) => f.name)
    this.types = fields.map((f) => arrowTypeLabel(f.type))
    this.converters = fields.map((f) => cellConverter(f.type))
  }

  get full(): boolean {
    return this.rows.length >= this.maxRows
  }

  add(batch: ArrowBatchLike) {
    this.setSchema(batch.schema.fields)
    const room = this.maxRows - this.rows.length
    if (room <= 0) {
      if (batch.numRows) this.truncated = true
      return
    }
    const n = Math.min(batch.numRows, room)
    if (batch.numRows > room) this.truncated = true
    const start = this.rows.length
    for (let r = 0; r < n; r++) this.rows.push(new Array<Cell>(this.columns.length))
    for (let c = 0; c < this.columns.length; c++) {
      const vec = batch.getChildAt(c)
      const conv = this.converters[c]
      if (!vec) {
        for (let r = 0; r < n; r++) this.rows[start + r][c] = null
        continue
      }
      let r = 0
      for (const v of vec) {
        if (r >= n) break
        this.rows[start + r][c] = conv(v)
        r++
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Dataset → DuckDB column planning                                    */
/* ------------------------------------------------------------------ */

export type SqlKind = 'BIGINT' | 'DOUBLE' | 'BOOLEAN' | 'DATE' | 'TIMESTAMP' | 'VARCHAR'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TS_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?Z?$/
const NUM_RE = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/
const BOOL_RE = /^(true|false)$/i
const INT_LIMIT = 2 ** 53

/** Decide the DuckDB type for one column by scanning every value (exact, O(n)). */
export function planColumn(rows: Cell[][], col: number): SqlKind {
  let num = true
  let int = true
  let bool = true
  let date = true
  let ts = true
  let seen = 0
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i][col]
    if (v === null || v === undefined || v === '') continue
    seen++
    if (typeof v === 'number') {
      bool = date = ts = false
      if (!Number.isFinite(v)) num = int = false
      else if (!Number.isInteger(v) || Math.abs(v) >= INT_LIMIT) int = false
    } else if (typeof v === 'boolean') {
      num = int = date = ts = false
    } else {
      const s = v.trim()
      if (num && NUM_RE.test(s) && !/^[-+]?0\d/.test(s)) {
        bool = date = ts = false
        if (!/^[-+]?\d+$/.test(s) || Math.abs(Number(s)) >= INT_LIMIT) int = false
      } else {
        num = int = false
        if (bool && !BOOL_RE.test(s)) bool = false
        if (date && !DATE_RE.test(s)) date = false
        if (ts && !TS_RE.test(s) && !DATE_RE.test(s)) ts = false
      }
    }
    if (!num && !bool && !date && !ts) return 'VARCHAR'
  }
  if (seen === 0) return 'VARCHAR'
  if (num) return int ? 'BIGINT' : 'DOUBLE'
  if (bool) return 'BOOLEAN'
  if (date) return 'DATE'
  if (ts) return 'TIMESTAMP'
  return 'VARCHAR'
}

/** Convert one cell for an Arrow staging column of the given kind. */
export function stageValue(v: Cell, kind: SqlKind): number | boolean | string | null {
  if (v === null || v === undefined || v === '') return null
  switch (kind) {
    case 'BIGINT':
    case 'DOUBLE':
      return typeof v === 'number' ? v : Number(String(v).trim())
    case 'BOOLEAN':
      return typeof v === 'boolean' ? v : String(v).trim().toLowerCase() === 'true'
    default:
      return typeof v === 'string' ? v : String(v)
  }
}

/* ------------------------------------------------------------------ */
/* Engine (lazy singleton)                                             */
/* ------------------------------------------------------------------ */

type DuckModule = typeof import('@duckdb/duckdb-wasm')

export interface DuckEngine {
  mod: DuckModule
  db: AsyncDuckDB
  /** Connection for user queries. */
  conn: AsyncDuckDBConnection
  /** Separate connection for registering datasets, so syncing never waits on a long query. */
  sys: AsyncDuckDBConnection
  version: string
}

export interface LoadProgress {
  phase: 'download' | 'start'
  loaded: number
  total: number
}

let engine: Promise<DuckEngine> | null = null
let ready: DuckEngine | null = null

export const engineReady = () => ready

/** Load DuckDB once per tab. Retries cleanly after a failure. */
export function loadEngine(onProgress?: (p: LoadProgress) => void): Promise<DuckEngine> {
  if (engine) return engine
  engine = (async () => {
    const mod = await import('@duckdb/duckdb-wasm')
    const bundle = await mod.selectBundle(mod.getJsDelivrBundles())
    if (!bundle.mainWorker) throw new Error('No DuckDB worker bundle is available for this browser.')
    // Cross-origin workers aren't allowed, so start a same-origin Blob worker that imports the CDN script.
    const workerUrl = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(bundle.mainWorker)});`], { type: 'text/javascript' }))
    const worker = new Worker(workerUrl)
    const db = new mod.AsyncDuckDB(new mod.VoidLogger(), worker)
    try {
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker, (p) => onProgress?.({ phase: 'download', loaded: p.bytesLoaded, total: p.bytesTotal }))
    } finally {
      URL.revokeObjectURL(workerUrl)
    }
    onProgress?.({ phase: 'start', loaded: 1, total: 1 })
    await db.open({ query: { castDecimalToDouble: true, castBigIntToDouble: false } })
    const conn = await db.connect()
    const sys = await db.connect()
    const version = await db.getVersion()
    ready = { mod, db, conn, sys, version }
    return ready
  })()
  engine.catch(() => {
    engine = null
  })
  return engine
}

/* ------------------------------------------------------------------ */
/* Dataset registration                                                */
/* ------------------------------------------------------------------ */

export interface DatasetSource {
  id: string
  name: string
  columns: string[]
  rows: Cell[][]
}

export interface TableMapping {
  datasetId: string
  datasetName: string
  table: string
  rows: number
}

interface Registered {
  table: string
  rows: Cell[][]
  columns: string[]
}

const registered = new Map<string, Registered>()
let queue: Promise<unknown> = Promise.resolve()
const CHUNK = 100_000

/** Run DuckDB maintenance operations one at a time. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn, fn)
  queue = p.catch(() => undefined)
  return p
}

const encoder = new TextEncoder()

/**
 * Build one Arrow column straight from row-major cells. Hand-rolled buffers
 * are ~10× faster than Arrow's generic builders for large string columns.
 */
export function columnVector(rows: Cell[][], col: number, start: number, end: number, kind: SqlKind): Vector {
  const n = end - start
  const valid = new Uint8Array((n + 7) >> 3)
  let nulls = 0
  if (kind === 'BIGINT' || kind === 'DOUBLE' || kind === 'BOOLEAN') {
    const isBool = kind === 'BOOLEAN'
    const nums = isBool ? null : new Float64Array(n)
    const bits = isBool ? new Uint8Array((n + 7) >> 3) : null
    for (let i = 0; i < n; i++) {
      const v = stageValue(rows[start + i][col] ?? null, kind)
      if (v === null || (typeof v === 'number' && !Number.isFinite(v))) {
        nulls++
        continue
      }
      valid[i >> 3] |= 1 << (i & 7)
      if (bits) {
        if (v === true) bits[i >> 3] |= 1 << (i & 7)
      } else nums![i] = v as number
    }
    const nullBitmap = nulls ? valid : undefined
    return isBool ? makeVector(makeData({ type: new Bool(), length: n, nullCount: nulls, nullBitmap, data: bits! })) : makeVector(makeData({ type: new Float64(), length: n, nullCount: nulls, nullBitmap, data: nums! }))
  }
  const offsets = new Int32Array(n + 1)
  let buf = new Uint8Array(Math.max(1024, n * 16))
  let pos = 0
  for (let i = 0; i < n; i++) {
    const v = rows[start + i][col] ?? null
    if (v === null || v === '') {
      if (v === null) nulls++
      else valid[i >> 3] |= 1 << (i & 7)
      offsets[i + 1] = pos
      continue
    }
    valid[i >> 3] |= 1 << (i & 7)
    const s = typeof v === 'string' ? v : String(v)
    if (pos + s.length * 3 > buf.length) {
      const next = new Uint8Array(Math.max(buf.length * 2, pos + s.length * 3))
      next.set(buf.subarray(0, pos))
      buf = next
    }
    pos += encoder.encodeInto(s, buf.subarray(pos)).written
    offsets[i + 1] = pos
  }
  return makeVector(makeData({ type: new Utf8(), length: n, nullCount: nulls, nullBitmap: nulls ? valid : undefined, valueOffsets: offsets, data: buf.subarray(0, pos) }))
}

async function createTable(e: DuckEngine, table: string, ds: DatasetSource) {
  const cols = uniqueIdentifiers(ds.columns.map((c) => c || 'column'))
  const kinds = ds.columns.map((_, c) => planColumn(ds.rows, c))
  const target = quoteIdent(table)
  await e.sys.query(`DROP TABLE IF EXISTS ${target}`)
  if (!ds.rows.length || !cols.length) {
    const defs = cols.map((c, i) => `${quoteIdent(c)} ${kinds[i]}`).join(', ')
    await e.sys.query(`CREATE TABLE ${target} (${defs || '"empty" VARCHAR'})`)
    return
  }
  // Stage through Arrow IPC (fast, typed, no CSV re-parsing), in chunks to bound memory.
  const stage = `__stage_${table}`
  await e.sys.query(`DROP TABLE IF EXISTS ${quoteIdent(stage)}`)
  for (let start = 0; start < ds.rows.length; start += CHUNK) {
    const end = Math.min(ds.rows.length, start + CHUNK)
    const vectors: Record<string, Vector> = {}
    kinds.forEach((kind, c) => {
      vectors[`c${c}`] = columnVector(ds.rows, c, start, end, kind)
    })
    const ipc = tableToIPC(new ArrowTable(vectors), 'stream')
    await e.sys.insertArrowFromIPCStream(ipc, { name: stage, create: start === 0 })
    // Yield so the UI stays responsive between chunks.
    await new Promise((r) => setTimeout(r, 0))
  }
  const select = (dates: boolean) =>
    cols
      .map((name, c) => {
        const kind = kinds[c]
        const expr = kind === 'VARCHAR' || kind === 'DOUBLE' || kind === 'BOOLEAN' || ((kind === 'DATE' || kind === 'TIMESTAMP') && !dates) ? `c${c}` : `CAST(c${c} AS ${kind})`
        return `${expr} AS ${quoteIdent(name)}`
      })
      .join(', ')
  try {
    await e.sys.query(`CREATE TABLE ${target} AS SELECT ${select(true)} FROM ${quoteIdent(stage)}`)
  } catch {
    // An out-of-range date (e.g. 2025-02-30): keep date columns as text instead of failing.
    await e.sys.query(`CREATE TABLE ${target} AS SELECT ${select(false)} FROM ${quoteIdent(stage)}`)
  } finally {
    await e.sys.query(`DROP TABLE IF EXISTS ${quoteIdent(stage)}`)
  }
}

/**
 * Mirror the shared datasets into DuckDB tables: create new ones, recreate
 * changed ones, drop removed ones. Unchanged datasets are skipped (compared
 * by array identity, which the store replaces on every edit).
 */
export function syncDatasets(e: DuckEngine, datasets: DatasetSource[]): Promise<TableMapping[]> {
  return serial(async () => {
    const prev = new Map(Array.from(registered, ([id, r]) => [id, r.table]))
    const names = assignTableNames(datasets, prev)
    const ids = new Set(datasets.map((d) => d.id))
    for (const [id, r] of registered) {
      if (!ids.has(id) || names.get(id) !== r.table) {
        await e.sys.query(`DROP TABLE IF EXISTS ${quoteIdent(r.table)}`)
        registered.delete(id)
      }
    }
    for (const ds of datasets) {
      const table = names.get(ds.id)!
      const cur = registered.get(ds.id)
      if (cur && cur.rows === ds.rows && cur.columns === ds.columns && cur.table === table) continue
      await createTable(e, table, ds)
      registered.set(ds.id, { table, rows: ds.rows, columns: ds.columns })
    }
    return datasets.map((d) => ({ datasetId: d.id, datasetName: d.name, table: names.get(d.id)!, rows: d.rows.length }))
  })
}

/* ------------------------------------------------------------------ */
/* Files opened directly into DuckDB                                   */
/* ------------------------------------------------------------------ */

export const DUCK_FILE_ACCEPT = '.csv,.tsv,.txt,.parquet,.json,.ndjson,.jsonl'
export interface DuckFile {
  name: string
  size: number
  kind: 'csv' | 'parquet' | 'json'
}

const files: DuckFile[] = []
export const registeredFiles = (): DuckFile[] => [...files]

export function fileKind(name: string): DuckFile['kind'] | null {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (ext === 'parquet') return 'parquet'
  if (ext === 'json' || ext === 'ndjson' || ext === 'jsonl') return 'json'
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') return 'csv'
  return null
}

/** Reader expression for a registered file, e.g. read_parquet('x.parquet'). */
export function fileReader(f: Pick<DuckFile, 'name' | 'kind'>): string {
  const lit = quoteLiteral(f.name)
  return f.kind === 'parquet' ? `read_parquet(${lit})` : f.kind === 'json' ? `read_json_auto(${lit})` : `read_csv(${lit})`
}

/** Make a registered file name unique and free of quotes/slashes; keeps the extension. */
export function uniqueFileName(name: string, taken: string[]): string {
  const clean = name.replace(/['"\\/]/g, '_')
  const dot = clean.lastIndexOf('.')
  const stem = dot > 0 ? clean.slice(0, dot) : clean
  const ext = dot > 0 ? clean.slice(dot) : ''
  const used = new Set(taken.map((t) => t.toLowerCase()))
  let out = clean
  for (let k = 2; used.has(out.toLowerCase()); k++) out = `${stem}_${k}${ext}`
  return out
}

/** Register a browser File with DuckDB so it can be queried by name without loading it into memory. */
export function registerFile(e: DuckEngine, file: File): Promise<DuckFile> {
  return serial(async () => {
    const kind = fileKind(file.name)
    if (!kind) throw new Error(`${file.name}: DuckDB can read CSV, TSV, Parquet and JSON files here.`)
    const name = uniqueFileName(file.name, files.map((f) => f.name))
    await e.db.registerFileHandle(name, file, e.mod.DuckDBDataProtocol.BROWSER_FILEREADER, true)
    const entry: DuckFile = { name, size: file.size, kind }
    files.push(entry)
    return entry
  })
}

export function dropFile(e: DuckEngine, name: string): Promise<void> {
  return serial(async () => {
    await e.db.dropFile(name)
    const i = files.findIndex((f) => f.name === name)
    if (i >= 0) files.splice(i, 1)
  })
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export interface QueryResult {
  columns: string[]
  types: string[]
  rows: Cell[][]
  truncated: boolean
}

/** DuckDB sometimes reports errors as JSON ({exception_type, exception_message}); turn them into readable text. */
export function duckErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const t = raw.trim()
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t) as { exception_type?: string; exception_message?: string }
      if (j.exception_message) return `${j.exception_type ? `${j.exception_type} Error: ` : ''}${j.exception_message}`
    } catch {
      // Not JSON after all.
    }
  }
  return raw
}

export class QueryCancelled extends Error {
  constructor() {
    super('Query cancelled.')
  }
}

/** Run one statement with streaming results, stopping at `maxRows`. `isCancelled` is checked between batches. */
export async function runStatement(e: DuckEngine, sql: string, maxRows: number, isCancelled: () => boolean): Promise<QueryResult> {
  const collector = new ResultCollector(maxRows)
  let reader: Awaited<ReturnType<AsyncDuckDBConnection['send']>>
  try {
    reader = await e.conn.send(sql, true)
  } catch (err) {
    if (isCancelled()) throw new QueryCancelled()
    throw err
  }
  if (!reader) throw new Error('The SQL engine stopped. Reload the page to restart it.')
  if (reader.schema) collector.setSchema(reader.schema.fields as unknown as ArrowFieldLike[])
  for (;;) {
    if (isCancelled()) {
      await e.conn.cancelSent().catch(() => false)
      throw new QueryCancelled()
    }
    const next = await reader.next()
    if (next.done) break
    collector.add(next.value as unknown as ArrowBatchLike)
    if (collector.full) {
      collector.truncated = true
      await e.conn.cancelSent().catch(() => false)
      break
    }
  }
  return { columns: collector.columns, types: collector.types, rows: collector.rows, truncated: collector.truncated }
}

/** Query on the maintenance connection, returning plain rows. */
/** Run a query and get its rows as a Parquet file. */
export async function queryToParquet(e: DuckEngine, sql: string): Promise<Blob> {
  const name = `export_${Date.now()}.parquet`
  await e.conn.query(`COPY (${sql.replace(/;\s*$/, '')}\n) TO ${quoteLiteral(name)} (FORMAT parquet, COMPRESSION zstd)`)
  try {
    const bytes = await e.db.copyFileToBuffer(name)
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.apache.parquet' })
  } finally {
    await e.db.dropFile(name)
  }
}

export async function sysQuery(e: DuckEngine, sql: string): Promise<Table> {
  const res = await e.sys.query(sql)
  const c = new ResultCollector(Number.MAX_SAFE_INTEGER)
  for (const b of res.batches) c.add(b as unknown as ArrowBatchLike)
  if (!c.columns.length) c.setSchema(res.schema.fields as unknown as ArrowFieldLike[])
  return { name: 'result', columns: c.columns, rows: c.rows }
}

export interface SchemaColumn {
  name: string
  type: string
}
export interface SchemaTable {
  name: string
  kind: 'table' | 'view'
  rows: number | null
  columns: SchemaColumn[]
}

/** All user tables and views with their columns and (estimated) row counts. */
export async function loadSchema(e: DuckEngine): Promise<SchemaTable[]> {
  const cols = await sysQuery(
    e,
    `SELECT c.table_name, c.column_name, c.data_type, t.table_type FROM information_schema.columns c JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema WHERE c.table_schema = 'main' AND c.table_name NOT LIKE '__stage_%' ORDER BY c.table_name, c.ordinal_position`,
  )
  const sizes = await sysQuery(e, `SELECT table_name, estimated_size FROM duckdb_tables() WHERE schema_name = 'main'`)
  const sizeMap = new Map(sizes.rows.map((r) => [String(r[0]), typeof r[1] === 'number' ? r[1] : Number(r[1])]))
  const out = new Map<string, SchemaTable>()
  for (const [table, column, type, ttype] of cols.rows) {
    const name = String(table)
    let t = out.get(name)
    if (!t) {
      t = { name, kind: ttype === 'VIEW' ? 'view' : 'table', rows: sizeMap.get(name) ?? null, columns: [] }
      out.set(name, t)
    }
    t.columns.push({ name: String(column), type: String(type) })
  }
  return [...out.values()]
}

/** Columns of a registered file (DESCRIBE). */
export async function describeFile(e: DuckEngine, f: DuckFile): Promise<SchemaColumn[]> {
  const t = await sysQuery(e, `DESCRIBE SELECT * FROM ${fileReader(f)}`)
  return t.rows.map((r) => ({ name: String(r[0]), type: String(r[1]) }))
}
