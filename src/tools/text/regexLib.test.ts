import { describe, expect, it } from 'vitest'
import { captureGroupNames, collectMatches, compile, COMMON_PATTERNS, expandReplacement, normalizeFlags, parseJsLiteral, runRegexJob, toJsLiteral, type MatchInfo } from './regexLib'

const first = (pattern: string, flags: string, text: string): MatchInfo => {
  const c = compile(pattern, flags)
  if (!c.ok) throw new Error(c.error)
  return collectMatches(c.re, text).matches[0]
}

describe('compile', () => {
  it('reports invalid patterns without the prefix', () => {
    const r = compile('(abc', 'g')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).not.toMatch(/^Invalid regular expression: \//)
  })
  it('normalises flags', () => {
    expect(normalizeFlags('yigg')).toBe('giy')
    expect(normalizeFlags('uv')).toBe('v')
  })
})

describe('collectMatches', () => {
  it('finds all matches with groups', () => {
    const c = compile('(?<k>\\w+)=(\\d+)', 'g')
    if (!c.ok) throw new Error()
    const r = collectMatches(c.re, 'a=1, b=22')
    expect(r.total).toBe(2)
    expect(r.matches[1]).toEqual({ index: 5, end: 9, text: 'b=22', groups: ['b', '22'], named: { k: 'b' } })
  })
  it('returns one match without g', () => {
    const c = compile('\\d', '')
    if (!c.ok) throw new Error()
    expect(collectMatches(c.re, '1 2 3').total).toBe(1)
  })
  it('terminates on zero-length matches', () => {
    const c = compile('x*', 'g')
    if (!c.ok) throw new Error()
    expect(collectMatches(c.re, 'abc').total).toBe(4)
    const u = compile('', 'gu')
    if (!u.ok) throw new Error()
    expect(collectMatches(u.re, '😀😀').total).toBe(3)
  })
  it('caps details but keeps counting', () => {
    const c = compile('a', 'g')
    if (!c.ok) throw new Error()
    const r = collectMatches(c.re, 'a'.repeat(50), 10)
    expect(r.matches).toHaveLength(10)
    expect(r.total).toBe(50)
  })
  it('marks unmatched optional groups as undefined', () => {
    expect(first('(a)|(b)', 'g', 'b').groups).toEqual([undefined, 'b'])
  })
})

describe('expandReplacement', () => {
  const input = 'John Smith'
  const m = first('(?<first>\\w+) (?<last>\\w+)', '', input)
  it('handles numbered, named and whole-match tokens', () => {
    expect(expandReplacement('$2, $1', m, input)).toBe('Smith, John')
    expect(expandReplacement('$<last> $<first>', m, input)).toBe('Smith John')
    expect(expandReplacement('[$&]', m, input)).toBe('[John Smith]')
    expect(expandReplacement('$$1', m, input)).toBe('$1')
  })
  it('matches String#replace for edge cases', () => {
    const cases = ['$3', '$10', '$01', '$<nope>', '$`|$\'', '$', '$$$&']
    for (const t of cases) expect(expandReplacement(t, m, input)).toBe(input.replace(/(?<first>\w+) (?<last>\w+)/, t))
  })
  it('leaves $<name> literal without named groups', () => {
    const plain = first('(\\w+)', '', 'hi')
    expect(expandReplacement('$<x>', plain, 'hi')).toBe('$<x>')
  })
})

describe('literals', () => {
  it('formats as a JavaScript literal', () => {
    expect(toJsLiteral('a/b', 'gi')).toBe('/a\\/b/gi')
    expect(toJsLiteral('a\\/b', 'g')).toBe('/a\\/b/g')
    expect(toJsLiteral('[/]', '')).toBe('/[/]/')
    expect(toJsLiteral('', '')).toBe('/(?:)/')
  })
  it('parses a pasted literal', () => {
    expect(parseJsLiteral('/ab\\/c+/gi')).toEqual({ pattern: 'ab/c+', flags: 'gi' })
    expect(parseJsLiteral('abc')).toBeNull()
  })
})

describe('runRegexJob', () => {
  it('matches and replaces', () => {
    const r = runRegexJob({ id: 1, pattern: '(\\d+)', flags: 'g', text: 'a1 b22', replacement: '<$1>', detailCap: 100 })
    expect(r.ok && r.replaced).toBe('a<1> b<22>')
    expect(r.ok && r.result.total).toBe(2)
  })
  it('returns errors', () => {
    expect(runRegexJob({ id: 2, pattern: '[', flags: '', text: '', replacement: null, detailCap: 1 }).ok).toBe(false)
  })
  it('common patterns compile and match examples', () => {
    const samples: Record<string, string> = {
      Email: 'ada@example.com',
      URL: 'https://example.com/a?b=1',
      IPv4: '192.168.0.1',
      'ISO date': '2026-03-14',
      UUID: '550e8400-e29b-41d4-a716-446655440000',
      'Hex colour': '#ff8800',
    }
    for (const p of COMMON_PATTERNS) {
      const c = compile(p.pattern, p.flags)
      expect(c.ok, p.name).toBe(true)
      if (c.ok) expect(collectMatches(c.re, samples[p.name]).matches[0]?.text, p.name).toBe(samples[p.name])
    }
  })
})

describe('captureGroupNames', () => {
  it('numbers named and unnamed groups, skipping non-capturing and lookarounds', () => {
    expect(captureGroupNames('(a)(?:b)(?<x>c)(?=d)(?<!e)(?<y>f)')).toEqual([undefined, 'x', 'y'])
  })
  it('ignores parentheses in classes and escapes', () => {
    expect(captureGroupNames('[(]\\((a)')).toEqual([undefined])
  })
})
