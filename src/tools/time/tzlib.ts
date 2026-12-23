import { calendarDayDiff, formatOffset, pad, tzAbbreviation, tzOffsetMinutes, zoneCity, zonedParts, zonedToUtc } from './zones'

/** Value for <input type="datetime-local">: "2026-03-14T09:26". */
export function toLocalInput(date: Date, tz: string): string {
  const p = zonedParts(date, tz)
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** Parse a datetime-local value as wall-clock time in `tz`. */
export function fromLocalInput(value: string, tz: string): Date | null {
  const m = /^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value)
  if (!m) return null
  try {
    const d = zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] ?? 0), tz)
    return Number.isNaN(d.getTime()) ? null : d
  } catch {
    return null
  }
}

export interface ZoneRow {
  tz: string
  city: string
  time: string
  date: string
  offset: string
  abbr: string
  /** Calendar-day difference from the source zone (−1, 0, +1). */
  dayDiff: number
}

const dateFmt = new Map<string, Intl.DateTimeFormat>()
function formatDate(date: Date, tz: string): string {
  let f = dateFmt.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    dateFmt.set(tz, f)
  }
  return f.format(date)
}

export function describeZones(instant: Date, source: string, zones: string[]): ZoneRow[] {
  const src = zonedParts(instant, source)
  return zones.map((tz) => {
    const p = zonedParts(instant, tz)
    return {
      tz,
      city: tz === 'UTC' ? 'UTC' : zoneCity(tz),
      time: `${pad(p.hour)}:${pad(p.minute)}`,
      date: formatDate(instant, tz),
      offset: `UTC${formatOffset(tzOffsetMinutes(instant, tz))}`,
      abbr: tzAbbreviation(instant, tz),
      dayDiff: calendarDayDiff(src, p),
    }
  })
}

export type PlannerTone = 'work' | 'night' | 'edge'

/** Working hours 9–18 are "work", 22–07 is "night", the rest "edge". */
export function plannerTone(hour: number): PlannerTone {
  if (hour >= 9 && hour < 18) return 'work'
  if (hour >= 22 || hour < 7) return 'night'
  return 'edge'
}

export interface Planner {
  /** datetime-local values for each of the 24 source-zone hours. */
  columns: string[]
  selectedIndex: number
  rows: { tz: string; abbr: string; cells: { hour: number; label: string; dayDiff: number }[] }[]
}

/** 24 one-hour columns across the source zone's selected day, mapped into each zone. */
export function buildPlanner(local: string, source: string, zones: string[]): Planner | null {
  const m = /^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local)
  if (!m) return null
  const [y, mo, d, h] = [+m[1], +m[2], +m[3], +m[4]]
  const datePart = local.slice(0, local.indexOf('T'))
  const columns: string[] = []
  const instants: Date[] = []
  for (let hour = 0; hour < 24; hour++) {
    columns.push(`${datePart}T${pad(hour)}:00`)
    instants.push(zonedToUtc(y, mo, d, hour, 0, 0, source))
  }
  const srcDay = { year: y, month: mo, day: d }
  const rows = zones.map((tz) => ({
    tz,
    abbr: tzAbbreviation(instants[12], tz),
    cells: instants.map((t) => {
      const p = zonedParts(t, tz)
      return { hour: p.hour, label: p.minute ? `${pad(p.hour)}:${pad(p.minute)}` : pad(p.hour), dayDiff: calendarDayDiff(srcDay, p) }
    }),
  }))
  return { columns, selectedIndex: h, rows }
}
