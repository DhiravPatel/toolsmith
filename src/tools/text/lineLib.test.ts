import { describe, expect, it } from 'vitest'
import { applyStep, defaultStep, numberLines, runPipeline, shuffle, sortLines, splitLines, unique, wrapLine, type Step } from './lineLib'

describe('sortLines', () => {
  it('sorts alphabetically and descending', () => {
    expect(sortLines(['b', 'a', 'c'], 'alpha', false, false)).toEqual(['a', 'b', 'c'])
    expect(sortLines(['b', 'a', 'c'], 'alpha', true, false)).toEqual(['c', 'b', 'a'])
  })
  it('natural sort orders embedded numbers', () => {
    expect(sortLines(['file10', 'file2', 'file1'], 'natural', false, false)).toEqual(['file1', 'file2', 'file10'])
  })
  it('numeric sort puts non-numbers last', () => {
    expect(sortLines(['10', 'x', '-2', '3.5', '1,000'], 'numeric', false, false)).toEqual(['-2', '3.5', '10', '1,000', 'x'])
  })
  it('sorts by length', () => {
    expect(sortLines(['ccc', 'a', 'bb'], 'length', false, false)).toEqual(['a', 'bb', 'ccc'])
  })
})

describe('unique', () => {
  it('keeps first or last occurrence', () => {
    expect(unique(['a', 'b', 'A', 'a'], false, 'first')).toEqual(['a', 'b', 'A'])
    expect(unique(['a', 'b', 'A', 'a'], true, 'first')).toEqual(['a', 'b'])
    expect(unique(['a', 'b', 'A', 'c'], true, 'last')).toEqual(['b', 'A', 'c'])
  })
})

describe('applyStep', () => {
  it('removes adjacent duplicates only', () => {
    expect(applyStep(['a', 'a', 'b', 'a'], { op: 'dedupeAdjacent', caseInsensitive: false })).toEqual(['a', 'b', 'a'])
  })
  it('removes empty lines', () => {
    expect(applyStep(['a', '', '  ', 'b'], { op: 'removeEmpty', whitespaceOnly: true })).toEqual(['a', 'b'])
    expect(applyStep(['a', '', '  ', 'b'], { op: 'removeEmpty', whitespaceOnly: false })).toEqual(['a', '  ', 'b'])
  })
  it('trims', () => {
    expect(applyStep(['  a  '], { op: 'trim', side: 'start' })).toEqual(['a  '])
  })
  it('filters', () => {
    const lines = ['apple', 'Banana', 'cherry']
    expect(applyStep(lines, { op: 'filter', mode: 'contains', query: 'an', caseSensitive: false })).toEqual(['Banana'])
    expect(applyStep(lines, { op: 'filter', mode: 'notContains', query: 'a', caseSensitive: true })).toEqual(['cherry'])
    expect(applyStep(lines, { op: 'filter', mode: 'regex', query: '^[ab]', caseSensitive: false })).toEqual(['apple', 'Banana'])
    expect(() => applyStep(lines, { op: 'filter', mode: 'regex', query: '(', caseSensitive: false })).toThrow()
  })
  it('replaces literally or with regex', () => {
    expect(applyStep(['a.b.c'], { op: 'replace', find: '.', replace: '$&', regex: false, caseSensitive: true })).toEqual(['a$&b$&c'])
    expect(applyStep(['john smith'], { op: 'replace', find: '(\\w+) (\\w+)', replace: '$2 $1', regex: true, caseSensitive: true })).toEqual(['smith john'])
  })
  it('joins with quotes and escaped separators', () => {
    expect(applyStep(['a', 'b'], { op: 'join', separator: ', ', quote: "'" })).toEqual(["'a', 'b'"])
    expect(applyStep(['a', 'b'], { op: 'join', separator: '\\t', quote: '' })).toEqual(['a\tb'])
  })
  it('splits by delimiter', () => {
    expect(applyStep(['a, b,c'], { op: 'split', delimiter: ',', regex: false, trim: true })).toEqual(['a', 'b', 'c'])
    expect(applyStep(['a1b22c'], { op: 'split', delimiter: '\\d+', regex: true, trim: false })).toEqual(['a', 'b', 'c'])
  })
  it('keeps first / last N', () => {
    expect(applyStep(['1', '2', '3'], { op: 'take', from: 'first', count: 2 })).toEqual(['1', '2'])
    expect(applyStep(['1', '2', '3'], { op: 'take', from: 'last', count: 2 })).toEqual(['2', '3'])
    expect(applyStep(['1', '2', '3'], { op: 'take', from: 'last', count: 0 })).toEqual([])
  })
  it('adds prefix and suffix', () => {
    expect(applyStep(['a'], { op: 'affix', prefix: '- ', suffix: ';' })).toEqual(['- a;'])
  })
  it('every default step runs without throwing', () => {
    const ops: Step['op'][] = ['sort', 'reverse', 'shuffle', 'unique', 'dedupeAdjacent', 'removeEmpty', 'trim', 'affix', 'number', 'filter', 'replace', 'join', 'split', 'take', 'wrap']
    for (const op of ops) expect(() => applyStep(['b', 'a'], defaultStep(op))).not.toThrow()
  })
})

describe('helpers', () => {
  it('numbers lines with padding and custom format', () => {
    expect(numberLines(Array(10).fill('x'), '{n}) ', 1, true)[0]).toBe('01) x')
    expect(numberLines(['a', 'b'], ': ', 5, false)).toEqual(['5: a', '6: b'])
  })
  it('shuffles deterministically with an injected rng and keeps all items', () => {
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1])
    expect(shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5])
  })
  it('wraps long lines at spaces', () => {
    expect(wrapLine('the quick brown fox', 10)).toEqual(['the quick', 'brown fox'])
    expect(wrapLine('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('splits CRLF and empty input', () => {
    expect(splitLines('a\r\nb\nc')).toEqual(['a', 'b', 'c'])
    expect(splitLines('')).toEqual([])
  })
})

describe('runPipeline', () => {
  it('chains steps and skips disabled or failing ones', () => {
    const r = runPipeline(' b \na\n\n b ', [
      { op: 'trim', side: 'both' },
      { op: 'removeEmpty', whitespaceOnly: true },
      { op: 'filter', mode: 'regex', query: '(', caseSensitive: false },
      { op: 'unique', caseInsensitive: false, keep: 'first', trimCompare: false },
      { ...defaultStep('reverse'), enabled: false },
      { op: 'sort', mode: 'alpha', descending: false, caseInsensitive: false },
    ])
    expect(r.lines).toEqual(['a', 'b'])
    expect(Object.keys(r.errors)).toEqual(['2'])
  })
  it('re-splits joins that contain newlines', () => {
    expect(runPipeline('a\nb', [{ op: 'join', separator: '\\n\\n', quote: '' }]).lines).toEqual(['a', '', 'b'])
  })
})
