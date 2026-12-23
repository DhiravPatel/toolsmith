import { describe, expect, it } from 'vitest'
import { createUlid, createUuidV7, decodeUlidTime, encodeUlidTime, encodeUuidV7, formatIds, generateIds, inspectId, nanoid, uuidV4 } from './ids'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

describe('uuid v4', () => {
  it('has version 4 and RFC variant', () => {
    for (let i = 0; i < 200; i++) {
      const u = uuidV4()
      expect(u).toMatch(UUID_RE)
      expect(u[14]).toBe('4')
      expect('89ab').toContain(u[19])
    }
  })
})

describe('uuid v7', () => {
  const T = Date.UTC(2026, 2, 14, 9, 26, 53, 123)

  it('encodes the ms timestamp in the first 48 bits with version 7 and RFC variant', () => {
    const u = createUuidV7(() => T)()
    expect(u).toMatch(UUID_RE)
    expect(parseInt(u.replace(/-/g, '').slice(0, 12), 16)).toBe(T)
    expect(u[14]).toBe('7')
    expect('89ab').toContain(u[19])
  })

  it('lays out rand_a and rand_b from the counter', () => {
    const u = encodeUuidV7(0, (0xabcn << 62n) | 0x3fffffffffffffffn)
    expect(u).toBe('00000000-0000-7abc-bfff-ffffffffffff')
  })

  it('is strictly increasing within the same millisecond and when the clock goes back', () => {
    let t = T
    const next = createUuidV7(() => t)
    const ids: string[] = []
    for (let i = 0; i < 500; i++) {
      if (i === 250) t = T - 5000
      ids.push(next())
    }
    for (let i = 1; i < ids.length; i++) expect(ids[i] > ids[i - 1]).toBe(true)
  })

  it('round-trips through the inspector', () => {
    const r = inspectId(createUuidV7(() => T)())
    expect(r.ok && r.info.version).toBe(7)
    expect(r.ok && r.info.timestamp?.getTime()).toBe(T)
  })
})

describe('ulid', () => {
  const T = 1_469_918_176_385
  it('encodes time as 10 Crockford chars', () => {
    expect(encodeUlidTime(T)).toBe('01ARYZ6S41')
    expect(decodeUlidTime('01ARYZ6S41TSV4RRFFQ69G5FAV')).toBe(T)
    expect(encodeUlidTime(0)).toBe('0000000000')
    expect(() => encodeUlidTime(2 ** 48)).toThrow()
  })

  it('generates 26-char ULIDs that are monotonic within a millisecond', () => {
    const next = createUlid(true, () => T)
    const ids = Array.from({ length: 300 }, next)
    for (const id of ids) {
      expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
      expect(id.startsWith('01ARYZ6S41')).toBe(true)
    }
    for (let i = 1; i < ids.length; i++) expect(ids[i] > ids[i - 1]).toBe(true)
  })

  it('decodes the timestamp in the inspector, tolerating lowercase and I/L/O', () => {
    const r = inspectId('01aryz6s41tsv4rrffq69g5fav')
    expect(r.ok && r.info.type).toBe('ULID')
    expect(r.ok && r.info.timestamp?.getTime()).toBe(T)
    expect(inspectId('81ARYZ6S41TSV4RRFFQ69G5FAV').ok).toBe(false)
  })
})

describe('inspector', () => {
  it('decodes v1 and v6 timestamps', () => {
    // RFC 9562 Appendix A test vectors: 2022-02-22T19:22:22Z.
    const v1 = inspectId('C232AB00-9414-11EC-B3C8-9F6BDECED846')
    const v6 = inspectId('1EC9414C-232A-6B00-B3C8-9F6BDECED846')
    const want = Date.UTC(2022, 1, 22, 19, 22, 22)
    expect(v1.ok && v1.info.version).toBe(1)
    expect(v1.ok && v1.info.timestamp?.getTime()).toBe(want)
    expect(v6.ok && v6.info.version).toBe(6)
    expect(v6.ok && v6.info.timestamp?.getTime()).toBe(want)
  })

  it('decodes the RFC 9562 v7 test vector', () => {
    const r = inspectId('017F22E2-79B0-7CC3-98C4-DC0C0C07398F')
    expect(r.ok && r.info.timestamp?.toISOString()).toBe('2022-02-22T19:22:22.000Z')
    expect(r.ok && r.info.variant).toMatch(/RFC/)
  })

  it('accepts braces, urn prefix and no hyphens; detects nil/max', () => {
    expect(inspectId('{f81d4fae-7dec-11d0-a765-00a0c91e6bf6}').ok).toBe(true)
    expect(inspectId('urn:uuid:f81d4fae7dec11d0a76500a0c91e6bf6').ok).toBe(true)
    const nil = inspectId('00000000-0000-0000-0000-000000000000')
    expect(nil.ok && nil.info.versionName).toBe('Nil UUID')
    const max = inspectId('FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF')
    expect(max.ok && max.info.versionName).toBe('Max UUID')
  })

  it('explains invalid input', () => {
    const r = inspectId('abc123')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/32/)
    expect(inspectId('').ok).toBe(false)
  })
})

describe('nanoid + formatting', () => {
  it('respects length and alphabet', () => {
    const id = nanoid(30, 'ab')
    expect(id).toHaveLength(30)
    expect(id).toMatch(/^[ab]+$/)
    expect(() => nanoid(5, 'aaa')).toThrow()
  })

  it('clamps count to 1..1000', () => {
    const base = { kind: 'uuid4' as const, monotonic: true, nanoLength: 21, nanoAlphabet: 'abc' }
    expect(generateIds({ ...base, count: 5000 })).toHaveLength(1000)
    expect(generateIds({ ...base, count: 0 })).toHaveLength(1)
  })

  it('formats as JSON, SQL and braces/uppercase without hyphens', () => {
    const ids = ['f81d4fae-7dec-11d0-a765-00a0c91e6bf6']
    const base = { uppercase: false, hyphens: true, braces: false, quote: 'none' as const }
    expect(JSON.parse(formatIds(ids, 'uuid4', { ...base, layout: 'json' }))).toEqual(ids)
    expect(formatIds(ids, 'uuid4', { ...base, layout: 'sql' })).toBe("(\n  'f81d4fae-7dec-11d0-a765-00a0c91e6bf6'\n)")
    expect(formatIds(ids, 'uuid4', { ...base, uppercase: true, hyphens: false, braces: true, quote: 'double', layout: 'lines' })).toBe('"{F81D4FAE7DEC11D0A76500A0C91E6BF6}"')
  })
})
