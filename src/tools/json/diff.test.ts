import { describe, expect, it } from 'vitest'
import { canonical, collapse, countChanges, diffJson, normalize, preview, sideBySide, unifiedLines } from './diff'

const brief = (a: unknown, b: unknown, ignoreArrayOrder = false) => diffJson(a, b, { ignoreArrayOrder }).map((e) => `${e.type} ${e.path}`)

describe('diffJson', () => {
  it('equal documents produce no changes, regardless of key order', () => {
    expect(diffJson({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toEqual([])
    expect(diffJson(null, null)).toEqual([])
    expect(diffJson('x', 'x')).toEqual([])
  })
  it('added, removed and changed keys with values', () => {
    const d = diffJson({ a: 1, b: 2, n: { x: true } }, { a: 1, b: 3, c: 4, n: {} })
    expect(d).toEqual([
      { type: 'changed', path: '$.b', keys: ['b'], oldValue: 2, newValue: 3 },
      { type: 'removed', path: '$.n.x', keys: ['n', 'x'], oldValue: true },
      { type: 'added', path: '$.c', keys: ['c'], newValue: 4 },
    ])
  })
  it('nested array element changes use JSONPath-style paths', () => {
    const a = { items: [{ sku: 'A', price: 1 }, { sku: 'B', price: 2 }, { sku: 'C', price: 3 }] }
    const b = { items: [{ sku: 'A', price: 1 }, { sku: 'B', price: 2 }, { sku: 'C', price: 4 }] }
    expect(brief(a, b)).toEqual(['changed $.items[2].price'])
  })
  it('type changes are reported as changed', () => {
    expect(brief({ a: 1 }, { a: '1' })).toEqual(['changed $.a'])
    expect(brief({ a: [] }, { a: {} })).toEqual(['changed $.a'])
    expect(brief({ a: null }, { a: 0 })).toEqual(['changed $.a'])
    expect(brief(1, [1])).toEqual(['changed $'])
  })
  it('array insertion does not cascade into changes (LCS alignment)', () => {
    expect(brief([1, 2, 3], [0, 1, 2, 3])).toEqual(['added $[0]'])
    expect(brief([1, 2, 3], [1, 3])).toEqual(['removed $[1]'])
    expect(brief([1, 2, 3, 4], [1, 2, 3, 4, 5])).toEqual(['added $[4]'])
  })
  it('replaced array elements are diffed structurally', () => {
    expect(brief([{ id: 1, v: 'a' }, 9], [{ id: 1, v: 'b' }, 9])).toEqual(['changed $[0].v'])
    expect(brief([1, 2], [1, 5, 6])).toEqual(['changed $[1]', 'added $[2]'])
  })
  it('array order matters by default', () => {
    expect(brief([1, 2], [2, 1]).length).toBeGreaterThan(0)
  })
  it('ignoreArrayOrder treats arrays as multisets', () => {
    expect(brief([1, 2, 3], [3, 1, 2], true)).toEqual([])
    expect(brief({ tags: ['a', 'b'] }, { tags: ['b', 'a', 'c'] }, true)).toEqual(['added $.tags[2]'])
    expect(brief([1, 1, 2], [1, 2], true)).toEqual(['removed $[1]'])
    // Nested arrays inside elements are compared unordered too.
    expect(brief([{ t: [1, 2] }], [{ t: [2, 1] }], true)).toEqual([])
    // Unmatched elements are paired and diffed.
    expect(brief([{ id: 1, v: 1 }, { id: 2 }], [{ id: 2 }, { id: 1, v: 2 }], true)).toEqual(['changed $[1].v'])
  })
  it('quotes keys that are not identifiers', () => {
    expect(brief({ 'a b': 1 }, { 'a b': 2 })).toEqual(["changed $['a b']"])
  })
  it('counts by type', () => {
    expect(countChanges(diffJson({ a: 1, b: 1 }, { a: 2, c: 1 }))).toEqual({ added: 1, removed: 1, changed: 1 })
  })
})

describe('canonical / normalize', () => {
  it('canonical sorts keys', () => {
    expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}')
    expect(canonical([2, 1], true)).toBe(canonical([1, 2], true))
    expect(canonical([2, 1])).not.toBe(canonical([1, 2]))
  })
  it('normalize sorts keys and optionally arrays', () => {
    expect(JSON.stringify(normalize({ b: 1, a: { d: 1, c: 2 } }))).toBe('{"a":{"c":2,"d":1},"b":1}')
    expect(normalize([3, 1, 2], true)).toEqual([1, 2, 3])
    expect(normalize([3, 1, 2])).toEqual([3, 1, 2])
  })
  it('preview truncates long values', () => {
    expect(preview('x'.repeat(500), 20)).toHaveLength(20)
    expect(preview(undefined)).toBe('undefined')
    expect(preview({ a: 1 })).toBe('{"a":1}')
  })
})

describe('line diffs', () => {
  const a = 'a\nb\nc\n'
  const b = 'a\nB\nc\nd\n'
  it('unified lines carry line numbers', () => {
    expect(unifiedLines(a, b)).toEqual([
      { kind: 'same', text: 'a', oldNo: 1, newNo: 1 },
      { kind: 'del', text: 'b', oldNo: 2 },
      { kind: 'add', text: 'B', newNo: 2 },
      { kind: 'same', text: 'c', oldNo: 3, newNo: 3 },
      { kind: 'add', text: 'd', newNo: 4 },
    ])
  })
  it('side by side pairs deletions with additions', () => {
    const rows = sideBySide(unifiedLines(a, b))
    expect(rows).toHaveLength(4)
    expect(rows[1]).toEqual({ left: { no: 2, text: 'b', kind: 'del' }, right: { no: 2, text: 'B', kind: 'add' } })
    expect(rows[3]).toEqual({ left: undefined, right: { no: 4, text: 'd', kind: 'add' } })
  })
  it('collapse hides long unchanged runs', () => {
    const rows = Array.from({ length: 20 }, (_, i) => (i === 10 ? 'x' : 's'))
    const c = collapse(rows, (r) => r === 's', 2)
    expect(c[0]).toEqual({ type: 'gap', count: 8, from: 0 })
    expect(c.filter((x) => x.type === 'row')).toHaveLength(5)
    expect(c.at(-1)).toEqual({ type: 'gap', count: 7, from: 13 })
    expect(collapse(['s', 's'], () => true)).toEqual([{ type: 'gap', count: 2, from: 0 }])
  })
})
