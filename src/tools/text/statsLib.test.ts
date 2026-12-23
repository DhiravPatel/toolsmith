import { describe, expect, it } from 'vitest'
import { computeStats, formatDuration, topWords, utf8Length } from './statsLib'

describe('computeStats', () => {
  it('handles empty text', () => {
    const s = computeStats('')
    expect(s).toMatchObject({ characters: 0, words: 0, sentences: 0, paragraphs: 0, lines: 0, bytesUtf8: 0, avgWordLength: 0 })
  })
  it('counts the basics', () => {
    const s = computeStats('Hello world. How are you?\n\nFine, thanks!')
    expect(s.words).toBe(7)
    expect(s.sentences).toBe(3)
    expect(s.paragraphs).toBe(2)
    expect(s.lines).toBe(3)
    expect(s.characters).toBe(40)
    expect(s.charactersNoSpaces).toBe(33)
  })
  it('distinguishes code points, graphemes, UTF-16 units and bytes', () => {
    const s = computeStats('👍🏽é')
    expect(s.utf16Units).toBe(5)
    expect(s.characters).toBe(3)
    expect(s.graphemes).toBe(2)
    expect(s.bytesUtf8).toBe(new TextEncoder().encode('👍🏽é').length)
  })
  it('computes reading time and average word length', () => {
    const s = computeStats(Array(238).fill('word').join(' '))
    expect(Math.round(s.readingSeconds)).toBe(60)
    expect(s.avgWordLength).toBe(4)
  })
})

describe('utf8Length', () => {
  it('matches TextEncoder, including lone surrogates', () => {
    for (const t of ['abc', 'ñ', '€', '𝄞', 'a\uD800b']) expect(utf8Length(t)).toBe(new TextEncoder().encode(t).length)
  })
})

describe('topWords', () => {
  it('excludes stop words by default', () => {
    const t = 'The cat and the dog. The cat sat. A cat!'
    expect(topWords(t)[0]).toEqual({ word: 'cat', count: 3 })
    expect(topWords(t).some((w) => w.word === 'the')).toBe(false)
    expect(topWords(t, 10, false)[0]).toEqual({ word: 'cat', count: 3 })
    expect(topWords(t, 10, false).find((w) => w.word === 'the')?.count).toBe(3)
  })
  it('respects the limit', () => {
    expect(topWords('alpha beta gamma delta', 2)).toHaveLength(2)
  })
})

describe('formatDuration', () => {
  it('formats', () => {
    expect(formatDuration(0)).toBe('0 sec')
    expect(formatDuration(42)).toBe('42 sec')
    expect(formatDuration(180)).toBe('3 min')
    expect(formatDuration(3900)).toBe('1 h 5 min')
  })
})
