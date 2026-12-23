import cronstrue from 'cronstrue'
import { CronExpressionParser } from 'cron-parser'
import { zonedParts } from './zones'

export type FieldKey = 'second' | 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek' | 'year'

export interface FieldSpec {
  key: FieldKey
  label: string
  min: number
  max: number
  names?: string[]
  allowed: string
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const FIELD_SPECS: Record<FieldKey, FieldSpec> = {
  second: { key: 'second', label: 'Second', min: 0, max: 59, allowed: '0–59  * , - /' },
  minute: { key: 'minute', label: 'Minute', min: 0, max: 59, allowed: '0–59  * , - /' },
  hour: { key: 'hour', label: 'Hour', min: 0, max: 23, allowed: '0–23  * , - /' },
  dayOfMonth: { key: 'dayOfMonth', label: 'Day of month', min: 1, max: 31, allowed: '1–31  * , - / ? L W' },
  month: { key: 'month', label: 'Month', min: 1, max: 12, names: MONTHS, allowed: '1–12 or JAN–DEC  * , - /' },
  dayOfWeek: { key: 'dayOfWeek', label: 'Day of week', min: 0, max: 7, names: DAYS, allowed: '0–7 (0 and 7 = Sun) or SUN–SAT  * , - / ? L #' },
  year: { key: 'year', label: 'Year', min: 1970, max: 2199, allowed: '1970–2199  * , - /' },
}

export const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}

export interface CronField {
  key: FieldKey
  raw: string
  spec: FieldSpec
  meaning: string
}

export type ParsedCron =
  | { ok: true; reboot: true; expression: string; format: 'macro' }
  | {
      ok: true
      reboot?: false
      expression: string
      /** Expanded expression (macros resolved). */
      expanded: string
      format: '5-field' | '6-field' | 'quartz' | 'macro'
      quartz: boolean
      fields: CronField[]
    }
  | { ok: false; error: string; field?: FieldKey }

const ORDER_5: FieldKey[] = ['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek']
const ORDER_6: FieldKey[] = ['second', ...ORDER_5]
const ORDER_7: FieldKey[] = [...ORDER_6, 'year']

function resolveValue(token: string, spec: FieldSpec, quartz: boolean): number | null {
  const up = token.toUpperCase()
  if (spec.names) {
    const i = spec.names.indexOf(up)
    if (i >= 0) return spec.key === 'month' ? i + 1 : quartz ? i + 1 : i
  }
  if (!/^\d+$/.test(token)) return null
  return Number(token)
}

/** Validate one field; returns an error message or null. */
export function validateField(raw: string, spec: FieldSpec, quartz: boolean): string | null {
  const name = spec.label
  const dowMin = quartz ? 1 : 0
  const min = spec.key === 'dayOfWeek' ? dowMin : spec.min
  const max = spec.key === 'dayOfWeek' ? 7 : spec.max
  const range = `${min}–${max}`
  const checkNum = (tok: string): string | null => {
    const v = resolveValue(tok, spec, quartz)
    if (v === null) return `${name}: “${tok}” is not a valid value (allowed ${spec.allowed}).`
    if (v < min || v > max) return `${name}: ${tok} is out of range ${range}.`
    return null
  }
  if (!raw) return `${name} is missing.`
  for (const part of raw.split(',')) {
    if (!part) return `${name}: empty item in list “${raw}”.`
    if (part === '*') continue
    if (part === '?') {
      if (spec.key !== 'dayOfMonth' && spec.key !== 'dayOfWeek') return `${name}: “?” is only allowed in day-of-month or day-of-week.`
      continue
    }
    if (spec.key === 'dayOfMonth') {
      if (part === 'L' || part === 'LW') continue
      if (/^L-\d+$/.test(part)) {
        const n = Number(part.slice(2))
        if (n > 30) return `${name}: offset in ${part} must be 0–30.`
        continue
      }
      if (/^\d+W$/.test(part)) {
        const err = checkNum(part.slice(0, -1))
        if (err) return err
        continue
      }
    }
    if (spec.key === 'dayOfWeek') {
      if (part === 'L') continue
      const hash = /^([A-Za-z]+|\d+)#(\d+)$/.exec(part)
      if (hash) {
        const err = checkNum(hash[1])
        if (err) return err
        const nth = Number(hash[2])
        if (nth < 1 || nth > 5) return `${name}: “#${hash[2]}” must be 1–5 (the nth weekday of the month).`
        continue
      }
      const last = /^([A-Za-z]+|\d+)L$/.exec(part)
      if (last) {
        const err = checkNum(last[1])
        if (err) return err
        continue
      }
    }
    const [base, step, extra] = part.split('/')
    if (extra !== undefined) return `${name}: “${part}” has more than one “/”.`
    if (step !== undefined) {
      if (!/^\d+$/.test(step) || Number(step) === 0) return `${name}: step “/${step}” must be a positive whole number.`
      if (Number(step) > max) return `${name}: step /${step} is larger than the field’s range ${range}.`
    }
    if (base === '*' || (base === '' && step !== undefined)) {
      if (base === '') return `${name}: “${part}” needs a start before “/” (use */${step}).`
      continue
    }
    const [a, b, c] = base.split('-')
    if (c !== undefined) return `${name}: “${base}” is not a valid range.`
    const errA = checkNum(a)
    if (errA) return errA
    if (b !== undefined) {
      const errB = checkNum(b)
      if (errB) return errB
      const va = resolveValue(a, spec, quartz)!
      const vb = resolveValue(b, spec, quartz)!
      if (va > vb && spec.key !== 'dayOfWeek') return `${name}: range ${base} goes backwards.`
    }
  }
  return null
}

function listify(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** Short meaning of one field for the breakdown table. */
export function describeField(raw: string, spec: FieldSpec, quartz: boolean): string {
  const unit = spec.label.toLowerCase()
  const nameOf = (tok: string): string => {
    const v = resolveValue(tok, spec, quartz)
    if (v === null) return tok
    if (spec.key === 'month') return MONTH_NAMES[v - 1] ?? tok
    if (spec.key === 'dayOfWeek') return DAY_NAMES[(quartz ? v - 1 : v) % 7] ?? tok
    return String(v)
  }
  if (raw === '*') return `every ${unit}`
  if (raw === '?') return 'no specific value'
  const parts = raw.split(',').map((part) => {
    if (spec.key === 'dayOfMonth') {
      if (part === 'L') return 'the last day of the month'
      if (part === 'LW') return 'the last weekday of the month'
      if (/^L-\d+$/.test(part)) return `${part.slice(2)} day(s) before the last day`
      if (/^\d+W$/.test(part)) return `the weekday nearest day ${part.slice(0, -1)}`
    }
    if (spec.key === 'dayOfWeek') {
      if (part === 'L') return quartz ? 'Saturday' : 'the last day of the week'
      const hash = /^(.+)#(\d)$/.exec(part)
      if (hash) return `the ${['', 'first', 'second', 'third', 'fourth', 'fifth'][Number(hash[2])]} ${nameOf(hash[1])} of the month`
      const last = /^(.+)L$/.exec(part)
      if (last) return `the last ${nameOf(last[1])} of the month`
    }
    const [base, step] = part.split('/')
    if (step) {
      if (base === '*') return `every ${step} ${unit}s`
      if (base.includes('-')) {
        const [a, b] = base.split('-')
        return `every ${step} ${unit}s from ${nameOf(a)} through ${nameOf(b)}`
      }
      return `every ${step} ${unit}s starting at ${nameOf(base)}`
    }
    if (base.includes('-')) {
      const [a, b] = base.split('-')
      return `${nameOf(a)} through ${nameOf(b)}`
    }
    return nameOf(base)
  })
  const prefix = ['second', 'minute', 'hour', 'year'].includes(spec.key) && !raw.includes('/') ? `${unit} ` : ''
  return prefix + listify(parts)
}

/** Parse and validate any supported cron syntax. */
export function parseCron(input: string): ParsedCron {
  const expression = input.trim().replace(/\s+/g, ' ')
  if (!expression) return { ok: false, error: 'Enter a cron expression.' }
  const lower = expression.toLowerCase()
  if (lower === '@reboot') return { ok: true, reboot: true, expression, format: 'macro' }
  let expanded = expression
  let format: '5-field' | '6-field' | 'quartz' | 'macro'
  if (lower.startsWith('@')) {
    const m = MACROS[lower]
    if (!m) return { ok: false, error: `Unknown macro “${expression}”. Supported: ${[...Object.keys(MACROS), '@reboot'].join(', ')}.` }
    expanded = m
    format = 'macro'
  }
  const parts = expanded.split(' ')
  if (parts.length < 5 || parts.length > 7)
    return { ok: false, error: `Expected 5 fields (minute hour day month weekday), 6 with seconds, or 7 for Quartz with year — got ${parts.length}.` }
  const order = parts.length === 5 ? ORDER_5 : parts.length === 6 ? ORDER_6 : ORDER_7
  const quartz = parts.length === 7 || parts.includes('?')
  format ??= parts.length === 5 ? '5-field' : quartz ? 'quartz' : '6-field'
  const fields: CronField[] = []
  for (let i = 0; i < order.length; i++) {
    const spec = FIELD_SPECS[order[i]]
    const err = validateField(parts[i], spec, quartz)
    if (err) return { ok: false, error: err, field: spec.key }
    fields.push({ key: spec.key, raw: parts[i], spec, meaning: describeField(parts[i], spec, quartz) })
  }
  return { ok: true, expression, expanded, format, quartz, fields }
}

/** Plain-English description via cronstrue. */
export function describeCron(parsed: ParsedCron, use24Hour: boolean): string {
  if (!parsed.ok) return ''
  if (parsed.reboot) return 'Once, when the system (or cron daemon) starts up.'
  return cronstrue.toString(parsed.expanded, {
    use24HourTimeFormat: use24Hour,
    dayOfWeekStartIndexZero: !parsed.quartz,
    throwExceptionOnParseError: true,
    verbose: false,
  })
}

/** Quartz numbers weekdays 1–7 from Sunday; cron-parser expects 0–6. */
function shiftQuartzDow(field: string): string {
  // Shift every weekday number but leave step values (after "/") alone.
  return field.replace(/(^|[,\-/])(\d+)(?=$|[,\-/#L])/g, (all: string, pre: string, num: string) => (pre === '/' ? all : `${pre}${Math.max(0, Number(num) - 1)}`))
}

interface Plan {
  expr: string
  filters: ((d: Date) => boolean)[]
  yearRange: [number, number] | null
}

function expandYears(raw: string): Set<number> | null {
  if (raw === '*' || raw === '?') return null
  const out = new Set<number>()
  for (const part of raw.split(',')) {
    const [base, stepS] = part.split('/')
    const step = stepS ? Number(stepS) : 1
    let [a, b] = base === '*' ? [1970, 2199] : base.split('-').map(Number)
    if (b === undefined) b = stepS ? 2199 : a
    for (let y = a; y <= b; y += step) out.add(y)
  }
  return out
}

/** Weekday nearest to `day` in the month, never crossing month bounds (Quartz W). */
function nearestWeekday(year: number, month: number, day: number): number {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const d = Math.min(day, last)
  const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay()
  if (dow === 6) return d === 1 ? 3 : d - 1
  if (dow === 0) return d === last ? d - 2 : d + 1
  return d
}

function buildPlan(parsed: Extract<ParsedCron, { ok: true; reboot?: false }>, tz: string): Plan {
  const get = (k: FieldKey) => parsed.fields.find((f) => f.key === k)?.raw ?? '*'
  const filters: ((d: Date) => boolean)[] = []
  let dom = get('dayOfMonth')
  let dow = get('dayOfWeek')
  if (parsed.quartz) dow = shiftQuartzDow(dow)
  // cron-parser has no "W" — evaluate it ourselves on top of a daily schedule.
  if (/W/i.test(dom)) {
    const items = dom.split(',')
    dom = '*'
    filters.push((d) => {
      const p = zonedParts(d, tz)
      const last = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()
      return items.some((it) => {
        if (it === 'LW') {
          const lastDow = new Date(Date.UTC(p.year, p.month - 1, last)).getUTCDay()
          return p.day === (lastDow === 6 ? last - 1 : lastDow === 0 ? last - 2 : last)
        }
        if (/^\d+W$/.test(it)) return p.day === nearestWeekday(p.year, p.month, Number(it.slice(0, -1)))
        if (it === 'L') return p.day === last
        return false
      })
    })
  }
  if (dom === '?') dom = '*'
  if (dow === '?') dow = '*'
  const years = expandYears(get('year'))
  if (years) filters.push((d) => years.has(zonedParts(d, tz).year))
  const yearRange: [number, number] | null = years && years.size ? [Math.min(...years), Math.max(...years)] : null
  const expr = [get('second') === '*' && !parsed.fields.some((f) => f.key === 'second') ? '0' : get('second'), get('minute'), get('hour'), dom, get('month'), dow].join(' ')
  return { expr, filters, yearRange }
}

export interface RunsResult {
  dates: Date[]
  error?: string
}

const MAX_CANDIDATES = 200_000

/** Next (or previous) `count` run times from `from`, evaluated in `tz`. */
export function cronRuns(parsed: ParsedCron, opts: { tz: string; count: number; from: Date; direction: 'next' | 'prev' }): RunsResult {
  if (!parsed.ok || parsed.reboot) return { dates: [] }
  const { tz, count, direction } = opts
  let plan: Plan
  try {
    plan = buildPlan(parsed, tz)
  } catch (e) {
    return { dates: [], error: e instanceof Error ? e.message : String(e) }
  }
  let from = opts.from
  if (plan.yearRange) {
    const [lo, hi] = plan.yearRange
    const y = from.getUTCFullYear()
    if (direction === 'next') {
      if (y > hi) return { dates: [], error: `No runs after ${hi} — the year field has ended.` }
      if (y < lo) from = new Date(Date.UTC(lo - 1, 11, 30))
    } else {
      if (y < lo) return { dates: [], error: `No runs before ${lo}.` }
      if (y > hi) from = new Date(Date.UTC(hi + 1, 0, 2))
    }
  }
  try {
    const it = CronExpressionParser.parse(plan.expr, { tz, currentDate: from })
    const dates: Date[] = []
    let guard = 0
    while (dates.length < count && guard++ < MAX_CANDIDATES) {
      const has = direction === 'next' ? it.hasNext() : it.hasPrev()
      if (!has) break
      const d = (direction === 'next' ? it.next() : it.prev()).toDate()
      if (plan.filters.every((f) => f(d))) dates.push(d)
      if (plan.yearRange) {
        const y = d.getUTCFullYear()
        if ((direction === 'next' && y > plan.yearRange[1] + 1) || (direction === 'prev' && y < plan.yearRange[0] - 1)) break
      }
    }
    return { dates }
  } catch (e) {
    return { dates: [], error: e instanceof Error ? e.message : String(e) }
  }
}

/* ---------- Builder ---------- */

export interface Preset {
  label: string
  expression: string
}

export const PRESETS: Preset[] = [
  { label: 'Every minute', expression: '* * * * *' },
  { label: 'Every 5 minutes', expression: '*/5 * * * *' },
  { label: 'Every 15 minutes', expression: '*/15 * * * *' },
  { label: 'Every hour', expression: '0 * * * *' },
  { label: 'Every 6 hours', expression: '0 */6 * * *' },
  { label: 'Daily at midnight', expression: '0 0 * * *' },
  { label: 'Weekdays at 9am', expression: '0 9 * * 1-5' },
  { label: 'Weekends at 10am', expression: '0 10 * * 0,6' },
  { label: 'Every Monday 8:30', expression: '30 8 * * 1' },
  { label: 'First Monday of month', expression: '0 9 * * 1#1' },
  { label: 'Last day of month', expression: '0 18 L * *' },
  { label: '1st of every month', expression: '0 0 1 * *' },
  { label: 'Quarterly', expression: '0 0 1 1,4,7,10 *' },
  { label: 'Yearly (Jan 1)', expression: '@yearly' },
  { label: 'Every 30 s (6-field)', expression: '*/30 * * * * *' },
]

export type Frequency = 'minutes' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'nth-weekday' | 'yearly'

export interface BuilderState {
  frequency: Frequency
  interval: number
  minute: number
  hour: number
  weekdays: number[]
  dayOfMonth: number | 'L'
  nth: number | 'L'
  weekday: number
  month: number
}

export const DEFAULT_BUILDER: BuilderState = { frequency: 'daily', interval: 5, minute: 0, hour: 9, weekdays: [1, 2, 3, 4, 5], dayOfMonth: 1, nth: 1, weekday: 1, month: 1 }

function compressDays(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  if (!sorted.length) return '*'
  const out: string[] = []
  let start = sorted[0]
  let prev = sorted[0]
  for (const d of [...sorted.slice(1), Infinity]) {
    if (d === prev + 1) {
      prev = d
      continue
    }
    out.push(start === prev ? String(start) : prev === start + 1 ? `${start},${prev}` : `${start}-${prev}`)
    start = prev = d
  }
  return out.join(',')
}

export function buildExpression(b: BuilderState): string {
  const m = b.minute
  const h = b.hour
  switch (b.frequency) {
    case 'minutes':
      return b.interval <= 1 ? '* * * * *' : `*/${b.interval} * * * *`
    case 'hourly':
      return b.interval <= 1 ? `${m} * * * *` : `${m} */${b.interval} * * *`
    case 'daily':
      return `${m} ${h} * * *`
    case 'weekly':
      return `${m} ${h} * * ${compressDays(b.weekdays)}`
    case 'monthly':
      return `${m} ${h} ${b.dayOfMonth} * *`
    case 'nth-weekday':
      return b.nth === 'L' ? `${m} ${h} * * ${b.weekday}L` : `${m} ${h} * * ${b.weekday}#${b.nth}`
    case 'yearly':
      return `${m} ${h} ${b.dayOfMonth} ${b.month} *`
  }
}

export const CHEAT_SHEET: { symbol: string; meaning: string; example: string }[] = [
  { symbol: '*', meaning: 'Any value', example: '* * * * * — every minute' },
  { symbol: ',', meaning: 'List of values', example: '0 9,17 * * * — 09:00 and 17:00' },
  { symbol: '-', meaning: 'Range of values', example: '0 9 * * 1-5 — weekdays at 09:00' },
  { symbol: '/', meaning: 'Step values', example: '*/15 * * * * — every 15 minutes' },
  { symbol: 'L', meaning: 'Last (day of month, or “5L” = last Friday)', example: '0 0 L * * — last day of month' },
  { symbol: 'W', meaning: 'Nearest weekday to a day of month', example: '0 0 15W * * — weekday nearest the 15th' },
  { symbol: '#', meaning: 'Nth weekday of the month', example: '0 9 * * 1#1 — first Monday' },
  { symbol: '?', meaning: 'No specific value (Quartz, day fields)', example: '0 0 12 ? * MON — Quartz, Mondays at noon' },
]

export { DAY_NAMES, MONTH_NAMES }
