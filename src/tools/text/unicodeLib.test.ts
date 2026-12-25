import { describe, expect, it } from 'vitest'
import { cleanText, inspectText } from './unicodeLib'

describe('hidden characters', () => {
  it('finds and places them', () => {
    const f = inspectText('ab\u200b\n p\u0430ypal \u202e')
    expect(f.map((x) => [x.code, x.kind, x.line, x.column])).toEqual([['U+200B', 'hidden', 1, 3], ['U+0430', 'lookalike', 2, 3], ['U+202E', 'direction', 2, 9]])
  })
  it('leaves real words and emoji alone', () => expect(inspectText('Привет мир 👩‍💻 नमस्ते café क्‍ष')).toEqual([]))
  it('cleans only the chosen kinds', () => {
    expect(cleanText('a\u00a0“b”\u200b', ['hidden', 'space'])).toBe('a “b”')
    expect(cleanText('“b”—…', ['typographic'])).toBe('"b"-...')
    expect(cleanText('p\u0430y', ['lookalike'])).toBe('pay')
  })
})
