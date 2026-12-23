/** Password and passphrase generation with entropy estimates. Pure + unit tested. */
import { randomInt, shuffle } from './random'
import { WORDLIST } from './wordlist'

export const CHARSETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~',
} as const

export const AMBIGUOUS = 'Il1O0o|`\'"'

export interface PasswordOptions {
  length: number
  upper: boolean
  lower: boolean
  digits: boolean
  symbols: boolean
  /** Replaces the default symbol set when non-empty. */
  customSymbols: string
  excludeAmbiguous: boolean
  /** Ensure at least one character from each selected set. */
  guarantee: boolean
}

/** The distinct character groups that will be used, after exclusions. */
export function buildSets(o: PasswordOptions): string[] {
  const sets: string[] = []
  const clean = (s: string) => {
    let chars = [...new Set(s.replace(/\s/g, ''))]
    if (o.excludeAmbiguous) chars = chars.filter((c) => !AMBIGUOUS.includes(c))
    return chars.join('')
  }
  if (o.upper) sets.push(clean(CHARSETS.upper))
  if (o.lower) sets.push(clean(CHARSETS.lower))
  if (o.digits) sets.push(clean(CHARSETS.digits))
  if (o.symbols) sets.push(clean(o.customSymbols.trim() ? o.customSymbols : CHARSETS.symbols))
  // Drop characters already claimed by an earlier set so the pool has no duplicates.
  const seen = new Set<string>()
  return sets
    .map((s) => [...s].filter((c) => (seen.has(c) ? false : (seen.add(c), true))).join(''))
    .filter((s) => s.length > 0)
}

export function generatePassword(o: PasswordOptions, rand: (n: number) => number = randomInt): string {
  const sets = buildSets(o)
  if (!sets.length) throw new Error('Select at least one character set.')
  const pool = sets.join('')
  const length = Math.max(1, Math.floor(o.length))
  const chars: string[] = []
  if (o.guarantee && length >= sets.length) for (const s of sets) chars.push(s[rand(s.length)])
  while (chars.length < length) chars.push(pool[rand(pool.length)])
  return shuffle(chars, rand).join('')
}

/**
 * Entropy in bits of a uniformly generated password. With the "at least one of each set"
 * guarantee the space is smaller than poolᴸ; we count it exactly via inclusion–exclusion.
 */
export function passwordEntropy(o: PasswordOptions): number {
  const sets = buildSets(o)
  const pool = sets.reduce((n, s) => n + s.length, 0)
  const length = Math.max(0, Math.floor(o.length))
  if (!pool || !length) return 0
  if (!o.guarantee || sets.length === 1 || length < sets.length) return length * Math.log2(pool)
  // Count strings using every set: Σ over subsets S excluded of (-1)^|S| (pool - |S|)^L, in log space.
  const sizes = sets.map((s) => s.length)
  let total = 0
  for (let mask = 0; mask < 1 << sizes.length; mask++) {
    let excluded = 0
    let bits = 0
    for (let i = 0; i < sizes.length; i++)
      if (mask & (1 << i)) {
        excluded += sizes[i]
        bits++
      }
    const remaining = pool - excluded
    if (remaining <= 0) continue
    total += (bits % 2 ? -1 : 1) * Math.pow(remaining / pool, length)
  }
  return length * Math.log2(pool) + Math.log2(Math.max(total, Number.MIN_VALUE))
}

export interface PassphraseOptions {
  words: number
  separator: string
  capitalize: boolean
  addNumber: boolean
}

export function generatePassphrase(o: PassphraseOptions, rand: (n: number) => number = randomInt, list: readonly string[] = WORDLIST): string {
  const count = Math.max(1, Math.floor(o.words))
  const words = Array.from({ length: count }, () => {
    const w = list[rand(list.length)]
    return o.capitalize ? w[0].toUpperCase() + w.slice(1) : w
  })
  if (o.addNumber) {
    const i = rand(count)
    words[i] += String(rand(100))
  }
  return words.join(o.separator)
}

export function passphraseEntropy(o: PassphraseOptions, listSize = WORDLIST.length): number {
  const count = Math.max(0, Math.floor(o.words))
  if (!count) return 0
  return count * Math.log2(listSize) + (o.addNumber ? Math.log2(100 * count) : 0)
}

export type StrengthLevel = 0 | 1 | 2 | 3 | 4

export interface Strength {
  level: StrengthLevel
  label: string
}

export function strengthOf(bits: number): Strength {
  if (bits < 28) return { level: 0, label: 'Very weak' }
  if (bits < 36) return { level: 1, label: 'Weak' }
  if (bits < 60) return { level: 2, label: 'Fair' }
  if (bits < 100) return { level: 3, label: 'Strong' }
  return { level: 4, label: 'Very strong' }
}

export const GUESSES_PER_SECOND = 1e10

/** Average seconds to crack (half the keyspace) at the given guess rate. */
export function crackSeconds(bits: number, rate = GUESSES_PER_SECOND): number {
  return Math.pow(2, bits - 1) / rate
}

const UNITS: [number, string][] = [
  [60, 'second'],
  [60, 'minute'],
  [24, 'hour'],
  [365.25, 'day'],
  [100, 'year'],
  [10, 'century'],
]

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds > 1e3 * 3.156e7 * 1e12) return 'longer than the universe has existed many times over'
  if (seconds < 1) return 'less than a second'
  let v = seconds
  let i = 0
  while (i < UNITS.length - 1 && v >= UNITS[i][0]) {
    v /= UNITS[i][0]
    i++
  }
  // Past centuries, report millennia with big-number words.
  if (i === UNITS.length - 1 && v >= 10) {
    const millennia = v / 10
    return `${bigNumber(millennia)} millennia`
  }
  const n = Math.floor(v)
  const unit = UNITS[i][1]
  const plural = unit === 'century' ? 'centuries' : `${unit}s`
  return `${n} ${n === 1 ? unit : plural}`
}

function bigNumber(n: number): string {
  const names: [number, string][] = [
    [1e18, 'quintillion'],
    [1e15, 'quadrillion'],
    [1e12, 'trillion'],
    [1e9, 'billion'],
    [1e6, 'million'],
    [1e3, 'thousand'],
  ]
  for (const [v, name] of names) if (n >= v) return `${Math.floor(n / v).toLocaleString('en-US')} ${name}`
  return Math.floor(n).toLocaleString('en-US')
}
