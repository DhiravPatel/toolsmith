/** Dates and periods for analysis. Times are kept as written, so a day never moves with the time zone. Pure. */
import { inferTypes, isEmpty } from '@/lib/data/infer'
import type { Cell, ColumnType, Table } from '@/lib/data/types'

export type Period = 'day' | 'week' | 'month' | 'quarter' | 'year'
export const PERIODS: { value: Period; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
]
export const DAY = 86_400_000
const DATE = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?\s*$/

/** `exact` applies the time zone, which matters for the order of events but not for calendar days. */
export function parseWhen(v: Cell | undefined, exact = false): number | null {
  const m = typeof v === 'string' ? DATE.exec(v) : null
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const day = Date.UTC(y, mo - 1, d)
  // Date.UTC turns 31 February into March, so check that it came back the same.
  const back = new Date(day)
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null
  let ms = day + ((Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0)) * 60 + Number(m[6] ?? 0) + Number(m[7] ?? 0)) * 1000
  const zone = /^([+-])(\d{2}):?(\d{2})$/.exec(m[8] ?? '')
  if (exact && zone) ms -= (zone[1] === '+' ? 1 : -1) * (Number(zone[2]) * 60 + Number(zone[3])) * 60_000
  return ms
}

export function periodStart(ms: number, p: Period): number {
  const d = new Date(ms)
  const [y, m] = [d.getUTCFullYear(), d.getUTCMonth()]
  if (p === 'year') return Date.UTC(y, 0, 1)
  if (p === 'quarter') return Date.UTC(y, m - (m % 3), 1)
  if (p === 'month') return Date.UTC(y, m, 1)
  const day = Date.UTC(y, m, d.getUTCDate())
  // Weeks start on Monday.
  return p === 'week' ? day - ((d.getUTCDay() + 6) % 7) * DAY : day
}

/** `start` must be the start of a period. */
export function addPeriods(start: number, p: Period, n: number): number {
  if (p === 'day') return start + n * DAY
  if (p === 'week') return start + n * 7 * DAY
  const d = new Date(start)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n * (p === 'month' ? 1 : p === 'quarter' ? 3 : 12), 1)
}

/** Whole periods from one start to another. */
export function periodsBetween(a: number, b: number, p: Period): number {
  if (p === 'day' || p === 'week') return Math.round((b - a) / (p === 'day' ? DAY : 7 * DAY))
  const [x, y] = [new Date(a), new Date(b)]
  const months = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth()
  return Math.round(months / (p === 'month' ? 1 : p === 'quarter' ? 3 : 12))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function periodLabel(start: number, p: Period): string {
  const d = new Date(start)
  const y = d.getUTCFullYear()
  if (p === 'year') return String(y)
  if (p === 'quarter') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${y}`
  const month = MONTHS[d.getUTCMonth()]
  return p === 'month' ? `${month} ${y}` : `${d.getUTCDate()} ${month} ${y}`
}
/** For use in a sentence: "in March", "on 4 March", "in the week of 9 March". */
export const inPeriod = (label: string, p: Period) => (p === 'day' ? `on ${label}` : p === 'week' ? `in the week of ${label}` : `in ${label}`)
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export interface ColumnGuess {
  types: ColumnType[]
  dates: number[]
  /** Measures, without ID numbers. */
  numbers: number[]
  /** Columns with a handful of repeated values, good for grouping. */
  groups: number[]
  person: number | null
  item: number | null
}

/** A first choice for every picker. The user can change all of them. */
export function guessColumns(t: Table): ColumnGuess {
  const types = inferTypes(t)
  const all = t.columns.map((_, i) => i)
  const isId = (i: number) => /(^|[_\s-])(id|no|number|code|key|zip|postcode|phone|year)$|[a-z]Id$/i.test(t.columns[i])
  const dates = all.filter((i) => types[i] === 'date')
  const number = all.filter((i) => types[i] === 'number' || types[i] === 'integer')
  const sample = t.rows.slice(0, 5000)
  const distinct = (i: number) => new Set(sample.map((r) => r[i]).filter((v) => !isEmpty(v ?? null))).size
  const groups = all.filter((i) => (types[i] === 'text' || types[i] === 'boolean') && distinct(i) >= 2 && distinct(i) <= Math.max(2, Math.min(200, sample.length / 3)))
  const find = (re: RegExp) => all.find((i) => re.test(t.columns[i])) ?? null
  const numbers = number.filter((i) => !isId(i))
  // Money first: it is what people usually add up.
  const money = numbers.filter((i) => /amount|total|revenue|sales|spen[dt]|value|cost/i.test(t.columns[i]))
  return {
    types, dates, groups, numbers: [...money, ...numbers.filter((i) => !money.includes(i))],
    person: find(/customer|user|client|member|visitor|account|person/i) ?? find(/e-?mail/i),
    item: find(/product|item|sku|article/i) ?? groups[0] ?? null,
  }
}
export const NO_DATES = 'There is no date column in this file. Dates need to look like 2026-03-14. The Spreadsheet viewer & cleaner can fix other formats.'
