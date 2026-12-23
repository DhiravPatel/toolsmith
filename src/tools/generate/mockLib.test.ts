import { describe, expect, it } from 'vitest'
import { columnNames, createRng, csvCell, generateRows, luhnCheckDigit, luhnValid, seedFrom, serialize, sqlValue, type Field, type FieldType } from './mockLib'
import { FIELD_TYPES } from './mockLib'

let id = 0
const f = (type: FieldType, name: string = type, options: Field['options'] = {}, nullPct = 0): Field => ({ id: String(id++), name, type, nullPct, options })

describe('seeded PRNG', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    const a = createRng(42)
    const b = createRng(42)
    const c = createRng(43)
    const xs = Array.from({ length: 10 }, a)
    expect(Array.from({ length: 10 }, b)).toEqual(xs)
    expect(Array.from({ length: 10 }, c)).not.toEqual(xs)
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true)
    expect(seedFrom('hello')).toBe(seedFrom('hello'))
  })
})

describe('generateRows', () => {
  const schema = FIELD_TYPES.map((t) => f(t.type, t.type, t.defaults ?? {}))

  it('produces identical output for the same seed', () => {
    const a = serialize(schema, generateRows(schema, 200, 1234), 'json')
    const b = serialize(schema, generateRows(schema, 200, 1234), 'json')
    const c = serialize(schema, generateRows(schema, 200, 999), 'json')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('every type produces a value of the right shape', () => {
    const rows = generateRows(schema, 50, 7)
    const names = columnNames(schema)
    for (const row of rows) {
      const o = Object.fromEntries(names.map((n, i) => [n, row[i]]))
      expect(o.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(o.email).toMatch(/^[a-z]+\.[a-z]+\d*@/)
      expect(o.ipv4).toMatch(/^(\d{1,3}\.){3}\d{1,3}$/)
      expect(o.mac).toMatch(/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)
      expect(o.hexColor).toMatch(/^#[0-9a-f]{6}$/)
      expect(o.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(String(o.date) >= '2020-01-01' && String(o.date) <= '2026-12-31').toBe(true)
      expect(o.time).toMatch(/^\d{2}:\d{2}:\d{2}$/)
      expect(typeof o.boolean).toBe('boolean')
      expect(['red', 'green', 'blue']).toContain(o.enum)
      expect(Number(o.integer)).toBeGreaterThanOrEqual(0)
      expect(Number(o.integer)).toBeLessThanOrEqual(1000)
      expect(Math.abs(Number(o.latitude))).toBeLessThanOrEqual(90)
      expect(luhnValid(String(o.creditCard))).toBe(true)
    }
    expect(rows.map((r) => r[names.indexOf('sequence')])).toEqual(Array.from({ length: 50 }, (_, i) => i + 1))
  })

  it('applies null percentage without shifting other columns', () => {
    const s1 = [f('firstName', 'a'), f('integer', 'b', { min: 0, max: 9 }, 100)]
    const rows = generateRows(s1, 20, 5)
    expect(rows.every((r) => r[1] === null)).toBe(true)
    const s2 = [f('firstName', 'a'), f('integer', 'b', { min: 0, max: 9 }, 0)]
    // The first column draws the same values regardless of nulls in column 2 within the first row.
    expect(generateRows(s2, 1, 5)[0][0]).toBe(rows[0][0])
  })

  it('generates 100k rows quickly', () => {
    const t = performance.now()
    const rows = generateRows([f('uuid'), f('fullName'), f('email'), f('integer', 'n', { min: 1, max: 9 })], 100_000, 1)
    expect(rows).toHaveLength(100_000)
    expect(performance.now() - t).toBeLessThan(3000)
  })
})

describe('luhn', () => {
  it('computes check digits for known numbers', () => {
    expect(luhnCheckDigit('7992739871')).toBe(3)
    expect(luhnValid('4242 4242 4242 4242')).toBe(true)
    expect(luhnValid('378282246310005')).toBe(true)
    expect(luhnValid('4242424242424241')).toBe(false)
    expect(luhnValid('abc')).toBe(false)
  })
})

describe('serialize', () => {
  const schema = [f('sequence', 'id', { start: 1 }), f('enum', 'name', { values: `O'Brien, "Quoted", a,b` }), f('boolean', 'ok')]
  const rows: (string | number | boolean | null)[][] = [
    [1, "O'Brien", true],
    [2, 'say "hi", ok', null],
  ]
  it('writes CSV with quoting', () => {
    expect(serialize(schema, rows, 'csv')).toBe('id,name,ok\r\n1,O\'Brien,true\r\n2,"say ""hi"", ok",')
    expect(csvCell(' lead')).toBe('" lead"')
  })
  it('writes SQL inserts with escaped strings and NULL', () => {
    expect(serialize(schema, rows, 'sql', 'people')).toBe(`INSERT INTO "people" ("id", "name", "ok") VALUES\n  (1, 'O''Brien', TRUE),\n  (2, 'say "hi", ok', NULL);`)
    expect(sqlValue(Number.NaN)).toBe('NULL')
  })
  it('writes JSON and NDJSON', () => {
    expect(JSON.parse(serialize(schema, rows, 'json'))).toEqual([
      { id: 1, name: "O'Brien", ok: true },
      { id: 2, name: 'say "hi", ok', ok: null },
    ])
    expect(serialize(schema, rows, 'ndjson').split('\n')).toHaveLength(2)
  })
  it('de-duplicates and defaults column names', () => {
    expect(columnNames([f('city', 'x'), f('city', 'x'), f('city', ' ')])).toEqual(['x', 'x_2', 'field_3'])
  })
})
