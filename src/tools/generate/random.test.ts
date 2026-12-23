import { describe, expect, it } from 'vitest'
import { randomBytes, randomInt, shuffle } from './random'

describe('randomInt', () => {
  it('stays in range and covers every value', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 5000; i++) {
      const x = randomInt(7)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(7)
      seen.add(x)
    }
    expect(seen.size).toBe(7)
  })

  it('is roughly uniform for a range that does not divide 2^32 (chi-square)', () => {
    const n = 10
    const draws = 100_000
    const counts = new Array(n).fill(0)
    for (let i = 0; i < draws; i++) counts[randomInt(n)]++
    const expected = draws / n
    const chi = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0)
    // 9 degrees of freedom: p=0.001 critical value is 27.88.
    expect(chi).toBeLessThan(27.88)
  })

  it('is unbiased for a range just over 2^31, where % n would favour the low half', () => {
    const n = 2 ** 31 + 2 ** 30 // 3·2^30: modulo bias would make the low third twice as likely
    let low = 0
    const draws = 30_000
    for (let i = 0; i < draws; i++) if (randomInt(n) < 2 ** 30) low++
    // Unbiased: P(low) = 1/3. Biased % n would give 1/2.
    expect(low / draws).toBeGreaterThan(0.31)
    expect(low / draws).toBeLessThan(0.36)
  })

  it('handles n = 1 and rejects bad input', () => {
    expect(randomInt(1)).toBe(0)
    expect(() => randomInt(0)).toThrow()
    expect(() => randomInt(2.5)).toThrow()
  })
})

describe('helpers', () => {
  it('randomBytes supports lengths over the 65,536 getRandomValues limit', () => {
    const b = randomBytes(100_000)
    expect(b).toHaveLength(100_000)
    expect(b.subarray(90_000).some((x) => x !== 0)).toBe(true)
  })

  it('shuffle keeps the same elements', () => {
    const a = Array.from({ length: 50 }, (_, i) => i)
    expect([...shuffle([...a])].sort((x, y) => x - y)).toEqual(a)
  })
})
