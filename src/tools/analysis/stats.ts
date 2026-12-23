import type { Cell } from '@/lib/data/types'

const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/

/** Numeric value of a cell (numbers and numeric text), else null. */
export function toNumber(v: Cell): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const s = v.trim()
    if (!s || !NUM.test(s)) return null
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Quantile of an ascending-sorted array, linear interpolation between closest ranks (like numpy's default). */
export function quantile(sorted: ArrayLike<number>, p: number): number | null {
  const n = sorted.length
  if (!n) return null
  if (n === 1) return sorted[0]
  const pos = Math.min(1, Math.max(0, p)) * (n - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export const median = (sorted: ArrayLike<number>) => quantile(sorted, 0.5)

/** Mean and sample standard deviation (n − 1), numerically stable (Welford). */
export function meanStd(values: ArrayLike<number>): { mean: number | null; std: number | null } {
  let n = 0
  let mean = 0
  let m2 = 0
  for (let i = 0; i < values.length; i++) {
    const x = values[i]
    n++
    const d = x - mean
    mean += d / n
    m2 += d * (x - mean)
  }
  if (!n) return { mean: null, std: null }
  return { mean, std: n > 1 ? Math.sqrt(m2 / (n - 1)) : 0 }
}

export interface Histogram {
  min: number
  max: number
  width: number
  bins: number[]
}

/** Equal-width histogram. The last bin includes the maximum. */
export function histogram(values: ArrayLike<number>, bins = 20, min?: number, max?: number): Histogram {
  let lo = min ?? Infinity
  let hi = max ?? -Infinity
  if (min === undefined || max === undefined)
    for (let i = 0; i < values.length; i++) {
      if (min === undefined && values[i] < lo) lo = values[i]
      if (max === undefined && values[i] > hi) hi = values[i]
    }
  const counts = new Array<number>(bins).fill(0)
  if (!values.length) return { min: 0, max: 0, width: 0, bins: counts }
  if (hi === lo) {
    counts[0] = values.length
    return { min: lo, max: hi, width: 0, bins: counts }
  }
  const width = (hi - lo) / bins
  for (let i = 0; i < values.length; i++) {
    const x = values[i]
    if (x < lo || x > hi) continue
    counts[Math.min(bins - 1, Math.floor((x - lo) / width))]++
  }
  return { min: lo, max: hi, width, bins: counts }
}

/** 32-bit FNV-1a hash of a string. */
export function fnv1a(s: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  // Final avalanche (murmur3 fmix) so low bits are well distributed.
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** HyperLogLog distinct-count estimator (2^12 registers, ~1.6% standard error). */
export class HyperLogLog {
  private readonly p = 12
  private readonly m = 1 << 12
  private readonly reg = new Uint8Array(1 << 12)

  add(s: string) {
    const h = fnv1a(s)
    const idx = h >>> (32 - this.p)
    const w = (h << this.p) >>> 0
    const rank = w === 0 ? 32 - this.p + 1 : Math.clz32(w) + 1
    if (rank > this.reg[idx]) this.reg[idx] = rank
  }

  estimate(): number {
    const m = this.m
    let sum = 0
    let zeros = 0
    for (let i = 0; i < m; i++) {
      sum += 2 ** -this.reg[i]
      if (!this.reg[i]) zeros++
    }
    const alpha = 0.7213 / (1 + 1.079 / m)
    const raw = (alpha * m * m) / sum
    if (raw <= 2.5 * m && zeros) return Math.round(m * Math.log(m / zeros))
    return Math.round(raw)
  }
}
