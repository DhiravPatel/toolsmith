import { cellText, isNumeric } from '@/lib/data/infer'
import type { Cell, ColumnType, Table } from '@/lib/data/types'
import { histogram, HyperLogLog, meanStd, quantile, type Histogram } from './stats'

/** Above this many distinct values, counting switches to an estimate. */
export const DISTINCT_LIMIT = 100_000
const PATTERN_SAMPLE = 50_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/
const BOOL = /^(true|false)$/i

export interface NumericStats {
  min: number
  max: number
  mean: number
  median: number
  std: number
  p25: number
  p75: number
  zeros: number
  negatives: number
  histogram: Histogram
}

export interface TextStats {
  minLength: number
  maxLength: number
  avgLength: number
  empty: number
  whitespace: number
  patterns: { pattern: string; count: number; example: string }[]
}

export interface DateStats {
  min: string
  max: string
  spanDays: number
}

export interface ColumnProfile {
  index: number
  name: string
  type: ColumnType
  /** Non-null values. */
  count: number
  nulls: number
  distinct: number
  distinctExact: boolean
  top: { value: string; count: number }[]
  /** Share of each value kind among non-null values. */
  kinds: { number: number; boolean: number; date: number; text: number }
  mixed: boolean
  numeric?: NumericStats
  text?: TextStats
  date?: DateStats
}

export type WarningKind = 'nulls' | 'empty' | 'constant' | 'id' | 'mixed' | 'whitespace' | 'duplicates'
export interface QualityWarning {
  kind: WarningKind
  column?: string
  severity: 'warning' | 'info'
  message: string
}

export interface DatasetProfile {
  name: string
  rows: number
  columns: number
  duplicateRows: number
  missingCells: number
  missingPct: number
  memoryBytes: number
  profiles: ColumnProfile[]
  warnings: QualityWarning[]
}

/** Character-class shape of a string: "AB-1234" → "A-9", "ada@example.com" → "a@a.a". */
export function textPattern(s: string): string {
  let out = ''
  let last = ''
  for (const ch of s.slice(0, 64)) {
    const c = /[A-Z]/.test(ch) ? 'A' : /[a-z]/.test(ch) ? 'a' : /\d/.test(ch) ? '9' : /\s/.test(ch) ? ' ' : /\p{L}/u.test(ch) ? 'a' : ch
    if (c !== last || !'Aa9 '.includes(c)) out += c
    last = c
  }
  return s.length > 64 ? `${out}…` : out
}

function cellKind(v: Cell): 'number' | 'boolean' | 'date' | 'text' {
  if (typeof v === 'number') return 'number'
  if (typeof v === 'boolean') return 'boolean'
  const s = String(v).trim()
  if (isNumeric(s)) return 'number'
  if (BOOL.test(s)) return 'boolean'
  if (ISO_DATE.test(s)) return 'date'
  return 'text'
}

/** Profile one column. */
export function profileColumn(rows: Cell[][], col: number, name: string): ColumnProfile {
  let nulls = 0
  const kinds = { number: 0, boolean: 0, date: 0, text: 0 }
  const counts = new Map<string, number>()
  let exact = true
  const hll = new HyperLogLog()
  const kindCache = new Map<string, ReturnType<typeof cellKind>>()
  const nums: number[] = []
  let allInt = true
  let minLen = Infinity
  let maxLen = 0
  let totalLen = 0
  let textCount = 0
  let empty = 0
  let whitespace = 0
  const patterns = new Map<string, { count: number; example: string }>()
  let minDate = ''
  let maxDate = ''

  for (let i = 0; i < rows.length; i++) {
    const v = rows[i][col] ?? null
    if (v === null) {
      nulls++
      continue
    }
    const text = cellText(v)
    if (exact) {
      const cur = counts.get(text)
      if (cur !== undefined) counts.set(text, cur + 1)
      else if (counts.size < DISTINCT_LIMIT) counts.set(text, 1)
      else {
        // Switch to estimating: an HLL over the distinct keys seen so far equals one over every value.
        exact = false
        for (const k of counts.keys()) hll.add(k)
        hll.add(text)
      }
    } else hll.add(text)

    if (typeof v === 'string') {
      textCount++
      const len = v.length
      totalLen += len
      if (len < minLen) minLen = len
      if (len > maxLen) maxLen = len
      if (v.trim() === '') empty++
      else if (v !== v.trim()) whitespace++
      if (textCount <= PATTERN_SAMPLE && v.trim() !== '') {
        const p = textPattern(v)
        const e = patterns.get(p)
        if (e) e.count++
        else patterns.set(p, { count: 1, example: v })
      }
    }
    if (v === '') {
      // Empty strings are counted (above) but carry no type.
      continue
    }
    let kind: ReturnType<typeof cellKind>
    if (typeof v === 'string') {
      const cached = kindCache.get(v)
      if (cached) kind = cached
      else {
        kind = cellKind(v)
        if (kindCache.size < 20_000) kindCache.set(v, kind)
      }
    } else kind = cellKind(v)
    kinds[kind]++
    if (kind === 'number') {
      const n = typeof v === 'number' ? v : Number(String(v).trim())
      if (Number.isFinite(n)) {
        nums.push(n)
        if (!Number.isInteger(n)) allInt = false
      }
    } else if (kind === 'date') {
      const s = String(v).trim()
      if (!minDate || s < minDate) minDate = s
      if (!maxDate || s > maxDate) maxDate = s
    }
  }

  const count = rows.length - nulls
  const typed = kinds.number + kinds.boolean + kinds.date + kinds.text
  const present = Object.values(kinds).filter((k) => k > 0).length
  let type: ColumnType = 'empty'
  if (typed) {
    if (kinds.number === typed) type = allInt ? 'integer' : 'number'
    else if (kinds.boolean === typed) type = 'boolean'
    else if (kinds.date === typed) type = 'date'
    else type = 'text'
  }

  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([value, c]) => ({ value, count: c }))

  const profile: ColumnProfile = {
    index: col,
    name,
    type,
    count,
    nulls,
    distinct: exact ? counts.size : Math.max(DISTINCT_LIMIT, hll.estimate()),
    distinctExact: exact,
    top,
    kinds,
    mixed: present > 1,
  }

  if ((type === 'number' || type === 'integer') && nums.length) profile.numeric = numericStats(nums)
  if (type === 'date' && minDate) profile.date = { min: minDate, max: maxDate, spanDays: Math.round((Date.parse(maxDate.replace(' ', 'T')) - Date.parse(minDate.replace(' ', 'T'))) / 86_400_000) }
  if (textCount && (type === 'text' || type === 'empty' || profile.mixed))
    profile.text = {
      minLength: minLen,
      maxLength: maxLen,
      avgLength: totalLen / textCount,
      empty,
      whitespace,
      patterns: [...patterns.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 4)
        .map(([pattern, e]) => ({ pattern, ...e })),
    }
  return profile
}

export function numericStats(values: number[]): NumericStats {
  const sorted = Float64Array.from(values).sort()
  const { mean, std } = meanStd(sorted)
  let zeros = 0
  let negatives = 0
  for (const x of sorted) {
    if (x === 0) zeros++
    else if (x < 0) negatives++
  }
  return {
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: mean!,
    median: quantile(sorted, 0.5)!,
    std: std!,
    p25: quantile(sorted, 0.25)!,
    p75: quantile(sorted, 0.75)!,
    zeros,
    negatives,
    histogram: histogram(sorted, 20, sorted[0], sorted[sorted.length - 1]),
  }
}

/** 53-bit hash of a row (two 32-bit FNV-1a lanes in one pass), type-aware so 1 ≠ "1". */
export function rowHash(r: Cell[]): number {
  let a = 0x811c9dc5
  let b = 0x9747b28c
  for (let c = 0; c < r.length; c++) {
    const v = r[c]
    const s = v === null ? '\u0000' : typeof v === 'number' ? `n${v}` : typeof v === 'boolean' ? `b${v}` : `s${v}`
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i)
      a = Math.imul(a ^ ch, 0x01000193)
      b = Math.imul(b ^ ch, 0x01000193)
    }
    a = Math.imul(a ^ 1, 0x01000193)
    b = Math.imul(b ^ 1, 0x5bd1e995)
  }
  return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff)
}

/** Rows that exactly repeat an earlier row. */
export function countDuplicateRows(rows: Cell[][], start = 0, end = rows.length, seen = new Set<number>()): number {
  let dups = 0
  for (let i = start; i < end; i++) {
    const key = rowHash(rows[i])
    if (seen.has(key)) dups++
    else seen.add(key)
  }
  return dups
}

/** Rough in-memory size of a table (JS engine values, not file size). */
export function estimateMemory(t: Table): number {
  let bytes = 0
  const step = Math.max(1, Math.floor(t.rows.length / 20_000))
  let sampled = 0
  for (let i = 0; i < t.rows.length; i += step) {
    sampled++
    const r = t.rows[i]
    bytes += 16 + r.length * 8
    for (const v of r) if (typeof v === 'string') bytes += 16 + v.length * 2
  }
  return sampled ? Math.round((bytes / sampled) * t.rows.length) : 0
}

const pct = (n: number, d: number) => (d ? (n / d) * 100 : 0)
const pctText = (n: number, d: number) => `${pct(n, d).toFixed(pct(n, d) < 10 ? 1 : 0)}%`

/** Data-quality warnings derived from the profile. */
export function qualityWarnings(rows: number, profiles: ColumnProfile[], duplicateRows: number): QualityWarning[] {
  const out: QualityWarning[] = []
  if (duplicateRows > 0) out.push({ kind: 'duplicates', severity: 'warning', message: `${duplicateRows.toLocaleString('en-US')} duplicate row${duplicateRows === 1 ? '' : 's'} (${pctText(duplicateRows, rows)} of all rows).` })
  for (const p of profiles) {
    if (rows && p.count === 0) {
      out.push({ kind: 'empty', column: p.name, severity: 'warning', message: 'Column is completely empty.' })
      continue
    }
    if (pct(p.nulls, rows) >= 50) out.push({ kind: 'nulls', column: p.name, severity: 'warning', message: `${pctText(p.nulls, rows)} of values are missing.` })
    if (rows > 1 && p.distinct === 1 && p.nulls === 0) out.push({ kind: 'constant', column: p.name, severity: 'info', message: `Every row has the same value (“${p.top[0]?.value ?? ''}”).` })
    if (rows > 1 && p.distinctExact && p.distinct === rows && p.nulls === 0 && (p.type === 'integer' || p.type === 'text') && (p.type === 'integer' || /(^|_|\b)(id|key|uuid|code|number|no)$/i.test(p.name) || (p.text && p.text.maxLength - p.text.minLength <= 2)))
      out.push({ kind: 'id', column: p.name, severity: 'info', message: 'Every value is unique — likely an ID column.' })
    if (p.mixed) {
      const parts = (Object.entries(p.kinds) as [string, number][]).filter(([, n]) => n > 0).map(([k, n]) => `${pctText(n, p.count)} ${k}`)
      out.push({ kind: 'mixed', column: p.name, severity: 'warning', message: `Mixed value types: ${parts.join(', ')}.` })
    }
    if (p.text && p.text.whitespace > 0) out.push({ kind: 'whitespace', column: p.name, severity: 'warning', message: `${p.text.whitespace.toLocaleString('en-US')} value${p.text.whitespace === 1 ? ' has' : 's have'} leading or trailing spaces.` })
  }
  return out
}

/** Profile a whole table, column by column, yielding between steps and reporting progress (0–1). */
export async function profileTable(t: Table, onProgress: (p: number) => void = () => {}, isCancelled: () => boolean = () => false): Promise<DatasetProfile | null> {
  const steps = t.columns.length + 1
  const profiles: ColumnProfile[] = []
  const tick = () => new Promise((r) => setTimeout(r, 0))
  for (let c = 0; c < t.columns.length; c++) {
    if (isCancelled()) return null
    profiles.push(profileColumn(t.rows, c, t.columns[c]))
    onProgress((c + 1) / steps)
    await tick()
  }
  const seen = new Set<number>()
  let duplicateRows = 0
  for (let i = 0; i < t.rows.length; i += 200_000) {
    if (isCancelled()) return null
    duplicateRows += countDuplicateRows(t.rows, i, Math.min(t.rows.length, i + 200_000), seen)
    await tick()
  }
  onProgress(1)
  return buildProfile(t, profiles, duplicateRows)
}

/** Synchronous variant (tests and small tables). */
export function profileTableSync(t: Table): DatasetProfile {
  const profiles = t.columns.map((name, c) => profileColumn(t.rows, c, name))
  return buildProfile(t, profiles, countDuplicateRows(t.rows))
}

function buildProfile(t: Table, profiles: ColumnProfile[], duplicateRows: number): DatasetProfile {
  const missingCells = profiles.reduce((s, p) => s + p.nulls + (p.text?.empty ?? 0), 0)
  const cells = t.rows.length * t.columns.length
  return {
    name: t.name,
    rows: t.rows.length,
    columns: t.columns.length,
    duplicateRows,
    missingCells,
    missingPct: pct(missingCells, cells),
    memoryBytes: estimateMemory(t),
    profiles,
    warnings: qualityWarnings(t.rows.length, profiles, duplicateRows),
  }
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 4 }))

/** Profile as JSON (histograms included). */
export function profileToJson(p: DatasetProfile): string {
  return JSON.stringify(p, null, 2)
}

/** Profile as a readable Markdown report. */
export function profileToMarkdown(p: DatasetProfile): string {
  const lines: string[] = [`# Data profile: ${p.name}`, '', '| Rows | Columns | Duplicate rows | Missing cells | Memory (est.) |', '| --- | --- | --- | --- | --- |']
  lines.push(`| ${fmt(p.rows)} | ${fmt(p.columns)} | ${fmt(p.duplicateRows)} | ${fmt(p.missingCells)} (${p.missingPct.toFixed(1)}%) | ${(p.memoryBytes / 1024 / 1024).toFixed(1)} MB |`, '')
  if (p.warnings.length) {
    lines.push('## Data quality', '')
    for (const w of p.warnings) lines.push(`- ${w.column ? `**${w.column}**: ` : ''}${w.message}`)
    lines.push('')
  }
  lines.push('## Columns', '', '| Column | Type | Non-null | Nulls | Distinct | Top value |', '| --- | --- | --- | --- | --- | --- |')
  for (const c of p.profiles) {
    const top = c.top[0] ? `${c.top[0].value.replace(/\|/g, '\\|')} (${fmt(c.top[0].count)})` : ''
    lines.push(`| ${c.name.replace(/\|/g, '\\|')} | ${c.type} | ${fmt(c.count)} | ${fmt(c.nulls)} | ${c.distinctExact ? '' : '~'}${fmt(c.distinct)} | ${top} |`)
  }
  for (const c of p.profiles) {
    lines.push('', `### ${c.name}`, '', `- Type: ${c.type}${c.mixed ? ' (mixed)' : ''}`, `- Non-null: ${fmt(c.count)}, nulls: ${fmt(c.nulls)}, distinct: ${c.distinctExact ? '' : '~'}${fmt(c.distinct)}`)
    if (c.numeric) {
      const n = c.numeric
      lines.push(`- Min ${fmt(n.min)}, p25 ${fmt(n.p25)}, median ${fmt(n.median)}, p75 ${fmt(n.p75)}, max ${fmt(n.max)}`, `- Mean ${fmt(n.mean)}, std dev ${fmt(n.std)}, zeros ${fmt(n.zeros)}, negatives ${fmt(n.negatives)}`)
    }
    if (c.date) lines.push(`- Range: ${c.date.min} → ${c.date.max} (${fmt(c.date.spanDays)} days)`)
    if (c.text) lines.push(`- Length: min ${c.text.minLength}, max ${c.text.maxLength}, avg ${c.text.avgLength.toFixed(1)}; empty ${fmt(c.text.empty)}, whitespace ${fmt(c.text.whitespace)}`)
    if (c.top.length) lines.push(`- Top values: ${c.top.map((t) => `${t.value} (${fmt(t.count)})`).join(', ')}`)
  }
  return lines.join('\n') + '\n'
}
