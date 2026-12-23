/** Cryptographically secure, unbiased random helpers built on crypto.getRandomValues. */

const POOL_SIZE = 1024
let pool = new Uint32Array(0)
let poolIndex = 0

/** Next uniformly distributed 32-bit unsigned integer from the CSPRNG. */
export function randomUint32(): number {
  if (poolIndex >= pool.length) {
    pool = new Uint32Array(POOL_SIZE)
    crypto.getRandomValues(pool)
    poolIndex = 0
  }
  return pool[poolIndex++]
}

/**
 * Uniform integer in [0, n). Uses rejection sampling so every value is exactly
 * equally likely (a bare `% n` would favour small values when 2^32 is not a multiple of n).
 */
export function randomInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 32) throw new RangeError(`randomInt: n must be an integer in 1..2^32, got ${n}`)
  if (n === 1) return 0
  const limit = 2 ** 32 - (2 ** 32 % n)
  let x = randomUint32()
  while (x >= limit) x = randomUint32()
  return x % n
}

/** Fresh random bytes. */
export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length)
  // getRandomValues is limited to 65,536 bytes per call.
  for (let i = 0; i < length; i += 65_536) crypto.getRandomValues(out.subarray(i, Math.min(length, i + 65_536)))
  return out
}

/** Uniformly pick one element. */
export function pick<T>(items: readonly T[], rand: (n: number) => number = randomInt): T {
  return items[rand(items.length)]
}

/** In-place unbiased Fisher–Yates shuffle. */
export function shuffle<T>(items: T[], rand: (n: number) => number = randomInt): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}
