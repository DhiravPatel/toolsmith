import { describe, expect, it } from 'vitest'
import {
  addDuration,
  addMonths,
  batchToCsv,
  convertBatch,
  dayOfYear,
  detectUnit,
  diffDates,
  formatAll,
  isLeapYear,
  isoInZone,
  isoWeek,
  parseRelative,
  parseTimestamp,
  relativeTime,
  rfc2822,
  ZERO_DURATION,
} from './timestamp'
import { formatOffset, tzOffsetMinutes, zonedParts, zonedToUtc } from './zones'
import { buildPlanner, describeZones, fromLocalInput, plannerTone, toLocalInput } from './tzlib'

const NOW = new Date('2026-03-14T09:26:53.000Z')

describe('detectUnit', () => {
  it('detects units by magnitude', () => {
    expect(detectUnit(1773480413)).toBe('s')
    expect(detectUnit(1773480413123)).toBe('ms')
    expect(detectUnit(1773480413123456)).toBe('us')
    expect(detectUnit(Number('1773480413123456789'))).toBe('ns')
    expect(detectUnit(0)).toBe('s')
    expect(detectUnit(-1773480413)).toBe('s')
  })
})

describe('parseTimestamp', () => {
  it('parses every epoch unit to the same instant', () => {
    for (const v of ['1773480413', '1773480413000', '1773480413000000', '1773480413000000000']) {
      const r = parseTimestamp(v)
      expect(r.ok && r.date.toISOString()).toBe('2026-03-14T09:26:53.000Z')
    }
  })
  it('honours a unit override', () => {
    const r = parseTimestamp('1773480413', { unit: 'ms' })
    expect(r.ok && r.date.toISOString()).toBe('1970-01-21T12:38:00.413Z')
  })
  it('accepts separators and decimals', () => {
    const r = parseTimestamp('1_773_480_413.5')
    expect(r.ok && r.date.getTime()).toBe(1773480413500)
  })
  it('parses ISO 8601, RFC 2822 and HTTP dates', () => {
    const iso = parseTimestamp('2026-03-14T09:26:53Z')
    expect(iso.ok && iso.kind).toBe('ISO 8601')
    const rfc = parseTimestamp('Sat, 14 Mar 2026 09:26:53 +0000')
    expect(rfc.ok && rfc.date.getTime()).toBe(NOW.getTime())
    expect(rfc.ok && rfc.kind).toBe('RFC 2822 / HTTP date')
    const micro = parseTimestamp('2026-03-14T09:26:53.123456Z')
    expect(micro.ok && micro.date.getTime()).toBe(NOW.getTime() + 123)
  })
  it('rejects garbage and out-of-range values with a message', () => {
    const r = parseTimestamp('banana')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/Couldn't read/)
    expect(parseTimestamp('9'.repeat(30), { unit: 's' }).ok).toBe(false)
    expect(parseTimestamp('  ').ok).toBe(false)
  })
})

describe('parseRelative', () => {
  const rel = (s: string, tz = 'UTC') => parseRelative(s, NOW, tz)?.toISOString()
  it('handles keywords', () => {
    expect(rel('now')).toBe(NOW.toISOString())
    expect(rel('today')).toBe('2026-03-14T00:00:00.000Z')
    expect(rel('tomorrow')).toBe('2026-03-15T00:00:00.000Z')
    expect(rel('yesterday')).toBe('2026-03-13T00:00:00.000Z')
    expect(rel('noon')).toBe('2026-03-14T12:00:00.000Z')
  })
  it('handles signed offsets and combinations', () => {
    expect(rel('+2h')).toBe('2026-03-14T11:26:53.000Z')
    expect(rel('-3d')).toBe('2026-03-11T09:26:53.000Z')
    expect(rel('+1w 2d')).toBe('2026-03-23T09:26:53.000Z')
    expect(rel('now - 90 min')).toBe('2026-03-14T07:56:53.000Z')
    expect(rel('tomorrow +9h')).toBe('2026-03-15T09:00:00.000Z')
    expect(rel('+1mo')).toBe('2026-04-14T09:26:53.000Z')
  })
  it('handles "in …" and "… ago"', () => {
    expect(rel('in 3 hours')).toBe('2026-03-14T12:26:53.000Z')
    expect(rel('2 days ago')).toBe('2026-03-12T09:26:53.000Z')
    expect(rel('1 year ago')).toBe('2025-03-14T09:26:53.000Z')
  })
  it('uses the zone for day boundaries', () => {
    expect(rel('today', 'Asia/Tokyo')).toBe('2026-03-13T15:00:00.000Z')
  })
  it('returns null for non-relative text', () => {
    expect(rel('2 days')).toBeUndefined()
    expect(rel('+2 parsecs')).toBeUndefined()
    expect(rel('hello')).toBeUndefined()
  })
})

describe('calendar helpers', () => {
  it('computes ISO week numbers including year boundaries', () => {
    expect(isoWeek(2026, 3, 14)).toEqual({ year: 2026, week: 11 })
    expect(isoWeek(2021, 1, 3)).toEqual({ year: 2020, week: 53 })
    expect(isoWeek(2024, 12, 30)).toEqual({ year: 2025, week: 1 })
    expect(isoWeek(2026, 1, 1)).toEqual({ year: 2026, week: 1 })
  })
  it('day of year and leap years', () => {
    expect(dayOfYear(2024, 12, 31)).toBe(366)
    expect(dayOfYear(2026, 3, 1)).toBe(60)
    expect(isLeapYear(2000)).toBe(true)
    expect(isLeapYear(1900)).toBe(false)
    expect(isLeapYear(2028)).toBe(true)
  })
  it('clamps month arithmetic to the end of the month', () => {
    expect(addMonths(new Date('2026-01-31T00:00:00Z'), 1, 'UTC').toISOString()).toBe('2026-02-28T00:00:00.000Z')
    expect(addMonths(new Date('2024-02-29T00:00:00Z'), 12, 'UTC').toISOString()).toBe('2025-02-28T00:00:00.000Z')
  })
  it('relativeTime picks sensible units', () => {
    expect(relativeTime(new Date(NOW.getTime() - 3 * 3600000), NOW)).toBe('3 hours ago')
    expect(relativeTime(new Date(NOW.getTime() + 2 * 86400000), NOW)).toBe('in 2 days')
    expect(relativeTime(NOW, NOW)).toBe('now')
  })
})

describe('formats', () => {
  it('produces zone-aware strings', () => {
    expect(isoInZone(NOW, 'Asia/Kolkata')).toBe('2026-03-14T14:56:53.000+05:30')
    expect(rfc2822(NOW, 'America/New_York')).toBe('Sat, 14 Mar 2026 05:26:53 -0400')
    const rows = Object.fromEntries(formatAll(NOW, 'UTC', NOW).map((r) => [r.id, r.value]))
    expect(rows['unix-s']).toBe('1773480413')
    expect(rows.http).toBe('Sat, 14 Mar 2026 09:26:53 GMT')
    expect(rows.sql).toBe('2026-03-14 09:26:53')
    expect(rows.rfc3339).toBe('2026-03-14T09:26:53+00:00')
    expect(rows.quarter).toBe('Q1 2026')
    expect(rows.week).toMatch(/^2026-W11/)
  })
})

describe('zones', () => {
  it('handles DST offsets via Intl', () => {
    expect(tzOffsetMinutes(new Date('2026-01-15T12:00:00Z'), 'America/New_York')).toBe(-300)
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'America/New_York')).toBe(-240)
    expect(formatOffset(330)).toBe('+05:30')
    expect(formatOffset(-240, true)).toBe('-0400')
  })
  it('converts wall-clock time to UTC across DST transitions', () => {
    expect(zonedToUtc(2026, 7, 1, 9, 0, 0, 'Europe/London').toISOString()).toBe('2026-07-01T08:00:00.000Z')
    // Spring-forward gap (02:30 does not exist) rolls forward to 03:30 EDT.
    expect(zonedToUtc(2026, 3, 8, 2, 30, 0, 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z')
    // Fall-back overlap resolves to the earlier instant (EDT).
    expect(zonedToUtc(2026, 11, 1, 1, 30, 0, 'America/New_York').toISOString()).toBe('2026-11-01T05:30:00.000Z')
    const p = zonedParts(new Date('2026-03-14T23:30:00Z'), 'Asia/Tokyo')
    expect([p.day, p.hour, p.weekday]).toEqual([15, 8, 0])
  })
  it('round-trips datetime-local values and computes day differences', () => {
    const d = fromLocalInput('2026-03-14T23:30', 'America/New_York')!
    expect(toLocalInput(d, 'America/New_York')).toBe('2026-03-14T23:30')
    const rows = describeZones(d, 'America/New_York', ['Asia/Tokyo', 'UTC'])
    expect(rows[0].dayDiff).toBe(1)
    expect(rows[0].time).toBe('12:30')
    expect(fromLocalInput('nope', 'UTC')).toBeNull()
  })
  it('builds a 24-column planner', () => {
    const p = buildPlanner('2026-03-14T10:15', 'UTC', ['UTC', 'Asia/Kolkata'])!
    expect(p.columns).toHaveLength(24)
    expect(p.selectedIndex).toBe(10)
    expect(p.rows[1].cells[0].label).toBe('05:30')
    expect(plannerTone(10)).toBe('work')
    expect(plannerTone(23)).toBe('night')
    expect(plannerTone(19)).toBe('edge')
  })
})

describe('batch', () => {
  it('converts lines and reports failures', () => {
    const { rows } = convertBatch('1773480413\n\nnope\n2026-03-14T09:26:53Z', { unit: 'auto', tz: 'UTC', now: NOW })
    expect(rows).toHaveLength(3)
    expect(rows[0].isoUtc).toBe('2026-03-14T09:26:53.000Z')
    expect(rows[1].ok).toBe(false)
    expect(rows[2].line).toBe(4)
    const csv = batchToCsv(rows, 'UTC')
    expect(csv.split('\n')[0]).toBe('input,unix_seconds,unix_ms,iso_utc,iso_UTC,detected,error')
    expect(csv.split('\n')).toHaveLength(4)
  })
})

describe('diff & add', () => {
  it('computes calendar differences and totals', () => {
    const d = diffDates(new Date('2024-01-31T00:00:00Z'), new Date('2025-03-01T06:30:00Z'))
    expect([d.years, d.months, d.days, d.hours, d.minutes]).toEqual([1, 1, 1, 6, 30])
    expect(d.totals.days).toBeCloseTo(395.27, 2)
    const neg = diffDates(new Date('2026-01-02T00:00:00Z'), new Date('2026-01-01T00:00:00Z'))
    expect(neg.sign).toBe(-1)
    expect(neg.days).toBe(1)
  })
  it('adds and subtracts durations', () => {
    const base = new Date('2026-01-31T10:00:00Z')
    expect(addDuration(base, { ...ZERO_DURATION, months: 1, days: 1 }, 1).toISOString()).toBe('2026-03-01T10:00:00.000Z')
    expect(addDuration(base, { ...ZERO_DURATION, hours: 12 }, -1).toISOString()).toBe('2026-01-30T22:00:00.000Z')
  })
})

describe('calendar overflow', () => {
  it('adds days across month and year boundaries in any zone', () => {
    const base = new Date('2026-12-22T18:00:00Z')
    expect(addDuration(base, { ...ZERO_DURATION, days: 30 }, 1, 'Asia/Kolkata').toISOString()).toBe('2027-01-21T18:00:00.000Z')
    const d = diffDates(new Date('2026-12-21T18:30:00Z'), new Date('2027-01-01T00:00:00Z'), 'Asia/Kolkata')
    expect([d.years, d.months, d.days, d.hours, d.minutes]).toEqual([0, 0, 10, 5, 30])
    expect(zonedToUtc(50, 1, 1, 0, 0, 0, 'UTC').getUTCFullYear()).toBe(50)
  })
})
