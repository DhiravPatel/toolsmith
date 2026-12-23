import { describe, expect, it } from 'vitest'
import { buildExpression, cronRuns, DEFAULT_BUILDER, describeCron, parseCron } from './cronlib'

const FROM = new Date('2026-01-01T00:00:00Z')
const next = (expr: string, count = 3, tz = 'UTC') => cronRuns(parseCron(expr), { tz, count, from: FROM, direction: 'next' }).dates.map((d) => d.toISOString())

describe('parseCron', () => {
  it('detects formats', () => {
    const p5 = parseCron('*/5 * * * *')
    expect(p5.ok && !p5.reboot && p5.format).toBe('5-field')
    const p6 = parseCron('*/30 * * * * *')
    expect(p6.ok && !p6.reboot && p6.format).toBe('6-field')
    const q = parseCron('0 0 12 ? * MON 2027')
    expect(q.ok && !q.reboot && q.format).toBe('quartz')
    const m = parseCron('@daily')
    expect(m.ok && !m.reboot && m.expanded).toBe('0 0 * * *')
    expect(parseCron('@reboot')).toMatchObject({ ok: true, reboot: true })
  })
  it('reports field-specific errors', () => {
    expect(parseCron('61 * * * *')).toMatchObject({ ok: false, field: 'minute' })
    expect(parseCron('* 24 * * *')).toMatchObject({ ok: false, field: 'hour' })
    expect(parseCron('* * 0 * *')).toMatchObject({ ok: false, field: 'dayOfMonth' })
    expect(parseCron('* * * FOO *')).toMatchObject({ ok: false, field: 'month' })
    expect(parseCron('* * * * 1#6')).toMatchObject({ ok: false, field: 'dayOfWeek' })
    expect(parseCron('*/0 * * * *')).toMatchObject({ ok: false })
    expect(parseCron('? * * * *')).toMatchObject({ ok: false })
    expect(parseCron('* * *')).toMatchObject({ ok: false })
    expect(parseCron('@sometimes')).toMatchObject({ ok: false })
  })
  it('describes fields', () => {
    const p = parseCron('*/15 9-17 * * 1-5')
    if (!p.ok || p.reboot) throw new Error('expected ok')
    expect(p.fields.map((f) => f.meaning)).toEqual(['every 15 minutes', 'hour 9 through 17', 'every day of month', 'every month', 'Monday through Friday'])
  })
})

describe('describeCron', () => {
  it('produces plain English', () => {
    expect(describeCron(parseCron('*/5 * * * *'), true)).toBe('Every 5 minutes')
    expect(describeCron(parseCron('0 9 * * 1-5'), true)).toBe('At 09:00, Monday through Friday')
    expect(describeCron(parseCron('0 9 * * 1-5'), false)).toBe('At 09:00 AM, Monday through Friday')
    expect(describeCron(parseCron('0 0 9 ? * 2#1'), true)).toMatch(/first Monday/)
    expect(describeCron(parseCron('@reboot'), true)).toMatch(/starts up/)
  })
})

describe('cronRuns', () => {
  it('lists next runs in UTC', () => {
    expect(next('*/5 * * * *')).toEqual(['2026-01-01T00:05:00.000Z', '2026-01-01T00:10:00.000Z', '2026-01-01T00:15:00.000Z'])
    expect(next('0 9 * * 1-5')).toEqual(['2026-01-01T09:00:00.000Z', '2026-01-02T09:00:00.000Z', '2026-01-05T09:00:00.000Z'])
    expect(next('@monthly', 2)).toEqual(['2026-02-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'])
    expect(next('0 9 * * 1#1', 2)).toEqual(['2026-01-05T09:00:00.000Z', '2026-02-02T09:00:00.000Z'])
  })
  it('evaluates in a time zone', () => {
    expect(next('0 9 * * *', 1, 'America/New_York')).toEqual(['2026-01-01T14:00:00.000Z'])
  })
  it('supports Quartz weekday numbering, W and year', () => {
    // Quartz 2 = Monday
    expect(next('0 0 9 ? * 2', 1)).toEqual(['2026-01-05T09:00:00.000Z'])
    // Weekday nearest the 1st of Feb 2026 (a Sunday) is Monday the 2nd; Aug 1 2026 is a Saturday → Monday 3rd.
    expect(next('0 0 12 1W * ?', 2)).toEqual(['2026-01-01T12:00:00.000Z', '2026-02-02T12:00:00.000Z'])
    expect(next('0 0 12 1 1 ? 2028', 1)).toEqual(['2028-01-01T12:00:00.000Z'])
    expect(cronRuns(parseCron('0 0 12 1 1 ? 2020'), { tz: 'UTC', count: 1, from: FROM, direction: 'next' }).error).toMatch(/No runs/)
  })
  it('lists previous runs', () => {
    const prev = cronRuns(parseCron('0 * * * *'), { tz: 'UTC', count: 2, from: FROM, direction: 'prev' }).dates.map((d) => d.toISOString())
    expect(prev).toEqual(['2025-12-31T23:00:00.000Z', '2025-12-31T22:00:00.000Z'])
  })
})

describe('builder', () => {
  it('writes expressions', () => {
    expect(buildExpression({ ...DEFAULT_BUILDER, frequency: 'minutes', interval: 5 })).toBe('*/5 * * * *')
    expect(buildExpression({ ...DEFAULT_BUILDER, frequency: 'weekly', weekdays: [1, 2, 3, 4, 5] })).toBe('0 9 * * 1-5')
    expect(buildExpression({ ...DEFAULT_BUILDER, frequency: 'weekly', weekdays: [0, 6] })).toBe('0 9 * * 0,6')
    expect(buildExpression({ ...DEFAULT_BUILDER, frequency: 'nth-weekday', nth: 1, weekday: 1 })).toBe('0 9 * * 1#1')
    expect(buildExpression({ ...DEFAULT_BUILDER, frequency: 'monthly', dayOfMonth: 'L', hour: 18 })).toBe('0 18 L * *')
  })
})
