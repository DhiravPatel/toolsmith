import { describe, expect, it } from 'vitest'
import type { Table } from '@/lib/data/types'
import { appendTables, joinTables, suggestKeys } from './combine'
import { chunkParts, groupParts, partIndices, partTable } from './split'

const a: Table = { name: 'jan', columns: ['id', 'name', 'amount'], rows: [[1, 'Ada', 10], [2, 'Alan', 20]] }
const b: Table = { name: 'feb', columns: ['name', 'id', 'region'], rows: [['Grace', 3, 'US']] }

describe('appendTables', () => {
  it('matches by name with a union of columns', () => {
    const t = appendTables([a, b], { match: 'name' })
    expect(t.columns).toEqual(['id', 'name', 'amount', 'region'])
    expect(t.rows).toEqual([
      [1, 'Ada', 10, null],
      [2, 'Alan', 20, null],
      [3, 'Grace', null, 'US'],
    ])
  })
  it('matches by position', () => {
    const t = appendTables([a, b], { match: 'position' })
    expect(t.columns).toEqual(['id', 'name', 'amount'])
    expect(t.rows[2]).toEqual(['Grace', 3, 'US'])
  })
  it('adds a source column (unique name)', () => {
    const t = appendTables([a, b], { match: 'name', sourceColumn: 'name' })
    expect(t.columns[0]).toBe('name_2')
    expect(t.rows.map((r) => r[0])).toEqual(['jan', 'jan', 'feb'])
    expect(t.rows[2]).toEqual(['feb', 3, 'Grace', null, 'US'])
  })
  it('pads wider tables by position', () => {
    const narrow: Table = { name: 'n', columns: ['x'], rows: [[1]] }
    const wide: Table = { name: 'w', columns: ['x', 'y'], rows: [[2, 3]] }
    expect(appendTables([narrow, wide], { match: 'position' })).toMatchObject({ columns: ['x', 'y'], rows: [[1, null], [2, 3]] })
    expect(appendTables([], { match: 'name' }).rows).toEqual([])
  })
})

describe('joinTables', () => {
  const customers: Table = {
    name: 'customers',
    columns: ['id', 'name', 'city'],
    rows: [
      [1, 'Ada', 'London'],
      [2, 'Alan', 'Wilmslow'],
      [3, 'Grace', 'NYC'],
      [null, 'Ghost', 'Nowhere'],
    ],
  }
  const orders: Table = {
    name: 'orders',
    columns: ['order', 'customer_id', 'city'],
    rows: [
      ['o1', 1, 'Paris'],
      ['o2', '1', 'Rome'],
      ['o3', 3, 'Oslo'],
      ['o4', 9, 'Lima'],
      ['o5', null, 'Void'],
    ],
  }
  const opts = { leftKeys: [0], rightKeys: [1] }

  it('inner join (duplicate keys multiply, numbers match text)', () => {
    const { table, stats } = joinTables(customers, orders, { ...opts, type: 'inner' })
    expect(table.columns).toEqual(['id', 'name', 'city_left', 'order', 'city_right'])
    expect(table.rows).toEqual([
      [1, 'Ada', 'London', 'o1', 'Paris'],
      [1, 'Ada', 'London', 'o2', 'Rome'],
      [3, 'Grace', 'NYC', 'o3', 'Oslo'],
    ])
    expect(stats).toEqual({ leftMatched: 2, leftUnmatched: 2, rightMatched: 3, rightUnmatched: 2, rows: 3 })
  })

  it('left join keeps unmatched left rows', () => {
    const { table } = joinTables(customers, orders, { ...opts, type: 'left' })
    expect(table.rows).toHaveLength(5)
    expect(table.rows[2]).toEqual([2, 'Alan', 'Wilmslow', null, null])
    expect(table.rows[4]).toEqual([null, 'Ghost', 'Nowhere', null, null])
  })

  it('right join keeps unmatched right rows with keys filled from the right', () => {
    const { table } = joinTables(customers, orders, { ...opts, type: 'right' })
    expect(table.rows).toHaveLength(5)
    expect(table.rows[3]).toEqual([9, null, null, 'o4', 'Lima'])
    expect(table.rows[4]).toEqual([null, null, null, 'o5', 'Void'])
  })

  it('full outer join keeps everything', () => {
    const { table, stats } = joinTables(customers, orders, { ...opts, type: 'full', suffixes: ['_c', '_o'] })
    expect(table.columns).toEqual(['id', 'name', 'city_c', 'order', 'city_o'])
    expect(table.rows).toHaveLength(3 + 2 + 2)
    expect(stats.rows).toBe(7)
  })

  it('supports composite keys and case-insensitive matching', () => {
    const l: Table = { name: 'l', columns: ['k1', 'k2', 'v'], rows: [['A', 1, 'x'], ['a', 2, 'y']] }
    const r: Table = { name: 'r', columns: ['k1', 'k2', 'w'], rows: [['a', 1, 'p'], ['A', 2, 'q']] }
    expect(joinTables(l, r, { leftKeys: [0, 1], rightKeys: [0, 1], type: 'inner' }).table.rows).toEqual([])
    const { table } = joinTables(l, r, { leftKeys: [0, 1], rightKeys: [0, 1], type: 'inner', ignoreCase: true })
    expect(table.columns).toEqual(['k1', 'k2', 'v', 'w'])
    expect(table.rows).toEqual([['A', 1, 'x', 'p'], ['a', 2, 'y', 'q']])
  })

  it('many-to-many duplicates produce the cartesian product', () => {
    const l: Table = { name: 'l', columns: ['k', 'a'], rows: [[1, 'a1'], [1, 'a2']] }
    const r: Table = { name: 'r', columns: ['k', 'b'], rows: [[1, 'b1'], [1, 'b2'], [1, 'b3']] }
    expect(joinTables(l, r, { leftKeys: [0], rightKeys: [0], type: 'inner' }).table.rows).toHaveLength(6)
  })

  it('validates keys', () => {
    expect(() => joinTables(customers, orders, { leftKeys: [0], rightKeys: [], type: 'inner' })).toThrow()
  })

  it('is linear on large inputs', () => {
    const n = 100_000
    const l: Table = { name: 'l', columns: ['id', 'v'], rows: Array.from({ length: n }, (_, i) => [i, i * 2]) }
    const r: Table = { name: 'r', columns: ['id', 'w'], rows: Array.from({ length: n }, (_, i) => [n - 1 - i, i]) }
    const t0 = performance.now()
    const { stats } = joinTables(l, r, { leftKeys: [0], rightKeys: [0], type: 'inner' })
    expect(stats.rows).toBe(n)
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  it('suggests key columns', () => {
    expect(suggestKeys(['name', 'ID'], ['id', 'name'])).toEqual([1, 0])
    expect(suggestKeys(['name'], ['Name'])).toEqual([0, 0])
    expect(suggestKeys(['a'], ['b'])).toBeNull()
  })
})

describe('split', () => {
  const t: Table = { name: 'data', columns: ['k', 'v'], rows: Array.from({ length: 25 }, (_, i) => [i % 3 === 0 ? 'x' : i % 3 === 1 ? 'y/z' : null, i]) }

  it('chunks into N rows', () => {
    const parts = chunkParts(t, 10)
    expect(parts.map((p) => p.rows)).toEqual([10, 10, 5])
    expect(parts.map((p) => p.name)).toEqual(['data_part_1', 'data_part_2', 'data_part_3'])
    expect(partTable(t, parts[2]).rows.map((r) => r[1])).toEqual([20, 21, 22, 23, 24])
    expect(partIndices(parts[1])[0]).toBe(10)
    expect(chunkParts(t, 100)).toHaveLength(1)
    expect(chunkParts({ ...t, rows: [] }, 10)).toHaveLength(1)
    expect(chunkParts(t, 2)[0].name).toBe('data_part_01')
  })

  it('groups by a column value', () => {
    const parts = groupParts(t, 0)
    expect(parts.map((p) => [p.key, p.rows, p.name])).toEqual([
      ['x', 9, 'data_x'],
      ['y/z', 8, 'data_y-z'],
      ['', 8, 'data_(empty)'],
    ])
    expect(partTable(t, parts[0]).columns).toEqual(['k', 'v'])
    expect(partTable(t, parts[0]).rows[1]).toEqual(['x', 3])
  })

  it('groups case-insensitively when asked and keeps names unique', () => {
    const c: Table = { name: 'c', columns: ['k'], rows: [['A'], ['a'], ['a ']] }
    expect(groupParts(c, 0)).toHaveLength(3)
    expect(groupParts(c, 0, { ignoreCase: true, trim: true })).toHaveLength(1)
    const names = groupParts(c, 0, { trim: true }).map((p) => p.name)
    expect(names).toEqual(['c_A', 'c_a_2'])
  })
})
