import { describe, expect, it } from 'vitest'
import type { Cell, Table } from '@/lib/data/types'
import { comparisonTable, compareTables } from './compare'
import { isRealDate, newRule, runRule, suggestRules, type RuleKind } from './checks'
import { maskTable, suggestMask } from './mask'
import { buildSelect, fillParams, findParams } from './buildSelect'

const table = (columns: string[], rows: Cell[][], name = 't'): Table => ({ name, columns, rows })

describe('compareTables', () => {
  const o = { keys: ['id'], ignore: [], ignoreCase: false, trim: true }
  const a = table(['id', 'name', 'qty', 'old'], [[1, 'Ada', 5, 'x'], [2, 'Bo', 1, 'x'], [3, 'Cy', 2, 'x']])
  const b = table(['id', 'qty', 'name', 'new'], [['3', '2.0', 'Cy ', 1], ['1', 6, 'Ada', 1], [4, 1, 'Di', 1]])
  it('matches by key whatever the order, and ignores formatting', () => {
    const c = compareTables(a, b, o)
    expect(c.counts).toEqual({ added: 1, removed: 1, changed: 1, same: 1 })
    expect([c.onlyA, c.onlyB]).toEqual([['old'], ['new']])
    expect(comparisonTable(a, b, c, ['changed', 'added']).rows).toEqual([['Changed', 'qty', 1, 'Ada', '5 → 6'], ['Added', '', 4, 'Di', 1]])
  })
  it('pairs repeated keys and reports them', () => {
    const c = compareTables(table(['id', 'v'], [[1, 'a'], [1, 'b']]), table(['id', 'v'], [[1, 'a']]), o)
    expect(c.counts).toMatchObject({ same: 1, removed: 1 })
    expect(c.duplicateKeys).toBe(2)
  })
  it('keeps leading zeros apart and needs a key', () => {
    expect(compareTables(table(['id'], [['007']]), table(['id'], [[7]]), o).counts.same).toBe(0)
    expect(() => compareTables(a, b, { ...o, keys: [] })).toThrow()
    expect(() => compareTables(a, b, { ...o, keys: ['old'] })).toThrow('both files')
  })
})

describe('checks', () => {
  const run = (kind: RuleKind, value: string, cells: Cell[]) => runRule(table(['c'], cells.map((c) => [c])), newRule('c', kind, value))
  it('runs each rule', () => {
    expect(run('required', '', ['a', '', null, ' ']).failed).toEqual([1, 2, 3])
    expect(run('unique', '', ['a', 'b', 'a', null, null]).failed).toEqual([0, 2])
    expect(run('min', '0', [1, -1, 'x', null]).failed).toEqual([1, 2])
    expect(run('whole', '', [1, 1.5]).failed).toEqual([1])
    expect(run('one-of', 'Paid, Due', ['Paid', 'paid']).failed).toEqual([1])
    expect(run('email', '', ['a@b.co', 'a@b']).failed).toEqual([1])
    expect(run('max-length', '2', ['ab', 'abc']).failed).toEqual([1])
    expect(run('pattern', '^A', ['A1', 'B1']).failed).toEqual([1])
    expect(run('pattern', '(', ['A']).error).toContain('not a valid')
    expect(run('min', '', [1]).error).toBeTruthy()
  })
  it('knows which dates exist', () => {
    expect(isRealDate('2024-02-29')).toBe(true)
    expect(isRealDate('2025-02-29')).toBe(false)
    expect(isRealDate('2025-02-01T25:00')).toBe(false)
  })
  it('suggests rules that expose the odd rows', () => {
    const rows: Cell[][] = Array.from({ length: 100 }, (_, i) => [i, i % 2 ? 'Paid' : 'Due', `a${i}@b.co`])
    rows[5][1] = 'Piad'
    const t = table(['order_id', 'status', 'email'], rows)
    const rules = suggestRules(t)
    expect(rules.find((r) => r.kind === 'one-of')?.value).toBe('Due, Paid')
    expect(rules.map((r) => runRule(t, r).failed.length).reduce((x, y) => x + y)).toBe(1)
  })
})

describe('mask', () => {
  it('guesses personal columns and leaves others', () => {
    const t = table(['customer_name', 'product_name', 'Email', 'contact', 'total', 'phone', 'ip_address', 'zip'], [['Ada L', 'Pen', 'x', 'a@b.co', 4, '1', '1.1.1.1', '1']])
    expect(suggestMask(t)).toEqual(['name', 'keep', 'email', 'email', 'keep', 'phone', 'code', 'redact'])
  })
  it('is repeatable with the same secret and different with another', async () => {
    const t = table(['email', 'n', 'd', 'x'], [['Ada@b.co', 100, '1990-05-14', 1], ['ada@b.co', 100, null, 1]])
    const m = (secret: string) => maskTable(t, { methods: ['email', 'noise', 'shift-date', 'remove'], secret })
    const [a, b, c] = await Promise.all([m('s'), m('s'), m('t')])
    expect(a!.rows).toEqual(b!.rows)
    expect(a!.rows[0][0]).toBe(a!.rows[1][0])
    expect(a!.rows[0][0]).not.toBe(c!.rows[0][0])
    expect(a!.columns).toEqual(['email', 'n', 'd'])
    expect(a!.rows[0][1]).toBeGreaterThanOrEqual(90)
    expect(a!.rows[0][2]).not.toBe('1990-05-14')
    expect(a!.rows[1][2]).toBeNull()
  })
  it('never leaves unreadable values as they were', async () => {
    const t = table(['d', 'n', 'p'], [['14 May 1990', 'lots', 'abc']])
    expect((await maskTable(t, { methods: ['shift-date', 'noise', 'partial'], secret: 's' }))!.rows[0]).toEqual(['[hidden]', '[hidden]', '***'])
  })
})

describe('query builder', () => {
  it('writes grouped queries', () => {
    expect(buildSelect({ table: 'orders', columns: [{ name: 'region', agg: '' }, { name: 'total', agg: 'sum' }], filters: [{ column: 'qty', op: '>', value: '2' }, { column: 'name', op: 'contains', value: "50%'" }], sort: { index: 1, desc: true }, limit: 10 }, { qty: 'BIGINT', name: 'VARCHAR' })).toBe(
      "SELECT region,\n       sum(total) AS sum_total\nFROM orders\nWHERE qty > 2\n  AND name ILIKE '%50\\%''%' ESCAPE '\\'\nGROUP BY region\nORDER BY sum_total DESC\nLIMIT 10;",
    )
    expect(buildSelect({ table: 'orders', columns: [], filters: [], sort: null, limit: null })).toBe('SELECT *\nFROM orders;')
  })
  it('fills in placeholders safely', () => {
    const sql = 'where a = {{ name }} and b > {{min}} or c = {{name}}'
    expect(findParams(sql)).toEqual(['name', 'min'])
    expect(fillParams(sql, { name: "x' or 1=1", min: '5' })).toBe("where a = 'x'' or 1=1' and b > 5 or c = 'x'' or 1=1'")
  })
})
