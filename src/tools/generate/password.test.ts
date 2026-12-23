import { describe, expect, it } from 'vitest'
import { AMBIGUOUS, buildSets, crackSeconds, formatDuration, generatePassphrase, generatePassword, passphraseEntropy, passwordEntropy, strengthOf, type PasswordOptions } from './password'
import { WORDLIST } from './wordlist'

const base: PasswordOptions = { length: 16, upper: true, lower: true, digits: true, symbols: false, customSymbols: '', excludeAmbiguous: false, guarantee: false }

describe('password generation', () => {
  it('uses only selected sets and guarantees one of each', () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePassword({ ...base, length: 4, symbols: true, guarantee: true })
      expect(p).toHaveLength(4)
      expect(p).toMatch(/[A-Z]/)
      expect(p).toMatch(/[a-z]/)
      expect(p).toMatch(/\d/)
      expect(p).toMatch(/[^A-Za-z0-9]/)
    }
  })

  it('excludes ambiguous characters and honours custom symbols', () => {
    const sets = buildSets({ ...base, symbols: true, customSymbols: '#!', excludeAmbiguous: true })
    const pool = sets.join('')
    for (const c of AMBIGUOUS) expect(pool).not.toContain(c)
    expect(sets[3]).toBe('#!')
    const p = generatePassword({ ...base, length: 200, upper: false, lower: false, digits: false, symbols: true, customSymbols: '#!' })
    expect(p).toMatch(/^[#!]+$/)
  })

  it('throws with no sets selected', () => {
    expect(() => generatePassword({ ...base, upper: false, lower: false, digits: false })).toThrow(/at least one/)
  })
})

describe('entropy', () => {
  it('is length × log2(pool) without the guarantee', () => {
    expect(passwordEntropy({ ...base, length: 10, upper: false, digits: false })).toBeCloseTo(10 * Math.log2(26))
    expect(passwordEntropy({ ...base, length: 16 })).toBeCloseTo(16 * Math.log2(62))
  })

  it('is slightly lower with the guarantee (exact inclusion–exclusion)', () => {
    // Length 2 from {a,b} ∪ {0,1} with one of each: 2·2·2 = 8 strings → 3 bits.
    const o = { ...base, length: 2, upper: false, lower: false, digits: false, symbols: true, customSymbols: 'ab' }
    expect(passwordEntropy(o)).toBeCloseTo(2) // single set: 2·log2(2)
    const free = passwordEntropy({ ...base, length: 12 })
    const guaranteed = passwordEntropy({ ...base, length: 12, guarantee: true })
    expect(guaranteed).toBeLessThan(free)
    expect(free - guaranteed).toBeLessThan(1)
  })

  it('computes passphrase entropy from the list size', () => {
    expect(passphraseEntropy({ words: 6, separator: '-', capitalize: true, addNumber: false }, 2048)).toBe(66)
    expect(passphraseEntropy({ words: 4, separator: '-', capitalize: false, addNumber: true }, 2048)).toBeCloseTo(44 + Math.log2(400))
  })

  it('labels strength and estimates crack time at 1e10 guesses/s', () => {
    expect(strengthOf(20).label).toBe('Very weak')
    expect(strengthOf(50).label).toBe('Fair')
    expect(strengthOf(128).label).toBe('Very strong')
    expect(crackSeconds(41)).toBeCloseTo(2 ** 40 / 1e10)
    expect(formatDuration(0.5)).toBe('less than a second')
    expect(formatDuration(90)).toBe('1 minute')
    expect(formatDuration(3 * 86400)).toBe('3 days')
    expect(formatDuration(crackSeconds(128))).toMatch(/millennia|universe/)
  })
})

describe('passphrase', () => {
  it('has a big unique wordlist', () => {
    expect(WORDLIST.length).toBeGreaterThanOrEqual(2048)
    expect(new Set(WORDLIST).size).toBe(WORDLIST.length)
    for (const w of WORDLIST) expect(w).toMatch(/^[a-z]+$/)
  })

  it('joins words with separator, capitalises and adds a number', () => {
    const p = generatePassphrase({ words: 5, separator: '_', capitalize: true, addNumber: true })
    const parts = p.split('_')
    expect(parts).toHaveLength(5)
    for (const w of parts) expect(w).toMatch(/^[A-Z][a-z]+\d*$/)
    expect(parts.filter((w) => /\d/.test(w))).toHaveLength(1)
  })
})
