/** What is behind a rise or fall between two periods? Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'
import { addPeriods, DAY, parseWhen, periodStart, type Period } from './when'

export interface Part {
  name: string
  before: number
  after: number
  change: number
  /** How far it moved beyond what the overall rate and ordinary noise explain. About 2 or more stands out. */
  odd: number
}
export interface Breakdown {
  column: number
  parts: Part[]
  /** How clearly the values moved differently, allowing for how many there are. Above 2 is unlikely to be noise. */
  score: number
}
export interface Drivers {
  before: number
  after: number
  /** Most telling first. */
  breakdowns: Breakdown[]
}

/** Periods that have data, newest first, and whether the newest has finished. */
export function periodsIn(t: Table, date: number, period: Period): { starts: number[]; partial: boolean } {
  const set = new Set<number>()
  let last = -Infinity
  for (const r of t.rows) {
    const at = parseWhen(r[date])
    if (at === null) continue
    if (at > last) last = at
    set.add(periodStart(at, period))
  }
  const starts = [...set].sort((a, b) => b - a)
  return { starts, partial: starts.length > 0 && period !== 'day' && last < addPeriods(starts[0], period, 1) - DAY }
}

export function findDrivers(t: Table, o: { date: number; value: number | null; period: Period; before: number; after: number; columns: number[] }): Drivers {
  const maps = o.columns.map(() => new Map<string, [before: number, after: number, squaresBefore: number, squaresAfter: number]>())
  const total: [number, number] = [0, 0]
  for (const r of t.rows) {
    const at = parseWhen(r[o.date])
    if (at === null) continue
    const s = periodStart(at, o.period)
    const side = s === o.after ? 1 : s === o.before ? 0 : null
    if (side === null) continue
    const v = o.value === null ? 1 : toNumber(r[o.value] ?? null)
    if (v === null) continue
    total[side] += v
    o.columns.forEach((c, i) => {
      const k = isEmpty(r[c] ?? null) ? '(blank)' : cellText(r[c])
      let x = maps[i].get(k)
      if (!x) maps[i].set(k, (x = [0, 0, 0, 0]))
      x[side] += v
      x[side ? 3 : 2] += v * v
    })
  }
  const [before, after] = total
  const rate = before ? after / before : 0
  const breakdowns = o.columns.map((column, i): Breakdown => {
    const parts = [...maps[i]].map(([name, [b, a, sb, sa]]): Part => {
      // The sum of squares is the usual estimate of how much a total of separate sales varies by chance.
      const noise = Math.sqrt(sa + rate * rate * sb)
      return { name, before: b, after: a, change: a - b, odd: noise ? (a - b * rate) / noise : 0 }
    })
    // A chi-square, scaled so a column with many values has no head start over one with few.
    const free = Math.max(1, parts.length - 1)
    const chi = parts.reduce((s, p) => s + p.odd ** 2, 0)
    return { column, parts: parts.sort((x, y) => Math.abs(y.change) - Math.abs(x.change)), score: parts.length > 1 ? (chi - free) / Math.sqrt(2 * free) : 0 }
  })
  return { before, after, breakdowns: breakdowns.sort((a, b) => b.score - a.score) }
}
