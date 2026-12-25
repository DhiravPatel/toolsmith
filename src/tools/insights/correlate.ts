/** How strongly number columns move together. Pure. */
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'
import { twoSided } from './significance'

export interface Link {
  a: number
  b: number
  /** −1 to 1. Null when a column never changes. */
  r: number | null
  n: number
  p: number
}

/** Pearson's r over rows where both have a value. */
export function pearson(x: ArrayLike<number>, y: ArrayLike<number>): number | null {
  const n = x.length
  let [mx, my, sxx, syy, sxy] = [0, 0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx
    const dy = y[i] - my
    mx += dx / (i + 1)
    my += dy / (i + 1)
    sxx += dx * (x[i] - mx)
    syy += dy * (y[i] - my)
    sxy += dx * (y[i] - my)
  }
  return n > 1 && sxx > 0 && syy > 0 ? Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))) : null
}

/** Ranks from 1, where equal values share their average rank. */
export function ranks(x: number[]): number[] {
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b])
  const out = Array<number>(x.length)
  for (let i = 0; i < order.length; ) {
    let j = i
    while (j + 1 < order.length && x[order[j + 1]] === x[order[i]]) j++
    for (let k = i; k <= j; k++) out[order[k]] = (i + j) / 2 + 1
    i = j + 1
  }
  return out
}

export const SAMPLE_ROWS = 50_000
/** Evenly spaced rows, so a big file is still covered from start to end. */
export function spread<T>(rows: T[], max: number): T[] {
  if (rows.length <= max) return rows
  return Array.from({ length: max }, (_, i) => rows[Math.floor((i * rows.length) / max)])
}

export function correlate(t: Table, cols: number[], byRank: boolean): Link[] {
  const rows = spread(t.rows, SAMPLE_ROWS)
  const data = cols.map((c) => rows.map((r) => toNumber(r[c] ?? null)))
  const out: Link[] = []
  for (let i = 0; i < cols.length; i++)
    for (let j = i + 1; j < cols.length; j++) {
      const [x, y]: [number[], number[]] = [[], []]
      for (let k = 0; k < rows.length; k++) {
        const [a, b] = [data[i][k], data[j][k]]
        if (a === null || b === null) continue
        x.push(a)
        y.push(b)
      }
      const r = byRank ? pearson(ranks(x), ranks(y)) : pearson(x, y)
      const n = x.length
      const p = r === null || n < 3 ? 1 : Math.abs(r) === 1 ? 0 : twoSided(r * Math.sqrt((n - 2) / (1 - r * r)), n - 2)
      out.push({ a: cols[i], b: cols[j], r, n, p })
    }
  return out.sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0))
}

/** Straight line of best fit. */
export function bestLine(points: [number, number][]): { slope: number; at0: number } | null {
  const n = points.length
  const mx = points.reduce((s, p) => s + p[0], 0) / n
  const my = points.reduce((s, p) => s + p[1], 0) / n
  const sxx = points.reduce((s, p) => s + (p[0] - mx) ** 2, 0)
  if (!sxx) return null
  const slope = points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx
  return { slope, at0: my - slope * mx }
}

export function strength(l: Link): string {
  if (l.r === null) return 'can’t be measured, because one of them never changes'
  if (l.n < 10) return 'too few rows to tell'
  const a = Math.abs(l.r)
  if (l.p > 0.05 || a < 0.1) return 'no clear link'
  const how = a >= 0.7 ? 'strong' : a >= 0.4 ? 'moderate' : 'weak'
  return `${how} link: when one goes up, the other tends to go ${l.r > 0 ? 'up' : 'down'}`
}
