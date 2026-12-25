/** Totals over time, with a moving average and a forecast. Pure. */
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'
import { addPeriods, DAY, parseWhen, periodLabel, periodsBetween, periodStart, type Period } from './when'

export type TrendAgg = 'sum' | 'avg' | 'count'
export interface TrendPoint {
  start: number
  label: string
  value: number | null
  average: number | null
}
export interface Trend {
  points: TrendPoint[]
  /** Rows without a usable date or number. */
  skipped: number
  /** The last period has not finished, so it would look like a drop. */
  partial: boolean
}
const MAX = 5000

export function buildTrend(t: Table, o: { date: number; value: number | null; agg: TrendAgg; period: Period; smooth: number }): Trend {
  const acc = new Map<number, { n: number; sum: number }>()
  let [skipped, first, last] = [0, Infinity, -Infinity]
  for (const r of t.rows) {
    const at = parseWhen(r[o.date])
    const v = o.agg === 'count' || o.value === null ? 1 : toNumber(r[o.value] ?? null)
    if (at === null || v === null) {
      skipped++
      continue
    }
    if (at < first) first = at
    if (at > last) last = at
    const k = periodStart(at, o.period)
    const a = acc.get(k)
    if (a) {
      a.n++
      a.sum += v
    } else acc.set(k, { n: 1, sum: v })
  }
  if (!acc.size) return { points: [], skipped, partial: false }
  const from = periodStart(first, o.period)
  const n = periodsBetween(from, periodStart(last, o.period), o.period) + 1
  if (n > MAX) throw new Error(`That is ${n.toLocaleString('en-US')} separate periods, which is too many to show. Choose a longer period, such as month.`)
  const points = Array.from({ length: n }, (_, i): TrendPoint => {
    const start = addPeriods(from, o.period, i)
    const a = acc.get(start)
    // Nothing sold is a total of zero, but an average of nothing is unknown.
    return { start, label: periodLabel(start, o.period), value: a ? (o.agg === 'avg' ? a.sum / a.n : a.sum) : o.agg === 'avg' ? null : 0, average: null }
  })
  const partial = n > 1 && o.period !== 'day' && last < addPeriods(from, o.period, n) - DAY
  if (o.smooth > 1)
    for (let i = o.smooth - 1; i < n - (partial ? 1 : 0); i++) {
      const w = points.slice(i - o.smooth + 1, i + 1).map((p) => p.value).filter((v) => v !== null)
      points[i].average = w.length ? w.reduce((a, b) => a + b, 0) / w.length : null
    }
  return { points, skipped, partial }
}

export const SEASON: Record<Period, number> = { day: 7, week: 52, month: 12, quarter: 4, year: 0 }

interface Fit {
  alpha: number
  beta: number
  gamma: number
  level: number
  slope: number
  season: number[]
  /** Average squared miss when guessing each point from the ones before it. */
  mse: number
}

/** Holt-Winters smoothing with additive seasons. m = 0 means no seasons. */
function fit(y: number[], m: number, alpha: number, beta: number, gamma: number, scoreFrom: number): Fit {
  const mean = (a: number[]) => a.reduce((x, v) => x + v, 0) / a.length
  let level = m ? mean(y.slice(0, m)) : y[0]
  let slope = m ? (mean(y.slice(m, 2 * m)) - level) / m : (y[Math.min(3, y.length - 1)] - y[0]) / Math.min(3, y.length - 1)
  const season = m ? y.slice(0, m).map((v, i) => v - (level + slope * (i - (m - 1) / 2))) : []
  if (m) level += slope * ((m - 1) / 2)
  let [sse, n] = [0, 0]
  for (let i = m || 1; i < y.length; i++) {
    const s = m ? season[i % m] : 0
    const miss = y[i] - (level + slope + s)
    if (i >= scoreFrom) {
      sse += miss * miss
      n++
    }
    const before = level
    level = alpha * (y[i] - s) + (1 - alpha) * (level + slope)
    slope = beta * (level - before) + (1 - beta) * slope
    if (m) season[i % m] = gamma * (y[i] - level) + (1 - gamma) * s
  }
  return { alpha, beta, gamma, level, slope, season, mse: n ? sse / n : Infinity }
}

export interface Forecast {
  points: { start: number; label: string; value: number; low: number; high: number }[]
  seasonal: boolean
}

/** Expected values with a range that should hold about 8 times in 10. Null when there is too little history. */
export function forecast(points: TrendPoint[], period: Period, ahead: number): Forecast | null {
  const known = points.filter((p) => p.value !== null).length
  if (known < 8 || ahead < 1) return null
  // Fill gaps in a series of averages with a straight line between neighbours.
  const y = points.map((p, i) => {
    if (p.value !== null) return p.value
    let [l, r] = [i, i]
    while (l >= 0 && points[l].value === null) l--
    while (r < points.length && points[r].value === null) r++
    const [a, b] = [points[l]?.value ?? null, points[r]?.value ?? null]
    return a === null ? b! : b === null ? a : a + ((b - a) * (i - l)) / (r - l)
  })
  const m = SEASON[period]
  const canSeason = m > 0 && y.length >= 2 * m + 2
  const from = canSeason ? m : 2
  const best = (season: number) => {
    let top: Fit | null = null
    for (const a of [0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9]) for (const b of [0, 0.05, 0.1, 0.3]) for (const g of season ? [0.05, 0.1, 0.3, 0.5] : [0]) {
      const f = fit(y, season, a, b, g, from)
      if (!top || f.mse < top.mse) top = f
    }
    return top!
  }
  const plain = best(0)
  const withSeason = canSeason ? best(m) : null
  // Seasons add many numbers to fit, so they must clearly earn their place.
  const seasonal = withSeason !== null && withSeason.mse < plain.mse * 0.8
  const f = seasonal ? withSeason : plain
  const never = y.every((v) => v >= 0)
  const start = points[points.length - 1].start
  let spread = 1
  const out = Array.from({ length: ahead }, (_, i) => {
    const h = i + 1
    if (h > 1) spread += (f.alpha * (1 + (h - 1) * f.beta) + (seasonal && (h - 1) % m === 0 ? f.gamma * (1 - f.alpha) : 0)) ** 2
    const value = f.level + f.slope * h + (seasonal ? f.season[(y.length + i) % m] : 0)
    const wide = 1.2816 * Math.sqrt(f.mse * spread)
    const at = addPeriods(start, period, h)
    const clip = (v: number) => (never ? Math.max(0, v) : v)
    return { start: at, label: periodLabel(at, period), value: clip(value), low: clip(value - wide), high: clip(value + wide) }
  })
  return { points: out, seasonal }
}

/** Growth from one value to another, or null when it can't be given as a percentage. */
export const growth = (now: number | null | undefined, then: number | null | undefined): number | null => (now === null || now === undefined || then === null || then === undefined || then <= 0 ? null : now / then - 1)
