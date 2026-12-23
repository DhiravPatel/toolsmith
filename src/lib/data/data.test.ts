import { describe, expect, it } from 'vitest'
import { coerceNumbers, compareCells, inferColumnType, isNumeric, uniqueColumns } from './infer'
import { flattenObject, jsonToTable, parseCsvText } from './parse'
import { toCsv, toMarkdown, toSqlInserts } from './export'

describe('infer', () => {
  it('detects numbers but keeps leading-zero codes as text', () => {
    expect(isNumeric('12.5')).toBe(true)
    expect(isNumeric('-3e4')).toBe(true)
    expect(isNumeric('007')).toBe(false)
    expect(inferColumnType([['1'], ['2'], [null]], 0)).toBe('integer')
    expect(inferColumnType([['1.5'], ['x']], 0)).toBe('text')
    expect(inferColumnType([['2024-01-02'], ['2024-03-04T10:00:00Z']], 0)).toBe('date')
    expect(inferColumnType([[null], ['']], 0)).toBe('empty')
  })
  it('coerces numeric columns only', () => {
    const t = coerceNumbers({ name: 't', columns: ['a', 'zip'], rows: [['1', '02134'], ['2.5', '10001']] })
    expect(t.rows).toEqual([[1, '02134'], [2.5, '10001']])
  })
  it('sorts nulls last and numbers numerically', () => {
    const v = [10, null, 2, 'b', 'a10', 'a2']
    expect([10, null, 2].sort(compareCells)).toEqual([2, 10, null])
    expect(['a10', 'a2'].sort(compareCells)).toEqual(['a2', 'a10'])
    expect(v.length).toBe(6)
  })
  it('makes unique column names', () => {
    expect(uniqueColumns(['', 'a', 'a', 'a_2'])).toEqual(['column_1', 'a', 'a_2', 'a_2_2'])
  })
})

describe('parse', () => {
  it('parses CSV with quotes and auto delimiter', () => {
    const t = parseCsvText('name;qty\n"Smith; J";3\nDoe;4')
    expect(t.columns).toEqual(['name', 'qty'])
    expect(t.rows).toEqual([['Smith; J', 3], ['Doe', 4]])
  })
  it('pads ragged rows with null', () => {
    const t = parseCsvText('a,b,c\n1,2\n3,4,5', 'x')
    expect(t.rows[0]).toEqual([1, 2, null])
  })
  it('flattens nested JSON', () => {
    expect(flattenObject({ a: { b: 1, c: [1, 2] }, d: null })).toEqual({ 'a.b': 1, 'a.c': '[1,2]', d: null })
    const t = jsonToTable([{ a: 1 }, { b: 2 }])
    expect(t.columns).toEqual(['a', 'b'])
    expect(t.rows).toEqual([[1, null], [null, 2]])
  })
  it('finds the array inside a wrapper object', () => {
    expect(jsonToTable({ total: 2, items: [{ x: 1 }, { x: 2 }] }).rows).toEqual([[1], [2]])
  })
})

describe('export', () => {
  const t = { name: 'my table', columns: ['a', 'b'], rows: [[1, 'x,y'], [null, "it's"]] }
  it('writes CSV with quoting', () => {
    expect(toCsv(t)).toBe('a,b\r\n1,"x,y"\r\n,it\'s')
  })
  it('writes markdown', () => {
    expect(toMarkdown(t).split('\n')[1]).toBe('| --- | --- |')
  })
  it('writes SQL inserts with escaping', () => {
    expect(toSqlInserts(t)).toContain(`INSERT INTO "my_table" ("a", "b") VALUES\n  (1, 'x,y'),\n  (NULL, 'it''s');`)
  })
})
