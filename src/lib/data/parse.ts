import Papa from 'papaparse'
import { baseName, extName } from '../format'
import { coerceNumbers, uniqueColumns } from './infer'
import type { Cell, Table } from './types'

export const DATA_ACCEPT = '.csv,.tsv,.txt,.xlsx,.xls,.xlsm,.ods,.json,.ndjson,.jsonl'
export const SPREADSHEET_EXT = ['xlsx', 'xls', 'xlsm', 'ods']

export interface ParseOptions {
  /** CSV delimiter; auto-detected when omitted. */
  delimiter?: string
  /** First row holds column names (default true). */
  header?: boolean
  /** Convert numeric columns to numbers (default true). */
  coerce?: boolean
}

/** Parse any supported data file. Spreadsheets may return several sheets. */
export async function parseFile(file: File, opts: ParseOptions = {}): Promise<Table[]> {
  const ext = extName(file.name)
  if (SPREADSHEET_EXT.includes(ext)) return parseWorkbook(await file.arrayBuffer(), baseName(file.name), opts)
  if (ext === 'json' || ext === 'ndjson' || ext === 'jsonl') {
    const text = await file.text()
    return [jsonToTable(ext === 'json' ? JSON.parse(text) : parseNdjson(text), baseName(file.name))]
  }
  return [await parseCsvFile(file, { delimiter: ext === 'tsv' ? '\t' : opts.delimiter, ...opts })]
}

function parseNdjson(text: string): unknown[] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l)
      } catch {
        throw new Error(`Line ${i + 1} is not valid JSON.`)
      }
    })
}

/** CSV/TSV from a File, parsed in a Web Worker so big files don't freeze the page. */
export function parseCsvFile(file: File, opts: ParseOptions = {}): Promise<Table> {
  return new Promise((resolve, reject) => {
    const rows: Cell[][] = []
    Papa.parse<string[]>(file, {
      worker: file.size > 2 * 1024 * 1024,
      delimiter: opts.delimiter ?? '',
      skipEmptyLines: 'greedy',
      chunk: (res) => {
        for (const r of res.data) rows.push(r)
      },
      complete: () => {
        try {
          resolve(finishTable(rows, baseName(file.name), opts))
        } catch (e) {
          reject(e)
        }
      },
      error: (err) => reject(new Error(`Could not read ${file.name}: ${err.message}`)),
    })
  })
}

/** CSV/TSV from a string. */
export function parseCsvText(text: string, name = 'data', opts: ParseOptions = {}): Table {
  const res = Papa.parse<string[]>(text.trim(), { delimiter: opts.delimiter ?? '', skipEmptyLines: 'greedy' })
  if (res.errors.length && !res.data.length) throw new Error(res.errors[0].message)
  return finishTable(res.data as Cell[][], name, opts)
}

function finishTable(raw: Cell[][], name: string, opts: ParseOptions): Table {
  if (!raw.length) return { name, columns: [], rows: [] }
  const header = opts.header ?? true
  const width = raw.reduce((m, r) => Math.max(m, r.length), 0)
  const columns = header ? uniqueColumns(Array.from({ length: width }, (_, i) => raw[0][i])) : Array.from({ length: width }, (_, i) => `column_${i + 1}`)
  const body = header ? raw.slice(1) : raw
  for (const r of body) {
    for (let i = 0; i < width; i++) {
      const v = r[i]
      r[i] = v === undefined || v === '' ? null : v
    }
    r.length = width
  }
  const table = { name, columns, rows: body }
  return opts.coerce === false ? table : coerceNumbers(table)
}

/** Read every sheet of an Excel/ODS workbook. */
export async function parseWorkbook(buf: ArrayBuffer, name: string, opts: ParseOptions = {}): Promise<Table[]> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buf, { type: 'array', cellDates: true, dense: true })
  return wb.SheetNames.map((sheet) => {
    const ws = wb.Sheets[sheet]
    const raw = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: false }) as unknown[][]
    const rows: Cell[][] = raw.map((r) =>
      r.map((v) => {
        if (v instanceof Date) return isNaN(v.getTime()) ? null : toIsoLocal(v)
        if (v === undefined || v === '') return null
        return v as Cell
      }),
    )
    const t = finishTable(rows, wb.SheetNames.length > 1 ? `${name} – ${sheet}` : name, { ...opts, coerce: false })
    return opts.coerce === false ? t : coerceNumbers(t)
  })
}

/** Dates from Excel: drop the time part when it is midnight. */
function toIsoLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) return date
  return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** Flatten nested objects into dotted keys: {a:{b:1}} → {"a.b": 1}. Arrays become JSON text. */
export function flattenObject(obj: unknown, prefix = '', out: Record<string, Cell> = {}): Record<string, Cell> {
  if (obj === null || typeof obj !== 'object') {
    out[prefix || 'value'] = obj as Cell
    return out
  }
  if (Array.isArray(obj)) {
    out[prefix || 'value'] = JSON.stringify(obj)
    return out
  }
  const entries = Object.entries(obj as Record<string, unknown>)
  if (!entries.length && prefix) out[prefix] = null
  for (const [k, v] of entries) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) flattenObject(v, key, out)
    else if (Array.isArray(v)) out[key] = JSON.stringify(v)
    else out[key] = (v === undefined ? null : v) as Cell
  }
  return out
}

/** Array of objects (or arrays, or a single object) → Table. */
export function jsonToTable(data: unknown, name = 'data'): Table {
  let list: unknown[]
  if (Array.isArray(data)) list = data
  else if (data && typeof data === 'object') {
    // { "items": [...] } → use the first array-valued property, else wrap.
    const arr = Object.values(data as Record<string, unknown>).find(Array.isArray)
    list = (arr as unknown[] | undefined) ?? [data]
  } else list = [data]

  if (list.length && list.every(Array.isArray)) {
    const [head, ...rest] = list as unknown[][]
    return { name, columns: uniqueColumns(head), rows: rest.map((r) => r.map((v) => (v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : (v as Cell)))) }
  }

  const flat = list.map((item) => flattenObject(item))
  const columns: string[] = []
  const seen = new Set<string>()
  for (const r of flat)
    for (const k of Object.keys(r))
      if (!seen.has(k)) {
        seen.add(k)
        columns.push(k)
      }
  return { name, columns, rows: flat.map((r) => columns.map((c) => (c in r ? r[c] : null))) }
}
