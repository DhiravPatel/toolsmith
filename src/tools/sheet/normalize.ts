import type { Cell } from '@/lib/data/types'

/* ------------------------------------------------------------------ */
/* Dates                                                              */
/* ------------------------------------------------------------------ */

/** How to read ambiguous numeric dates like 03/04/2024. */
export type DayOrder = 'dmy' | 'mdy'

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}
const WEEKDAYS = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday)?\b\.?/g
const TIME = /\b\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]\.?m\.?)?(\s*(z|utc|gmt|[+-]\d{2}:?\d{2}|[a-z]{3,4}))?\b/g

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function iso(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

/** Two-digit years follow Excel: 00–29 → 2000s, 30–99 → 1900s. */
function fullYear(token: string): number {
  const y = Number(token)
  if (token.length > 2) return y
  return y < 30 ? 2000 + y : 1900 + y
}

function fromUtcMs(ms: number): string | null {
  const d = new Date(ms)
  if (isNaN(d.getTime())) return null
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/**
 * Number → date: Excel serials (days since 1899-12-30, 1 … 2958465), Unix
 * seconds (1e8 … 1e11) and Unix milliseconds (1e11 … 1e14). Integers in
 * 1900–2100 are treated as years, not serials, and rejected.
 */
function fromNumber(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null
  if (n >= 1e11 && n < 1e14) return fromUtcMs(n)
  if (n >= 1e8 && n < 1e11) return fromUtcMs(n * 1000)
  if (n > 2958465) return null
  if (Number.isInteger(n) && n >= 1900 && n <= 2100) return null
  return fromUtcMs(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000)
}

/** Which numeric reading a "a/b/yyyy" value forces, if any. */
export function numericDateOrder(s: string): DayOrder | 'ambiguous' | null {
  const m = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2}|\d{4})(?:[ T].*)?$/.exec(s.trim())
  if (!m) return null
  const a = Number(m[1])
  const b = Number(m[2])
  if (a > 12 && b <= 12) return 'dmy'
  if (b > 12 && a <= 12) return 'mdy'
  if (a <= 12 && b <= 12) return 'ambiguous'
  return null
}

/**
 * Parse a messy date into ISO YYYY-MM-DD. Handles ISO (with time), YYYYMMDD,
 * D/M/Y and M/D/Y (order chosen by `order` when ambiguous), month names
 * ("Mar 5, 2024", "5 March 2024", "Tuesday, 5th of March 2024",
 * "05-Mar-24"), RFC 2822, Excel serial numbers and Unix timestamps.
 * Returns null when the value is not a recognisable date.
 */
export function parseDateToIso(v: Cell, order: DayOrder = 'dmy'): string | null {
  if (v === null || typeof v === 'boolean') return null
  if (typeof v === 'number') return fromNumber(v)
  const s = v.trim()
  if (!s) return null

  // ISO-like: 2024-03-05, 2024/3/5, 2024.03.05, optionally with time.
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(s)
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]))

  // Compact 20240305.
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s)
  if (m) {
    const r = iso(Number(m[1]), Number(m[2]), Number(m[3]))
    if (r) return r
  }

  // Pure number: serial or timestamp.
  if (/^\d+(\.\d+)?$/.test(s)) return fromNumber(Number(s))

  // Numeric D/M/Y or M/D/Y.
  m = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2}|\d{4})(?:$|[T\s,])/.exec(s)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    const y = fullYear(m[3])
    let dmy: boolean
    if (a > 12 && b <= 12) dmy = true
    else if (b > 12 && a <= 12) dmy = false
    else if (a > 12 && b > 12) return null
    else dmy = order === 'dmy'
    return dmy ? iso(y, b, a) : iso(y, a, b)
  }

  return parseMonthName(s)
}

function parseMonthName(input: string): string | null {
  const s = input
    .toLowerCase()
    .replace(TIME, ' ')
    .replace(WEEKDAYS, ' ')
    .replace(/(\d)(st|nd|rd|th)\b/g, '$1')
    .replace(/\bof\b/g, ' ')
  const tokens = s.split(/[\s,/.\-']+/).filter(Boolean)
  let month = 0
  let monthPos = -1
  const nums: { v: string; pos: number }[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (/^\d+$/.test(t)) nums.push({ v: t, pos: i })
    else if (MONTHS[t] && !month) {
      month = MONTHS[t]
      monthPos = i
    } else if (!/^(z|utc|gmt|[ap]m)$/.test(t)) return null
  }
  if (!month || nums.length !== 2) return null
  const [first, second] = nums
  let day: string
  let year: string
  if ((first.v.length >= 3 || Number(first.v) > 31) && first.pos < monthPos) {
    // "2024 Mar 5"
    year = first.v
    day = second.v
  } else {
    // "5 Mar 2024", "Mar 5, 2024", "Mar 5 24": the day comes first.
    day = first.v
    year = second.v
  }
  return iso(fullYear(year), month, Number(day))
}

export interface DateDetection {
  /** Values that only make sense as day-first. */
  dmy: number
  /** Values that only make sense as month-first. */
  mdy: number
  /** Numeric values readable either way (both parts ≤ 12). */
  ambiguous: number
  /** Non-empty values that cannot be parsed as a date. */
  invalid: number
  /** Non-empty values inspected. */
  total: number
  suggestion: DayOrder | null
}

/** Inspect a column to suggest day-first vs month-first. */
export function detectDateOrder(values: Iterable<Cell>, limit = 100_000): DateDetection {
  const r: DateDetection = { dmy: 0, mdy: 0, ambiguous: 0, invalid: 0, total: 0, suggestion: null }
  for (const v of values) {
    if (v === null || v === '') continue
    if (r.total++ >= limit) break
    if (typeof v === 'string') {
      const o = numericDateOrder(v)
      if (o === 'dmy') r.dmy++
      else if (o === 'mdy') r.mdy++
      else if (o === 'ambiguous') r.ambiguous++
    }
    if (parseDateToIso(v, 'dmy') === null) r.invalid++
  }
  r.suggestion = r.dmy > r.mdy ? 'dmy' : r.mdy > r.dmy ? 'mdy' : null
  return r
}

/* ------------------------------------------------------------------ */
/* Numbers                                                            */
/* ------------------------------------------------------------------ */

const CURRENCY = /[$€£¥₹₩₽₺₪₫฿₴₦₱¢]|\b(usd|eur|gbp|jpy|inr|cad|aud|chf|cny|rs\.?)\b/gi

/**
 * Parse a messy number: "1,234.50", "1.234,50", "$12", "€ 9,99", "(15)",
 * "-12%", "1 234", "12-", "+3e4". Percentages are divided by 100.
 * Returns null when the text is not a number.
 */
export function parseNumberLoose(v: Cell): number | null {
  if (v === null || typeof v === 'boolean') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = v.trim().toLowerCase()
  if (!s) return null
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  s = s.replace(CURRENCY, '').replace(/[\s\u00a0\u2009\u202f']/g, '').replace(/\u2212/g, '-')
  if (s.startsWith('-')) {
    negative = !negative
    s = s.slice(1)
  } else if (s.endsWith('-')) {
    negative = !negative
    s = s.slice(0, -1)
  } else if (s.startsWith('+')) s = s.slice(1)
  // A currency symbol may sit between the sign and the digits: "-$5".
  s = s.replace(CURRENCY, '')
  let percent = false
  if (s.endsWith('%')) {
    percent = true
    s = s.slice(0, -1)
  }
  if (!s || !/^[\d.,]+(e[-+]?\d+)?$/.test(s)) return null

  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma >= 0 && lastDot >= 0) {
    // Both present: whichever comes last is the decimal separator.
    s = lastDot > lastComma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.')
  } else if (lastComma >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : (s.match(/,/g)?.length ?? 0) === 1 ? s.replace(',', '.') : ''
  } else if (lastDot >= 0 && (s.match(/\./g)?.length ?? 0) > 1) {
    s = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : ''
  }
  if (!s || !/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/.test(s)) return null
  let n = Number(s)
  if (!Number.isFinite(n)) return null
  if (percent) n = Number((n / 100).toPrecision(15))
  return negative ? -n : n
}
