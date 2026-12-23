/** Time-zone helpers built on Intl only (DST-correct, no manual offset tables). */

export interface ZonedParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
  millisecond: number
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
      era: 'short',
    })
    partsFormatters.set(timeZone, f)
  }
  return f
}

/** Wall-clock components of an instant in a zone. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {}
  for (const p of partsFormatter(timeZone).formatToParts(date)) out[p.type] = p.value
  let year = Number(out.year)
  if (out.era === 'BC' || out.era === 'B') year = 1 - year
  const ms = ((date.getTime() % 1000) + 1000) % 1000
  return {
    year,
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    millisecond: ms,
    weekday: WEEKDAYS[out.weekday] ?? 0,
  }
}

function utcFromParts(y: number, mo: number, d: number, h: number, mi: number, s: number, ms = 0): number {
  // Date.UTC maps years 0–99 to 1900–1999; shift by 400 years (exactly 146097 days) to avoid that.
  if (y >= 0 && y < 100) return Date.UTC(y + 400, mo - 1, d, h, mi, s, ms) - 146097 * 86400000
  return Date.UTC(y, mo - 1, d, h, mi, s, ms)
}

/** Offset of `timeZone` from UTC at `date`, in minutes (east positive). */
export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone)
  const asUtc = utcFromParts(p.year, p.month, p.day, p.hour, p.minute, p.second)
  const actual = Math.floor(date.getTime() / 1000) * 1000
  return Math.round((asUtc - actual) / 60000)
}

/**
 * Instant for a wall-clock time in a zone. Non-existent times (DST gap) roll
 * forward; ambiguous times (DST overlap) resolve to the earlier instant.
 */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, timeZone: string, ms = 0): Date {
  const guess = utcFromParts(y, mo, d, h, mi, s, ms)
  const offA = tzOffsetMinutes(new Date(guess - 86400000), timeZone)
  const offB = tzOffsetMinutes(new Date(guess + 86400000), timeZone)
  const candidates = [...new Set([offA, offB, tzOffsetMinutes(new Date(guess), timeZone)])]
  const consistent = candidates.map((o) => guess - o * 60000).filter((t) => tzOffsetMinutes(new Date(t), timeZone) * 60000 === guess - t)
  if (consistent.length) return new Date(Math.min(...consistent))
  // In a DST gap: shift forward by the gap (use the offset in force before it).
  return new Date(guess - Math.min(offA, offB) * 60000)
}

/** "+05:30", "-04:00", or "Z"-less "+00:00". `compact` → "+0530". */
export function formatOffset(minutes: number, compact = false): string {
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  const hh = String(Math.floor(abs / 60)).padStart(2, '0')
  const mm = String(abs % 60).padStart(2, '0')
  return compact ? `${sign}${hh}${mm}` : `${sign}${hh}:${mm}`
}

/** Short zone name such as "EST", "BST" or "GMT+5:30". */
export function tzAbbreviation(date: Date, timeZone: string, locale = 'en-US'): string {
  try {
    const part = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' }).formatToParts(date).find((p) => p.type === 'timeZoneName')
    return part?.value ?? ''
  } catch {
    return ''
  }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

let zoneCache: string[] | null = null

/** Every IANA zone the runtime knows, with UTC first. */
export function allTimeZones(): string[] {
  if (zoneCache) return zoneCache
  let list: string[] = []
  try {
    list = Intl.supportedValuesOf('timeZone')
  } catch {
    list = []
  }
  if (!list.length) list = ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo']
  zoneCache = ['UTC', ...list.filter((z) => z !== 'UTC')]
  return zoneCache
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** "America/New_York" → "New York" */
export function zoneCity(tz: string): string {
  const last = tz.split('/').pop() ?? tz
  return last.replace(/_/g, ' ')
}

export const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, '0')

/** Days between two calendar dates (b − a), each given as y/m/d. */
export function calendarDayDiff(a: Pick<ZonedParts, 'year' | 'month' | 'day'>, b: Pick<ZonedParts, 'year' | 'month' | 'day'>): number {
  return Math.round((utcFromParts(b.year, b.month, b.day, 0, 0, 0) - utcFromParts(a.year, a.month, a.day, 0, 0, 0)) / 86400000)
}
