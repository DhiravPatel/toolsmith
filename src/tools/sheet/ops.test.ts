import { describe, expect, it } from 'vitest'
import type { Table } from '@/lib/data/types'
import {
  addComputedColumn,
  changeType,
  columnStats,
  compileFilter,
  computeViewAsync,
  computeViewSync,
  countMatches,
  deleteColumns,
  editCell,
  fillEmpty,
  filterIndices,
  findReplace,
  keepMatching,
  mergeColumns,
  moveColumn,
  normalizeNumbers,
  removeDuplicates,
  removeEmptyColumns,
  removeEmptyRows,
  renameColumn,
  sortIndices,
  splitColumn,
  standardizeDates,
  transformText,
  type FilterCondition,
  type FilterSpec,
} from './ops'

const people = (): Table => ({
  name: 'people',
  columns: ['first', 'last', 'age', 'city'],
  rows: [
    ['Ada', 'Lovelace', 36, 'London'],
    ['Alan', 'Turing', 41, 'Wilmslow'],
    ['Grace', 'Hopper', 85, 'New York'],
    ['ada', 'lovelace', 36, 'london'],
    ['Linus', null, 12, ''],
    ['Ken', 'Thompson', '9', 'New Jersey'],
  ],
})

const cond = (column: string, op: FilterCondition['op'], value = '', value2?: string): FilterCondition => ({ id: Math.random().toString(), column, op, value, value2 })
const spec = (conditions: FilterCondition[], logic: 'and' | 'or' = 'and', matchCase = false): FilterSpec => ({ conditions, logic, matchCase })

function run(t: Table, s: FilterSpec): number[] {
  const f = compileFilter(t.columns, s)
  if (!f.ok) throw new Error(f.error)
  return f.test ? filterIndices(t.rows, f.test) : t.rows.map((_, i) => i)
}

describe('filter', () => {
  const t = people()
  it.each<[FilterCondition, number[]]>([
    [cond('first', 'eq', 'ada'), [0, 3]],
    [cond('first', 'neq', 'ada'), [1, 2, 4, 5]],
    [cond('city', 'contains', 'new'), [2, 5]],
    [cond('city', 'not_contains', 'new'), [0, 1, 3, 4]],
    [cond('first', 'starts', 'al'), [1]],
    [cond('last', 'ends', 'ce'), [0, 3]],
    [cond('age', 'gt', '36'), [1, 2]],
    [cond('age', 'gte', '36'), [0, 1, 2, 3]],
    [cond('age', 'lt', '12'), [5]],
    [cond('age', 'lte', '12'), [4, 5]],
    [cond('age', 'between', '10', '40'), [0, 3, 4]],
    [cond('last', 'empty'), [4]],
    [cond('city', 'empty'), [4]],
    [cond('last', 'not_empty'), [0, 1, 2, 3, 5]],
    [cond('first', 'regex', '^[ag]'), [0, 1, 2, 3]],
    [cond('age', 'eq', '9'), [5]],
  ])('%o', (c, expected) => {
    expect(run(t, spec([c]))).toEqual(expected)
  })

  it('combines with AND / OR', () => {
    expect(run(t, spec([cond('first', 'starts', 'a'), cond('age', 'gt', '40')], 'and'))).toEqual([1])
    expect(run(t, spec([cond('first', 'eq', 'grace'), cond('age', 'lt', '10')], 'or'))).toEqual([2, 5])
  })

  it('respects match case', () => {
    expect(run(t, spec([cond('first', 'eq', 'ada')], 'and', true))).toEqual([3])
    expect(run(t, spec([cond('first', 'regex', '^a')], 'and', true))).toEqual([3])
  })

  it('compares text naturally when not numeric', () => {
    expect(run(t, spec([cond('first', 'gt', 'h')]))).toEqual([4, 5])
  })

  it('skips incomplete conditions and unknown columns, reports bad regex', () => {
    expect(compileFilter(t.columns, spec([cond('nope', 'eq', 'x'), cond('first', 'contains', '')]))).toEqual({ ok: true, test: null })
    const bad = compileFilter(t.columns, spec([cond('first', 'regex', '(')]))
    expect(bad.ok).toBe(false)
  })

  it('keeps only matching rows as an operation', () => {
    const r = keepMatching(t, spec([cond('age', 'gt', '40')]))
    expect(r.table.rows.map((x) => x[0])).toEqual(['Alan', 'Grace'])
    expect(r.changed).toBe(4)
    expect(t.rows).toHaveLength(6)
  })
})

describe('sortIndices', () => {
  const t: Table = {
    name: 't',
    columns: ['g', 'n', 's'],
    rows: [
      ['b', 2, 'item10'],
      ['a', 3, 'item2'],
      ['b', 1, null],
      ['a', null, 'Item1'],
      ['c', 2, ''],
    ],
  }
  it('sorts by one column with empties last in both directions', () => {
    expect(sortIndices(t, [{ column: 'n', dir: 'asc' }])).toEqual([2, 0, 4, 1, 3])
    expect(sortIndices(t, [{ column: 'n', dir: 'desc' }])).toEqual([1, 0, 4, 2, 3])
  })
  it('uses natural text order', () => {
    expect(sortIndices(t, [{ column: 's', dir: 'asc' }])).toEqual([3, 1, 0, 2, 4])
  })
  it('sorts by multiple columns, stable', () => {
    expect(sortIndices(t, [{ column: 'g', dir: 'asc' }, { column: 'n', dir: 'desc' }])).toEqual([1, 3, 0, 2, 4])
    expect(sortIndices(t, [{ column: 'g', dir: 'desc' }])).toEqual([4, 0, 2, 1, 3])
  })
  it('sorts a subset of indices', () => {
    expect(sortIndices(t, [{ column: 'n', dir: 'asc' }], [0, 1, 2])).toEqual([2, 0, 1])
  })
  it('ignores unknown columns', () => {
    expect(sortIndices(t, [{ column: 'zzz', dir: 'asc' }])).toEqual([0, 1, 2, 3, 4])
  })
  it('handles large inputs quickly', () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => [(i * 7919) % 1000, `k${i % 50}`])
    const big: Table = { name: 'big', columns: ['a', 'b'], rows }
    const t0 = performance.now()
    const idx = sortIndices(big, [{ column: 'b', dir: 'asc' }, { column: 'a', dir: 'desc' }])
    expect(performance.now() - t0).toBeLessThan(3000)
    for (let i = 1; i < 1000; i++) {
      const p = rows[idx[i - 1]]
      const c = rows[idx[i]]
      expect(String(p[1]) <= String(c[1]) || p[1] === c[1]).toBe(true)
    }
  })
})

describe('removeDuplicates', () => {
  it('dedupes on all columns, keeping first', () => {
    const t: Table = { name: 't', columns: ['a', 'b'], rows: [[1, 'x'], [1, 'x'], [2, 'y'], [1, 'x']] }
    const r = removeDuplicates(t, { keep: 'first' })
    expect(r.table.rows).toEqual([[1, 'x'], [2, 'y']])
    expect(r.changed).toBe(2)
  })
  it('dedupes on selected columns, keeping last', () => {
    const t: Table = { name: 't', columns: ['id', 'v'], rows: [[1, 'a'], [2, 'b'], [1, 'c']] }
    expect(removeDuplicates(t, { columns: [0], keep: 'last' }).table.rows).toEqual([[2, 'b'], [1, 'c']])
  })
  it('optionally ignores case and whitespace', () => {
    const t = people()
    expect(removeDuplicates(t, { columns: [0, 1], keep: 'first' }).changed).toBe(0)
    expect(removeDuplicates(t, { columns: [0, 1], keep: 'first', ignoreCase: true }).changed).toBe(1)
    const ws: Table = { name: 't', columns: ['a'], rows: [['x '], ['x']] }
    expect(removeDuplicates(ws, { keep: 'first', trim: true }).changed).toBe(1)
  })
  it('treats 1 and "1" as equal (as displayed)', () => {
    const t: Table = { name: 't', columns: ['a'], rows: [[1], ['1']] }
    expect(removeDuplicates(t, { keep: 'first' }).changed).toBe(1)
  })
})

describe('find & replace', () => {
  const t: Table = { name: 't', columns: ['a', 'b'], rows: [['foo bar', 'Foo'], ['food', 'x'], [12, 'foo'], [null, 'bar']] }
  const base = { find: 'foo', replace: 'baz', column: null, matchCase: false, wholeCell: false, regex: false }

  it('counts matches', () => {
    expect(countMatches(t, base)).toEqual({ cells: 4, matches: 4 })
    expect(countMatches(t, { ...base, matchCase: true })).toEqual({ cells: 3, matches: 3 })
    expect(countMatches(t, { ...base, wholeCell: true })).toEqual({ cells: 2, matches: 2 })
    expect(countMatches(t, { ...base, column: 0 })).toEqual({ cells: 2, matches: 2 })
  })

  it('replaces substrings, whole cells and regexes', () => {
    expect(findReplace(t, base).table.rows.map((r) => r[0])).toEqual(['baz bar', 'bazd', 12, null])
    expect(findReplace(t, { ...base, wholeCell: true }).table.rows.map((r) => r[1])).toEqual(['baz', 'x', 'baz', 'bar'])
    expect(findReplace(t, { ...base, find: '(\\w+) (\\w+)', replace: '$2 $1', regex: true }).table.rows[0][0]).toBe('bar foo')
  })

  it('does not treat special characters as regex unless asked', () => {
    const d: Table = { name: 'd', columns: ['p'], rows: [['$1.00'], ['a.b']] }
    expect(findReplace(d, { ...base, find: '.', replace: ',' }).table.rows).toEqual([['$1,00'], ['a,b']])
    expect(findReplace(d, { ...base, find: '$1', replace: 'X' }).table.rows[0][0]).toBe('X.00')
  })

  it('keeps numbers numeric and empties as null', () => {
    const n: Table = { name: 'n', columns: ['v'], rows: [[120], ['x']] }
    expect(findReplace(n, { ...base, find: '2', replace: '5' }).table.rows[0][0]).toBe(150)
    expect(findReplace(n, { ...base, find: 'x', replace: '' }).table.rows[1][0]).toBeNull()
  })

  it('throws on an invalid regex and does not mutate the input', () => {
    expect(() => findReplace(t, { ...base, find: '(', regex: true })).toThrow()
    findReplace(t, base)
    expect(t.rows[0][0]).toBe('foo bar')
  })
})

describe('columns', () => {
  it('renames, rejecting duplicates and empties', () => {
    const t = people()
    expect(renameColumn(t, 0, 'given').table.columns[0]).toBe('given')
    expect(() => renameColumn(t, 0, 'last')).toThrow()
    expect(() => renameColumn(t, 0, ' ')).toThrow()
  })
  it('deletes and moves columns', () => {
    const t = people()
    const d = deleteColumns(t, [1, 3]).table
    expect(d.columns).toEqual(['first', 'age'])
    expect(d.rows[0]).toEqual(['Ada', 36])
    const m = moveColumn(t, 0, 1).table
    expect(m.columns).toEqual(['last', 'first', 'age', 'city'])
    expect(m.rows[0]).toEqual(['Lovelace', 'Ada', 36, 'London'])
    expect(moveColumn(t, 0, -1).changed).toBe(0)
  })
  it('adds computed columns: template, arithmetic, constant', () => {
    const t = people()
    const tpl = addComputedColumn(t, 'full', { kind: 'template', template: '{first} {last}' }).table
    expect(tpl.columns.at(-1)).toBe('full')
    expect(tpl.rows[0].at(-1)).toBe('Ada Lovelace')
    expect(tpl.rows[4].at(-1)).toBe('Linus ')
    const ar = addComputedColumn(t, 'double', { kind: 'arith', left: { kind: 'column', col: 2 }, op: '*', right: { kind: 'value', value: 2 } }).table
    expect(ar.rows.map((r) => r.at(-1))).toEqual([72, 82, 170, 72, 24, 18])
    const div = addComputedColumn(t, 'x', { kind: 'arith', left: { kind: 'column', col: 2 }, op: '/', right: { kind: 'value', value: 0 } }).table
    expect(div.rows[0].at(-1)).toBeNull()
    const sum = addComputedColumn({ name: 'f', columns: ['a', 'b'], rows: [[0.1, 0.2]] }, 'c', { kind: 'arith', left: { kind: 'column', col: 0 }, op: '+', right: { kind: 'column', col: 1 } })
    expect(sum.table.rows[0][2]).toBe(0.3)
    const c = addComputedColumn(t, 'age', { kind: 'constant', value: '7' }, 0).table
    expect(c.columns).toEqual(['first', 'age_2', 'last', 'age', 'city'])
    expect(c.rows[0][1]).toBe(7)
  })
  it('changes type', () => {
    const t: Table = { name: 't', columns: ['v'], rows: [['$1,200'], ['abc'], [5], [null]] }
    const n = changeType(t, 0, 'number')
    expect(n.table.rows.map((r) => r[0])).toEqual([1200, 'abc', 5, null])
    expect(n.changed).toBe(1)
    expect(n.message).toMatch(/1 left unchanged/)
    expect(changeType(t, 0, 'text').table.rows[2][0]).toBe('5')
  })
  it('splits a column by delimiter', () => {
    const t: Table = { name: 't', columns: ['name', 'x'], rows: [['Ada Lovelace', 1], ['Grace Brewster Hopper', 2], [null, 3]] }
    const auto = splitColumn(t, 0, ' ').table
    expect(auto.columns).toEqual(['name', 'name_1', 'name_2', 'name_3', 'x'])
    expect(auto.rows[1]).toEqual(['Grace Brewster Hopper', 'Grace', 'Brewster', 'Hopper', 2])
    expect(auto.rows[2]).toEqual([null, null, null, null, 3])
    const two = splitColumn(t, 0, ' ', 2, true).table
    expect(two.columns).toEqual(['name_1', 'name_2', 'x'])
    expect(two.rows[1]).toEqual(['Grace', 'Brewster Hopper', 2])
    expect(splitColumn({ name: 't', columns: ['d'], rows: [['1,2']] }, 0, ',').table.rows[0]).toEqual(['1,2', 1, 2])
    expect(() => splitColumn(t, 0, '')).toThrow()
  })
  it('merges columns', () => {
    const t = people()
    const m = mergeColumns(t, [0, 1], ' ', 'full').table
    expect(m.columns).toEqual(['first', 'last', 'full', 'age', 'city'])
    expect(m.rows[4][2]).toBe('Linus')
    const r = mergeColumns(t, [0, 1], ', ', 'full', { removeOriginals: true }).table
    expect(r.columns).toEqual(['full', 'age', 'city'])
    expect(r.rows[0][0]).toBe('Ada, Lovelace')
  })
  it('edits a single cell immutably', () => {
    const t = people()
    const r = editCell(t, 0, 2, '37')
    expect(r.table.rows[0][2]).toBe(37)
    expect(t.rows[0][2]).toBe(36)
    expect(r.table.rows[1]).toBe(t.rows[1])
    expect(editCell(t, 0, 0, '').table.rows[0][0]).toBeNull()
  })
})

describe('clean', () => {
  it('transforms text', () => {
    const t: Table = { name: 't', columns: ['a', 'b'], rows: [['  hello   world ', 5], ["o'neil mcDONALD-smith", null]] }
    expect(transformText(t, null, 'trim').table.rows[0][0]).toBe('hello   world')
    expect(transformText(t, null, 'collapse').table.rows[0][0]).toBe('hello world')
    expect(transformText(t, [0], 'upper').table.rows[1][0]).toBe("O'NEIL MCDONALD-SMITH")
    expect(transformText(t, [0], 'lower').table.rows[1][0]).toBe("o'neil mcdonald-smith")
    expect(transformText(t, [0], 'title').table.rows[1][0]).toBe("O'Neil Mcdonald-Smith")
    expect(transformText(t, null, 'trim').table.rows[0][1]).toBe(5)
  })
  it('removes empty rows and columns', () => {
    const t: Table = { name: 't', columns: ['a', 'b', 'c'], rows: [[1, null, ''], [null, '', ' '], [2, null, null]] }
    expect(removeEmptyRows(t).table.rows).toHaveLength(2)
    const c = removeEmptyColumns(t)
    expect(c.table.columns).toEqual(['a'])
    expect(c.changed).toBe(2)
  })
  it('fills empty cells', () => {
    const t: Table = { name: 't', columns: ['a'], rows: [[null], [1], [null], [''], [2], [null]] }
    const col = (r: ReturnType<typeof fillEmpty>) => r.table.rows.map((x) => x[0])
    expect(col(fillEmpty(t, 0, 'value', '0'))).toEqual([0, 1, 0, 0, 2, 0])
    expect(col(fillEmpty(t, 0, 'previous'))).toEqual([null, 1, 1, 1, 2, 2])
    expect(col(fillEmpty(t, 0, 'next'))).toEqual([1, 1, 2, 2, 2, null])
  })
  it('standardises dates', () => {
    const t: Table = { name: 't', columns: ['d'], rows: [['05/03/2024'], ['Mar 5, 2024'], [45356], ['nope'], [null]] }
    const r = standardizeDates(t, 0, 'dmy')
    expect(r.table.rows.map((x) => x[0])).toEqual(['2024-03-05', '2024-03-05', '2024-03-05', 'nope', null])
    expect(r.message).toMatch(/YYYY-MM-DD/)
    expect(standardizeDates(t, 0, 'mdy').table.rows[0][0]).toBe('2024-05-03')
  })
  it('normalises numbers', () => {
    const t: Table = { name: 't', columns: ['n'], rows: [['1,234.50'], ['$12'], ['(15)'], ['12%']] }
    expect(normalizeNumbers(t, 0).table.rows.map((x) => x[0])).toEqual([1234.5, 12, -15, 0.12])
  })
})

describe('stats & view', () => {
  it('computes column stats', () => {
    const s = columnStats(people().rows, 2)
    expect(s).toMatchObject({ count: 6, empty: 0, distinct: 5, numeric: 6, min: 9, max: 85, sum: 219, avg: 36.5 })
    const txt = columnStats(people().rows, 3)
    expect(txt).toMatchObject({ empty: 1, minText: 'London', maxText: 'Wilmslow', min: null })
    expect(columnStats(people().rows, 2, [0, 1]).sum).toBe(77)
  })
  it('computes a view: filter + search + sort', async () => {
    const t = people()
    const s = { filter: spec([cond('age', 'gte', '36')]), search: 'lon', sort: [{ column: 'first', dir: 'desc' as const }] }
    expect(computeViewSync(t, s)).toEqual([0, 3])
    expect(await computeViewAsync(t, s, () => false)).toEqual([0, 3])
    expect(computeViewSync(t, { filter: spec([]), search: '', sort: [] })).toBeNull()
    expect(computeViewSync(t, { filter: spec([]), search: '  ', sort: [] })).toBeNull()
  })
  it('async view can be cancelled', async () => {
    const rows = Array.from({ length: 250_000 }, (_, i) => [i])
    const res = await computeViewAsync({ name: 'b', columns: ['n'], rows }, { filter: spec([cond('n', 'gt', '5')]), search: '', sort: [] }, () => true)
    expect(res).toBeUndefined()
  })
})

describe('history', () => {
  it('undoes and redoes with labels, capped', async () => {
    const { History } = await import('./history')
    const h = new History(3)
    const snap = (n: number) => ({ columns: [`c${n}`], rows: [], label: `op${n}` })
    for (let i = 0; i < 5; i++) h.push(snap(i))
    expect(h.past).toHaveLength(3)
    expect(h.undoLabel).toBe('op4')
    const back = h.undo({ columns: ['now'], rows: [] })
    expect(back?.columns).toEqual(['c4'])
    expect(h.canRedo).toBe(true)
    const fwd = h.redo({ columns: ['c4'], rows: [] })
    expect(fwd?.columns).toEqual(['now'])
    h.undo({ columns: ['now'], rows: [] })
    h.push(snap(9))
    expect(h.canRedo).toBe(false)
    expect(new History().undo({ columns: [], rows: [] })).toBeNull()
  })
})
