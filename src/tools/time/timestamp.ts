import { calendarDayDiff, formatOffset, pad, tzOffsetMinutes, zonedParts, zonedToUtc } from './zones'

export type EpochUnit = 's' | 'ms' | 'us' | 'ns'
export type UnitChoice = 'auto' | EpochUnit

export const UNIT_LABEL: Record<EpochUnit, string> = { s: 'seconds', ms: 'milliseconds', us: 'microseconds', ns: 'nanoseconds' }
const UNIT_DIVISOR: Record<EpochUnit, number> = { s: 1e-3, ms: 1, us: 1e3, ns: 1e6 }

// JS Dates cover ±8.64e15 ms from the epoch.
const MAX_MS = 8.64e15

/** Guess the unit of a numeric epoch value from its magnitude. */
export function detectUnit(value: number): EpochUnit {
  const abs = Math.abs(value)
  if (abs < 1e11) return 's' // up to year 5138
  if (abs < 1e14) return 'ms'
  if (abs < 1e17) return 'us'
  return 'ns'
}

export type ParseResult = { ok: true; date: Date; kind: string; unit?: EpochUnit } | { ok: false; error: string }

const REL_UNITS: Record<string, 'ms' | 's' | 'min' | 'h' | 'd' | 'w' | 'mo' | 'y'> = {
  ms: 'ms', msec: 'ms', millisecond: 'ms', milliseconds: 'ms',
  s: 's', sec: 's', secs: 's', second: 's', seconds: 's',
  m: 'min', min: 'min', mins: 'min', minute: 'min', minutes: 'min',
  h: 'h', hr: 'h', hrs: 'h', hour: 'h', hours: 'h',
  d: 'd', day: 'd', days: 'd',
  w: 'w', wk: 'w', wks: 'w', week: 'w', weeks: 'w',
  mo: 'mo', mon: 'mo', mth: 'mo', month: 'mo', months: 'mo',
  y: 'y', yr: 'y', yrs: 'y', year: 'y', years: 'y',
}
const FIXED_MS = { ms: 1, s: 1000, min: 60000, h: 3600000, d: 86400000, w: 604800000 } as const

function startOfDay(date: Date, tz: string, addDays = 0): Date {
  const p = zonedParts(date, tz)
  return zonedToUtc(p.year, p.month, p.day + addDays, 0, 0, 0, tz)
}

/** Add calendar months (clamping the day, e.g. Jan 31 + 1 month → Feb 28/29) in a zone. */
export function addMonths(date: Date, months: number, tz: string): Date {
  const p = zonedParts(date, tz)
  const total = p.year * 12 + (p.month - 1) + months
  const y = Math.floor(total / 12)
  const m = (total % 12) + 1
  const day = Math.min(p.day, daysInMonth(y, m))
  return zonedToUtc(y, m, day, p.hour, p.minute, p.second, tz, p.millisecond)
}

function addCalendarDays(date: Date, days: number, tz: string): Date {
  const p = zonedParts(date, tz)
  return zonedToUtc(p.year, p.month, p.day + days, p.hour, p.minute, p.second, tz, p.millisecond)
}

/**
 * Relative expressions: "now", "today", "tomorrow", "yesterday", "+2h", "-3d",
 * "+1w 2d", "now - 90 min", "in 3 hours", "2 days ago", "tomorrow +9h".
 * Returns null when the text is not a relative expression.
 */
export function parseRelative(input: string, now: Date, tz = 'UTC'): Date | null {
  let s = input.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!s) return null
  let base: Date | null = null
  const baseMatch = /^(now|today|tomorrow|yesterday|midnight|noon)\b\s*/.exec(s)
  if (baseMatch) {
    const word = baseMatch[1]
    base =
      word === 'now' ? now
      : word === 'today' || word === 'midnight' ? startOfDay(now, tz)
      : word === 'tomorrow' ? startOfDay(now, tz, 1)
      : word === 'yesterday' ? startOfDay(now, tz, -1)
      : new Date(startOfDay(now, tz).getTime() + 12 * 3600000)
    s = s.slice(baseMatch[0].length)
  }
  let sign = 1
  let mode: 'signed' | 'in' | 'ago' = 'signed'
  if (s.startsWith('in ')) {
    mode = 'in'
    s = s.slice(3)
  } else if (/\bago$/.test(s)) {
    mode = 'ago'
    sign = -1
    s = s.replace(/\s*ago$/, '')
  } else if (/\bfrom now$/.test(s)) {
    mode = 'in'
    s = s.replace(/\s*from now$/, '')
  }
  if (!s) return base
  // Need an explicit sign unless "in …" / "… ago" was used.
  if (mode === 'signed' && !/^[+-]/.test(s)) return null

  const re = /([+-])?\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*(?:,|and)?\s*/g
  let pos = 0
  let date = base ?? now
  let currentSign = sign
  let m: RegExpExecArray | null
  let matched = false
  while ((m = re.exec(s))) {
    if (m.index !== pos) return null
    pos = re.lastIndex
    if (m[1]) currentSign = m[1] === '-' ? -1 : 1
    const unit = REL_UNITS[m[3]]
    if (!unit) return null
    const n = Number(m[2]) * currentSign
    if (unit === 'mo' || unit === 'y') {
      if (!Number.isInteger(n)) return null
      date = addMonths(date, unit === 'y' ? n * 12 : n, tz)
    } else if (unit === 'd' || unit === 'w') {
      const days = unit === 'w' ? n * 7 : n
      date = Number.isInteger(days) ? addCalendarDays(date, days, tz) : new Date(date.getTime() + days * FIXED_MS.d)
    } else {
      date = new Date(date.getTime() + n * FIXED_MS[unit])
    }
    matched = true
  }
  if (!matched || pos !== s.length) return null
  return Number.isNaN(date.getTime()) ? null : date
}

/** Convert an epoch number in `unit` to a Date (null when out of range). */
export function epochToDate(value: number, unit: EpochUnit): Date | null {
  const ms = value / UNIT_DIVISOR[unit]
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) return null
  return new Date(Math.floor(ms))
}

/**
 * Parse anything a user might paste: epoch numbers (auto unit), ISO 8601,
 * RFC 2822, human date strings and relative expressions.
 */
export function parseTimestamp(input: string, opts: { unit?: UnitChoice; now?: Date; tz?: string } = {}): ParseResult {
  const text = input.trim()
  const now = opts.now ?? new Date()
  if (!text) return { ok: false, error: 'Enter a timestamp or date.' }

  const numeric = text.replace(/[_,\s]/g, '')
  if (/^[-+]?\d+(\.\d+)?$/.test(numeric)) {
    const value = Number(numeric)
    const unit = !opts.unit || opts.unit === 'auto' ? detectUnit(value) : opts.unit
    const date = epochToDate(value, unit)
    if (!date) return { ok: false, error: `${text} ${UNIT_LABEL[unit]} is outside the range a date can represent (±275,000 years).` }
    return { ok: true, date, unit, kind: `Unix ${UNIT_LABEL[unit]}${!opts.unit || opts.unit === 'auto' ? ' (auto-detected)' : ''}` }
  }

  const rel = parseRelative(text, now, opts.tz)
  if (rel) return { ok: true, date: rel, kind: 'Relative expression' }

  // "2026-03-14 09:26:53" without zone → treat like ISO (local). Normalise a space separator for Safari.
  const isoish = /^\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text
  let t = Date.parse(isoish)
  // Date.parse rejects > 3 fractional digits in some engines: trim them.
  if (Number.isNaN(t)) t = Date.parse(isoish.replace(/(\.\d{3})\d+/, '$1'))
  if (!Number.isNaN(t)) {
    const kind = /^[-+]?\d{4,6}-\d{2}(-\d{2})?([T ]|$)/.test(text)
      ? 'ISO 8601'
      : /^(mon|tue|wed|thu|fri|sat|sun),?\s+\d{1,2}\s+[a-z]{3}\s+\d{4}/i.test(text)
        ? 'RFC 2822 / HTTP date'
        : 'Date string'
    return { ok: true, date: new Date(t), kind }
  }
  return { ok: false, error: `Couldn't read "${text.length > 60 ? text.slice(0, 60) + '…' : text}" as a date. Try a Unix timestamp, ISO 8601 (2026-03-14T09:26:53Z), RFC 2822, or a relative expression like "+2h" or "3 days ago".` }
}

export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
export const daysInMonth = (y: number, m: number) => [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]

export function dayOfYear(y: number, m: number, d: number): number {
  return calendarDayDiff({ year: y, month: 1, day: 1 }, { year: y, month: m, day: d }) + 1
}

/** ISO 8601 week-numbering year and week (weeks start Monday; week 1 contains Jan 4). */
export function isoWeek(y: number, m: number, d: number): { year: number; week: number } {
  const date = new Date(Date.UTC(2000, m - 1, d))
  date.setUTCFullYear(y)
  const dow = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dow) // Thursday of this week
  const wy = date.getUTCFullYear()
  const jan1 = new Date(Date.UTC(2000, 0, 1))
  jan1.setUTCFullYear(wy)
  const week = Math.ceil(((date.getTime() - jan1.getTime()) / 86400000 + 1) / 7)
  return { year: wy, week }
}

const rtfCache = new Map<string, Intl.RelativeTimeFormat>()
/** "3 hours ago", "in 2 days", "now". */
export function relativeTime(date: Date, now: Date, locale = 'en'): string {
  let rtf = rtfCache.get(locale)
  if (!rtf) {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    rtfCache.set(locale, rtf)
  }
  const diff = (date.getTime() - now.getTime()) / 1000
  const abs = Math.abs(diff)
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [3600, 'minute'],
    [86400, 'hour'],
    [604800, 'day'],
    [2629800, 'week'],
    [31557600, 'month'],
    [Infinity, 'year'],
  ]
  const div: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 }
  for (const [limit, unit] of steps) {
    if (abs < limit) return rtf.format(Math.round(diff / div[unit]), unit)
  }
  return rtf.format(Math.round(diff / div.year), 'year')
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const yearStr = (y: number) => (y < 0 ? '-' + pad(y, 6) : y > 9999 ? '+' + pad(y, 6) : pad(y, 4))

/** "2026-03-14T09:26:53.000+05:30" in the zone (ms optional). */
export function isoInZone(date: Date, tz: string, withMs = true): string {
  const p = zonedParts(date, tz)
  const off = tzOffsetMinutes(date, tz)
  const base = `${yearStr(p.year)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`
  return `${base}${withMs ? '.' + pad(p.millisecond, 3) : ''}${formatOffset(off)}`
}

export function rfc2822(date: Date, tz: string): string {
  const p = zonedParts(date, tz)
  return `${DOW[p.weekday]}, ${pad(p.day)} ${MON[p.month - 1]} ${p.year} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)} ${formatOffset(tzOffsetMinutes(date, tz), true)}`
}

export function sqlDateTime(date: Date, tz: string): string {
  const p = zonedParts(date, tz)
  return `${yearStr(p.year)}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`
}

export interface FormatRow {
  id: string
  label: string
  value: string
  mono?: boolean
}

/** Every representation shown in the converter's output table. */
export function formatAll(date: Date, tz: string, now: Date, locale?: string): FormatRow[] {
  const p = zonedParts(date, tz)
  const wk = isoWeek(p.year, p.month, p.day)
  const ms = date.getTime()
  let human = ''
  try {
    human = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', timeZone: tz }).format(date)
  } catch {
    human = date.toString()
  }
  const iso = (() => {
    try {
      return date.toISOString()
    } catch {
      return '—'
    }
  })()
  return [
    { id: 'unix-s', label: 'Unix seconds', value: String(Math.floor(ms / 1000)), mono: true },
    { id: 'unix-ms', label: 'Unix milliseconds', value: String(ms), mono: true },
    { id: 'iso-utc', label: 'ISO 8601 (UTC)', value: iso, mono: true },
    { id: 'iso-zone', label: 'ISO 8601 (zone offset)', value: isoInZone(date, tz), mono: true },
    { id: 'rfc2822', label: 'RFC 2822', value: rfc2822(date, tz), mono: true },
    { id: 'rfc3339', label: 'RFC 3339', value: isoInZone(date, tz, p.millisecond !== 0), mono: true },
    { id: 'http', label: 'HTTP date', value: date.toUTCString(), mono: true },
    { id: 'sql', label: 'SQL datetime', value: sqlDateTime(date, tz), mono: true },
    { id: 'human', label: 'Local (full)', value: human },
    { id: 'relative', label: 'Relative', value: relativeTime(date, now, locale) },
    { id: 'doy', label: 'Day of year', value: `${dayOfYear(p.year, p.month, p.day)} of ${isLeapYear(p.year) ? 366 : 365}` },
    { id: 'week', label: 'ISO week', value: `${wk.year}-W${pad(wk.week)} (week ${wk.week})` },
    { id: 'quarter', label: 'Quarter', value: `Q${Math.ceil(p.month / 3)} ${p.year}` },
    { id: 'leap', label: 'Leap year', value: isLeapYear(p.year) ? `Yes — ${p.year} has 366 days` : `No — ${p.year} has 365 days` },
  ]
}

/* ---------- Batch ---------- */

export interface BatchRow {
  line: number
  input: string
  ok: boolean
  error?: string
  kind?: string
  unixS?: number
  unixMs?: number
  isoUtc?: string
  zoned?: string
}

export const MAX_BATCH = 10_000

export function convertBatch(text: string, opts: { unit: UnitChoice; tz: string; now: Date }): { rows: BatchRow[]; truncated: boolean } {
  const lines = text.split(/\r?\n/)
  const rows: BatchRow[] = []
  let truncated = false
  for (let i = 0; i < lines.length; i++) {
    const input = lines[i].trim()
    if (!input) continue
    if (rows.length >= MAX_BATCH) {
      truncated = true
      break
    }
    const r = parseTimestamp(input, opts)
    if (r.ok) {
      const ms = r.date.getTime()
      rows.push({ line: i + 1, input, ok: true, kind: r.kind, unixS: Math.floor(ms / 1000), unixMs: ms, isoUtc: r.date.toISOString(), zoned: isoInZone(r.date, opts.tz) })
    } else rows.push({ line: i + 1, input, ok: false, error: 'Unrecognised date' })
  }
  return { rows, truncated }
}

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function batchToCsv(rows: BatchRow[], tz: string): string {
  const header = ['input', 'unix_seconds', 'unix_ms', 'iso_utc', `iso_${tz}`, 'detected', 'error']
  const body = rows.map((r) => [r.input, r.unixS, r.unixMs, r.isoUtc, r.zoned, r.kind, r.error].map(csvCell).join(','))
  return [header.map(csvCell).join(','), ...body].join('\n')
}

/* ---------- Difference & arithmetic ---------- */

export interface DateDiff {
  sign: 1 | -1
  years: number
  months: number
  days: number
  hours: number
  minutes: number
  seconds: number
  milliseconds: number
  totals: { years: number; months: number; weeks: number; days: number; hours: number; minutes: number; seconds: number; milliseconds: number }
}

/** Calendar-aware difference b − a, measured on wall clocks in `tz`. */
export function diffDates(a: Date, b: Date, tz = 'UTC'): DateDiff {
  const sign: 1 | -1 = b.getTime() >= a.getTime() ? 1 : -1
  const [start, end] = sign === 1 ? [a, b] : [b, a]
  const s = zonedParts(start, tz)
  const e = zonedParts(end, tz)
  let months = (e.year - s.year) * 12 + (e.month - s.month)
  // Step back one month if the end is earlier in its month than the start.
  if (addMonths(start, months, tz).getTime() > end.getTime()) months--
  const anchor = addMonths(start, months, tz)
  let rest = end.getTime() - anchor.getTime()
  let days = 0
  let cursor = anchor
  while (true) {
    const next = addCalendarDays(cursor, 1, tz)
    if (next.getTime() > end.getTime()) break
    cursor = next
    days++
    if (days > 31) break
  }
  rest = end.getTime() - cursor.getTime()
  const hours = Math.floor(rest / 3600000)
  rest -= hours * 3600000
  const minutes = Math.floor(rest / 60000)
  rest -= minutes * 60000
  const seconds = Math.floor(rest / 1000)
  const milliseconds = rest - seconds * 1000
  const totalMs = end.getTime() - start.getTime()
  const fracMonth = months + (end.getTime() - anchor.getTime()) / Math.max(1, addMonths(anchor, 1, tz).getTime() - anchor.getTime())
  return {
    sign,
    years: Math.floor(months / 12),
    months: months % 12,
    days,
    hours,
    minutes,
    seconds,
    milliseconds,
    totals: {
      years: fracMonth / 12,
      months: fracMonth,
      weeks: totalMs / 604800000,
      days: totalMs / 86400000,
      hours: totalMs / 3600000,
      minutes: totalMs / 60000,
      seconds: totalMs / 1000,
      milliseconds: totalMs,
    },
  }
}

export interface Duration {
  years: number
  months: number
  weeks: number
  days: number
  hours: number
  minutes: number
  seconds: number
}

export const ZERO_DURATION: Duration = { years: 0, months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0 }

/** Add (sign 1) or subtract (sign −1) a duration, calendar parts first, in `tz`. */
export function addDuration(date: Date, d: Duration, sign: 1 | -1, tz = 'UTC'): Date {
  const months = Math.trunc((d.years * 12 + d.months) * sign)
  let out = months ? addMonths(date, months, tz) : date
  const days = Math.trunc((d.weeks * 7 + d.days) * sign)
  if (days) out = addCalendarDays(out, days, tz)
  const ms = (d.hours * 3600 + d.minutes * 60 + d.seconds) * 1000 * sign
  return new Date(out.getTime() + ms)
}

export function describeDiff(d: DateDiff): string {
  const parts: string[] = []
  const add = (n: number, unit: string) => n && parts.push(`${n} ${unit}${n === 1 ? '' : 's'}`)
  add(d.years, 'year')
  add(d.months, 'month')
  add(d.days, 'day')
  add(d.hours, 'hour')
  add(d.minutes, 'minute')
  add(d.seconds, 'second')
  if (!parts.length) return d.milliseconds ? `${d.milliseconds} ms` : 'Same moment'
  return parts.join(', ')
}
