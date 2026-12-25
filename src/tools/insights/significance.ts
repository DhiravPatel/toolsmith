/** Is a difference real or chance? Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { toNumber } from '../analysis/stats'

function lnGamma(x: number): number {
  const c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x)
  const z = x - 1
  let a = 0.99999999999980993
  c.forEach((v, i) => (a += v / (z + i + 1)))
  const t = z + 7.5
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a)
}

/** Regularised incomplete beta function, by continued fraction. */
function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(1 - x, b, a)
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) / a
  const tiny = 1e-300
  let [c, d, f] = [1, 1 - ((a + b) * x) / (a + 1), 0]
  d = 1 / (Math.abs(d) < tiny ? tiny : d)
  f = d
  for (let m = 1; m <= 1000; m++) {
    let k = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m))
    d = 1 + k * d
    d = 1 / (Math.abs(d) < tiny ? tiny : d)
    c = 1 + k / c
    f *= d * c
    k = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))
    d = 1 + k * d
    d = 1 / (Math.abs(d) < tiny ? tiny : d)
    c = 1 + k / c
    f *= d * c
    if (Math.abs(d * c - 1) < 1e-14) break
  }
  return front * f
}

/** Chance of a t value at least this far from zero. df = Infinity gives the normal distribution. */
export function twoSided(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0
  // Above a million degrees of freedom the two distributions are the same to 6 digits.
  const v = Math.min(df, 1e6)
  return betaInc(v / (v + t * t), v / 2, 0.5)
}
/** The t value that leaves `p` in both tails together. */
export function critical(p: number, df: number): number {
  let [lo, hi] = [0, 1000]
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (twoSided(mid, df) > p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export interface Difference {
  /** b − a. */
  diff: number
  low: number
  high: number
  p: number
}

/** Two rates, such as conversion. Pooled z test, with Newcombe's interval, which also behaves for small rates. */
export function compareRates(x1: number, n1: number, x2: number, n2: number): Difference {
  const [p1, p2, pool] = [x1 / n1, x2 / n2, (x1 + x2) / (n1 + n2)]
  const diff = p2 - p1
  const se = Math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2))
  const z = critical(0.05, Infinity)
  const wilson = (p: number, n: number) => {
    const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n)
    const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n)
    return [mid - half, mid + half]
  }
  const [l1, u1] = wilson(p1, n1)
  const [l2, u2] = wilson(p2, n2)
  return { diff, low: diff - Math.hypot(p2 - l2, u1 - p1), high: diff + Math.hypot(u2 - p2, p1 - l1), p: se ? twoSided(diff / se, Infinity) : 1 }
}

export interface Summary {
  n: number
  mean: number
  std: number
}
/** Two averages, without assuming the same spread (Welch's t test). */
export function compareMeans(a: Summary, b: Summary): Difference {
  const [va, vb] = [a.std ** 2 / a.n, b.std ** 2 / b.n]
  const se = Math.sqrt(va + vb)
  const diff = b.mean - a.mean
  if (!se) return { diff, low: diff, high: diff, p: diff ? 0 : 1 }
  const df = (va + vb) ** 2 / (va ** 2 / (a.n - 1) + vb ** 2 / (b.n - 1))
  const half = critical(0.05, df) * se
  return { diff, low: diff - half, high: diff + half, p: twoSided(diff / se, df) }
}

/** People needed in each group to spot a change from `base` to `base * (1 + lift)`, 8 times in 10. */
export function sampleSize(base: number, lift: number): number | null {
  const p2 = base * (1 + lift)
  if (!(base > 0 && base < 1 && p2 > 0 && p2 < 1) || !lift) return null
  const avg = (base + p2) / 2
  const [za, zb] = [critical(0.05, Infinity), critical(0.4, Infinity)]
  return Math.ceil((za * Math.sqrt(2 * avg * (1 - avg)) + zb * Math.sqrt(base * (1 - base) + p2 * (1 - p2))) ** 2 / (p2 - base) ** 2)
}

/** Holm's correction: testing several groups at once makes a lucky result more likely. */
export function holm(ps: number[]): number[] {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b])
  const out = Array<number>(ps.length)
  let top = 0
  order.forEach((i, k) => (out[i] = top = Math.min(1, Math.max(top, ps[i] * (ps.length - k)))))
  return out
}

export interface GroupResult extends Summary {
  name: string
  /** For yes/no outcomes. */
  hits: number
  versus: Difference | null
}
export interface GroupComparison {
  groups: GroupResult[]
  skipped: number
}
export const MAX_GROUPS = 12

/** `success` set: compare how often the outcome equals it. Otherwise compare averages. */
export function compareGroups(t: Table, o: { group: number; outcome: number; success: string | null; baseline: string | null }): GroupComparison {
  const acc = new Map<string, { n: number; mean: number; m2: number; hits: number }>()
  let skipped = 0
  for (const r of t.rows) {
    const [g, v] = [r[o.group] ?? null, r[o.outcome] ?? null]
    const x = o.success === null ? toNumber(v) : isEmpty(v) ? null : cellText(v) === o.success ? 1 : 0
    if (isEmpty(g) || x === null) {
      skipped++
      continue
    }
    const key = cellText(g)
    let a = acc.get(key)
    if (!a) {
      if (acc.size >= 1000) throw new Error('That column has too many different values to compare. Choose one with a few groups, such as variant or country.')
      acc.set(key, (a = { n: 0, mean: 0, m2: 0, hits: 0 }))
    }
    a.n++
    const d = x - a.mean
    a.mean += d / a.n
    a.m2 += d * (x - a.mean)
    if (x === 1) a.hits++
  }
  if (acc.size > MAX_GROUPS) throw new Error(`That column has ${acc.size} groups. Choose one with ${MAX_GROUPS} or fewer.`)
  const names = [...acc.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const base = o.baseline !== null && acc.has(o.baseline) ? o.baseline : names[0]
  const groups = names.map((name): GroupResult => {
    const a = acc.get(name)!
    return { name, n: a.n, mean: a.mean, std: a.n > 1 ? Math.sqrt(a.m2 / (a.n - 1)) : 0, hits: a.hits, versus: null }
  })
  groups.sort((a, b) => Number(b.name === base) - Number(a.name === base))
  const others = groups.slice(1).filter((g) => (o.success === null ? g.n > 1 && groups[0].n > 1 : true))
  for (const g of others) g.versus = o.success === null ? compareMeans(groups[0], g) : compareRates(groups[0].hits, groups[0].n, g.hits, g.n)
  const fixed = holm(others.map((g) => g.versus!.p))
  others.forEach((g, i) => (g.versus!.p = fixed[i]))
  return { groups, skipped }
}
