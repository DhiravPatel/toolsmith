/** JSON ↔ YAML / XML / CSV conversions. Pure — unit tested. */
import Papa from 'papaparse'
import { isScalar, parseAllDocuments, stringify as yamlStringify, YAMLError } from 'yaml'
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser'
import { jsonToTable } from '@/lib/data/parse'
import { isNumeric, uniqueColumns } from '@/lib/data/infer'
import type { Cell } from '@/lib/data/types'
import { parseJson, sortKeysDeep, stringify, type Indent, type JsonError } from './lib'

export type ConvertResult<Extra = object> = ({ ok: true; text: string } & Extra) | { ok: false; error: JsonError; source: 'json' | 'yaml' | 'xml' | 'csv' }

const fail = (source: 'json' | 'yaml' | 'xml' | 'csv', error: JsonError) => ({ ok: false as const, error, source })

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

// ── YAML ────────────────────────────────────────────────────────────────

export interface YamlOptions {
  indent: 2 | 4
  sortKeys: boolean
}

export function jsonToYaml(text: string, opts: YamlOptions): ConvertResult {
  const parsed = parseJson(text)
  if (!parsed.ok) return fail('json', parsed.error)
  const value = opts.sortKeys ? sortKeysDeep(parsed.value) : parsed.value
  try {
    return { ok: true, text: yamlStringify(value, { indent: opts.indent, lineWidth: 0, aliasDuplicateObjects: false }) }
  } catch (e) {
    return fail('json', { message: errorMessage(e) })
  }
}

export interface YamlToJsonOptions {
  indent: Indent
  sortKeys: boolean
}

/** YAML (one or many documents) → JSON. Several documents become an array. */
export function yamlToJson(text: string, opts: YamlToJsonOptions): ConvertResult<{ documents: number }> {
  try {
    const parsed = parseAllDocuments(text)
    const docs = Array.isArray(parsed) ? parsed : []
    for (const doc of docs) {
      const err = doc.errors[0]
      if (err) return fail('yaml', yamlError(err))
    }
    // A trailing "---" yields an empty document; drop empties after the first.
    const isEmpty = (c: unknown) => c === null || (isScalar(c) && c.value === null && c.source === '')
    const values = docs.filter((d, i) => i === 0 || !isEmpty(d.contents)).map((d) => d.toJS({ maxAliasCount: 1000 }) as unknown)
    const value = values.length === 0 ? null : values.length === 1 ? values[0] : values
    const out = opts.sortKeys ? sortKeysDeep(value) : value
    return { ok: true, text: stringify(toJsonSafe(out), opts.indent), documents: values.length }
  } catch (e) {
    return fail('yaml', e instanceof YAMLError ? yamlError(e) : { message: errorMessage(e) })
  }
}

function yamlError(e: YAMLError): JsonError {
  const pos = e.linePos?.[0]
  const message = e.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')
  return { message, line: pos?.line, column: pos?.col }
}

/** YAML can produce Maps, Sets, Dates and non-finite numbers — make them JSON-friendly. */
function toJsonSafe(v: unknown): unknown {
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [String(k), toJsonSafe(x)]))
  if (v instanceof Set) return [...v].map(toJsonSafe)
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString()
  if (typeof v === 'bigint') return Number(v)
  if (typeof v === 'number' && !Number.isFinite(v)) return String(v)
  if (Array.isArray(v)) return v.map(toJsonSafe)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toJsonSafe(x)]))
  return v
}

// ── XML ─────────────────────────────────────────────────────────────────

export interface XmlToJsonOptions {
  attrPrefix: string
  parseValues: boolean
  indent: Indent
}

export function xmlToJson(text: string, opts: XmlToJsonOptions): ConvertResult {
  const valid = XMLValidator.validate(text, { allowBooleanAttributes: true })
  if (valid !== true) {
    const { msg, line, col } = valid.err
    return fail('xml', { message: msg, line, column: col })
  }
  try {
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: opts.attrPrefix,
      allowBooleanAttributes: true,
      parseTagValue: opts.parseValues,
      parseAttributeValue: opts.parseValues,
      numberParseOptions: { hex: false, leadingZeros: false },
      ignoreDeclaration: true,
      ignorePiTags: true,
      trimValues: true,
      textNodeName: '#text',
    })
    return { ok: true, text: stringify(parser.parse(text) as unknown, opts.indent) }
  } catch (e) {
    return fail('xml', { message: errorMessage(e) })
  }
}

export interface JsonToXmlOptions {
  attrPrefix: string
  /** Element that wraps the document. Ignored when `autoRoot` finds a single top-level key. */
  rootName: string
  autoRoot: boolean
  pretty: boolean
  indent: Indent
  declaration: boolean
}

/** Make a string a valid XML element name. */
export function xmlName(name: string): string {
  let n = name.replace(/[^\w.\-:\u00b7\u00c0-\uffff]/g, '_')
  if (!/^[A-Za-z_:\u00c0-\uffff]/.test(n)) n = `_${n}`
  return n
}

function sanitizeNames(v: unknown, prefix: string): unknown {
  if (Array.isArray(v)) return v.map((x) => sanitizeNames(x, prefix))
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        if (k === '#text') return [k, x]
        if (prefix && k.startsWith(prefix)) return [prefix + xmlName(k.slice(prefix.length)), x]
        return [xmlName(k), sanitizeNames(x, prefix)]
      }),
    )
  }
  return v
}

export function jsonToXml(text: string, opts: JsonToXmlOptions): ConvertResult<{ root: string }> {
  const parsed = parseJson(text)
  if (!parsed.ok) return fail('json', parsed.error)
  const value = parsed.value
  const isObj = value !== null && typeof value === 'object' && !Array.isArray(value)
  const keys = isObj ? Object.keys(value as object) : []
  let doc: Record<string, unknown>
  let root: string
  if (opts.autoRoot && isObj && keys.length === 1 && !(opts.attrPrefix && keys[0].startsWith(opts.attrPrefix)) && keys[0] !== '#text' && !Array.isArray((value as Record<string, unknown>)[keys[0]])) {
    root = xmlName(keys[0])
    doc = value as Record<string, unknown>
  } else {
    root = xmlName(opts.rootName.trim() || 'root')
    doc = { [root]: Array.isArray(value) ? { item: value } : value }
  }
  try {
    const builder = new XMLBuilder({
      ignoreAttributes: false,
      attributeNamePrefix: opts.attrPrefix,
      textNodeName: '#text',
      format: opts.pretty,
      indentBy: opts.indent === 'tab' ? '\t' : ' '.repeat(opts.indent),
      suppressEmptyNode: true,
    })
    let xml = builder.build(sanitizeNames(doc, opts.attrPrefix)) as string
    xml = xml.replace(/\n$/, '')
    if (opts.declaration) xml = `<?xml version="1.0" encoding="UTF-8"?>${opts.pretty ? '\n' : ''}${xml}`
    return { ok: true, text: xml, root }
  } catch (e) {
    return fail('json', { message: errorMessage(e) })
  }
}

// ── CSV ─────────────────────────────────────────────────────────────────

export type Delimiter = ',' | ';' | '\t' | '|'

export interface CsvTable {
  columns: string[]
  rows: Cell[][]
}

export interface JsonToCsvOptions {
  delimiter: Delimiter
  header: boolean
}

/** Array of objects → CSV. Nested objects flatten to dotted keys; arrays become JSON text. */
export function jsonToCsv(text: string, opts: JsonToCsvOptions): ConvertResult<{ table: CsvTable }> {
  const parsed = parseJson(text)
  if (!parsed.ok) return fail('json', parsed.error)
  const v = parsed.value
  if (v === null || typeof v !== 'object') return fail('json', { message: 'Expected an array of objects (or an object), not a single value.' })
  const table = jsonToTable(v)
  const csv = Papa.unparse(
    { fields: table.columns, data: table.rows.map((r) => r.map((c) => (c === null ? '' : c))) },
    { delimiter: opts.delimiter, newline: '\n', header: opts.header },
  )
  return { ok: true, text: csv, table: { columns: table.columns, rows: table.rows } }
}

export interface CsvToJsonOptions {
  /** '' = auto-detect. */
  delimiter: Delimiter | ''
  header: boolean
  inferTypes: boolean
  unflatten: boolean
  indent: Indent
}

/** Convert a CSV cell string to a typed JSON value. */
export function inferValue(s: string): unknown {
  const t = s.trim()
  if (t === '') return null
  if (t === 'null' || t === 'NULL') return null
  if (t === 'true' || t === 'TRUE' || t === 'True') return true
  if (t === 'false' || t === 'FALSE' || t === 'False') return false
  if (isNumeric(t)) {
    const n = Number(t)
    // Keep huge integers (IDs) as text so they don't lose precision.
    if (Number.isFinite(n) && (!Number.isInteger(n) || Number.isSafeInteger(n))) return n
    return s
  }
  if ((t.startsWith('[') && t.endsWith(']')) || (t.startsWith('{') && t.endsWith('}'))) {
    try {
      return JSON.parse(t)
    } catch {
      return s
    }
  }
  return s
}

/** {"a.b": 1} → {a: {b: 1}}. Keys that would collide (a and a.b) keep the dotted key as-is. */
export function unflattenObject(flat: Record<string, unknown>): Record<string, unknown> {
  const keys = new Set(Object.keys(flat))
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.')
    const conflict = parts.some((p) => p === '') || parts.slice(0, -1).some((_, i) => keys.has(parts.slice(0, i + 1).join('.')))
    if (parts.length === 1 || conflict) {
      out[key] = value
      continue
    }
    let cur = out
    for (const p of parts.slice(0, -1)) {
      const next = cur[p]
      cur = (next && typeof next === 'object' ? next : (cur[p] = {})) as Record<string, unknown>
    }
    cur[parts[parts.length - 1]] = value
  }
  return out
}

export function csvToJson(text: string, opts: CsvToJsonOptions): ConvertResult<{ rows: number; warnings: string[]; delimiter: string; table: CsvTable }> {
  if (!text.trim()) return { ok: true, text: '[]', rows: 0, warnings: [], delimiter: opts.delimiter || ',', table: { columns: [], rows: [] } }
  const res = Papa.parse<string[]>(text.replace(/^\ufeff/, ''), { delimiter: opts.delimiter, skipEmptyLines: 'greedy' })
  const fatal = res.errors.find((e) => e.type === 'Quotes' || (e.type === 'Delimiter' && res.data.length === 0))
  if (fatal) return fail('csv', { message: fatal.message, line: typeof fatal.row === 'number' ? fatal.row + 1 : undefined })
  const raw = res.data
  if (!raw.length) return { ok: true, text: '[]', rows: 0, warnings: [], delimiter: res.meta.delimiter, table: { columns: [], rows: [] } }
  const cell = (s: string | undefined) => (s === undefined ? null : opts.inferTypes ? inferValue(s) : s)
  const warnings: string[] = []
  const width = raw.reduce((m, r) => Math.max(m, r.length), 0)
  let out: unknown[]
  let columns: string[]
  if (opts.header) {
    columns = uniqueColumns(Array.from({ length: width }, (_, i) => raw[0][i]))
    const body = raw.slice(1)
    const bad = body.findIndex((r) => r.length !== raw[0].length)
    if (bad >= 0) warnings.push(`Row ${bad + 2} has ${body[bad].length} fields but the header has ${raw[0].length}.`)
    out = body.map((r) => {
      const obj = Object.fromEntries(columns.map((c, i) => [c, cell(r[i])]))
      return opts.unflatten ? unflattenObject(obj) : obj
    })
  } else {
    columns = Array.from({ length: width }, (_, i) => `column_${i + 1}`)
    out = raw.map((r) => r.map((s) => cell(s)))
  }
  const table: CsvTable = { columns, rows: opts.header ? raw.slice(1) : raw }
  return { ok: true, text: stringify(out, opts.indent), rows: out.length, warnings, delimiter: res.meta.delimiter, table }
}
