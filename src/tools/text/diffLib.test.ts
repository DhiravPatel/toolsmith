import { describe, expect, it } from 'vitest'
import { computeDiff, foldUnchanged, toUnified } from './diffLib'

const opts = { ignoreWhitespace: false, ignoreCase: false }

describe('computeDiff', () => {
  it('aligns changed, added and removed lines', () => {
    const m = computeDiff('a\nb\nc\nd', 'a\nB\nc\ne\nf', 'words', opts)
    expect(m.rows.map((r) => r.kind)).toEqual(['equal', 'changed', 'equal', 'changed', 'added'])
    expect(m.added).toBe(3)
    expect(m.removed).toBe(2)
    expect(m.rows[3].left?.no).toBe(4)
    expect(m.rows[4].right?.no).toBe(5)
  })
  it('adds intra-line highlights for changed rows', () => {
    const m = computeDiff('the quick fox', 'the slow fox', 'words', opts)
    expect(m.rows[0].left?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(['quick'])
    expect(m.rows[0].right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(['slow'])
    expect(computeDiff('abc', 'abd', 'lines', opts).rows[0].left?.segments).toBeUndefined()
  })
  it('ignores whitespace and case when asked', () => {
    expect(computeDiff('a  b\nX', ' a b\nx', 'words', { ignoreWhitespace: true, ignoreCase: true }).rows.every((r) => r.kind === 'equal')).toBe(true)
    expect(computeDiff('X', 'x', 'words', opts).rows[0].kind).toBe('changed')
  })
  it('treats CRLF like LF and handles empty sides', () => {
    expect(computeDiff('a\r\nb', 'a\nb', 'words', opts).added).toBe(0)
    expect(computeDiff('', 'a\nb', 'words', opts).added).toBe(2)
    expect(computeDiff('', '', 'words', opts).rows).toEqual([])
  })
})

describe('toUnified', () => {
  it('lists removals before additions in a block', () => {
    const u = toUnified(computeDiff('a\nb', 'a\nc\nd', 'lines', opts).rows)
    expect(u.map((r) => `${r.kind}:${r.text}`)).toEqual(['equal:a', 'removed:b', 'added:c', 'added:d'])
  })
})

describe('foldUnchanged', () => {
  it('folds long unchanged runs with context', () => {
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`)
    const b = [...a]
    b[10] = 'changed'
    const items = foldUnchanged(computeDiff(a.join('\n'), b.join('\n'), 'lines', opts).rows, 2)
    expect(items.map((i) => (i.type === 'fold' ? `fold${i.count}` : i.row.kind))).toEqual(['fold8', 'equal', 'equal', 'changed', 'equal', 'equal', 'fold7'])
  })
})
