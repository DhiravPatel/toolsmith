import { describe, expect, it } from 'vitest'
import { jsonStats, parseJson, repairJson, sortKeysDeep, stringify } from './lib'

describe('parseJson', () => {
  it('parses valid JSON', () => {
    expect(parseJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } })
  })
  it('reports line and column for errors', () => {
    const r = parseJson('{\n  "a": 1,\n  "b": }')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error.line).toBe(3)
      expect(r.error.column).toBeGreaterThan(0)
    }
  })
  it('explains unexpected end of input', () => {
    const r = parseJson('{"a": [1, 2')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.message.length).toBeGreaterThan(0)
  })
})

describe('sortKeysDeep', () => {
  it('sorts nested keys but keeps array order', () => {
    const v = sortKeysDeep({ b: 1, a: { d: [3, 1], c: 2 } })
    expect(JSON.stringify(v)).toBe('{"a":{"c":2,"d":[3,1]},"b":1}')
  })
})

describe('stringify', () => {
  it('supports tabs, spaces and minify', () => {
    expect(stringify({ a: 1 }, 'tab')).toBe('{\n\t"a": 1\n}')
    expect(stringify({ a: 1 }, 4)).toBe('{\n    "a": 1\n}')
    expect(stringify({ a: [1, 2] }, 0)).toBe('{"a":[1,2]}')
  })
})

describe('jsonStats', () => {
  it('counts structure', () => {
    expect(jsonStats({ a: [1, { b: null }], c: 'x' })).toEqual({ objects: 2, arrays: 1, keys: 3, values: 3, depth: 3 })
  })
})

describe('repairJson', () => {
  const fix = (s: string) => JSON.parse(repairJson(s))
  it('removes comments and trailing commas', () => {
    expect(fix('{ // c\n "a": 1, /* x */ "b": [1,2,], }')).toEqual({ a: 1, b: [1, 2] })
  })
  it('quotes keys and converts single quotes', () => {
    expect(fix("{a: 'it\\'s', b_c: \"q\"}")).toEqual({ a: "it's", b_c: 'q' })
  })
  it('converts Python literals', () => {
    expect(fix("{'x': True, 'y': None, 'z': False}")).toEqual({ x: true, y: null, z: false })
  })
  it('does not touch string contents', () => {
    expect(fix('{"url": "http://a.b/c,}"}')).toEqual({ url: 'http://a.b/c,}' })
  })
})

describe('locateJsonError', () => {
  it('finds error offsets', async () => {
    const { locateJsonError } = await import('./lib')
    expect(locateJsonError('{"a":1}')).toBeNull()
    expect(locateJsonError('{"a":}')).toBe(5)
    expect(locateJsonError('[1,2')).toBe(4)
    expect(locateJsonError('{"a":1} x')).toBe(8)
    expect(locateJsonError('"\\q"')).toBe(2)
  })
})
