import { describe, expect, it } from 'vitest'
import type { Table } from '@/lib/data/types'
import { crc32, createZip, uniqueEntryNames } from './zip'
import { serializeText, DEFAULT_CONVERT } from './convert'

const enc = new TextEncoder()

describe('crc32', () => {
  it('matches known values', () => {
    expect(crc32(enc.encode(''))).toBe(0)
    expect(crc32(enc.encode('a'))).toBe(0xe8b7be43)
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(enc.encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339)
  })
  it('supports incremental computation via seed', () => {
    const whole = crc32(enc.encode('hello world'))
    expect(crc32(enc.encode(' world'), crc32(enc.encode('hello')))).toBe(whole)
  })
})

/** Tiny reader that walks the archive via the central directory. */
function readZip(buf: Uint8Array) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const eocd = buf.length - 22
  expect(v.getUint32(eocd, true)).toBe(0x06054b50)
  const count = v.getUint16(eocd + 10, true)
  const cdSize = v.getUint32(eocd + 12, true)
  const cdOffset = v.getUint32(eocd + 16, true)
  expect(cdOffset + cdSize).toBe(eocd)
  const dec = new TextDecoder()
  const files: { name: string; data: string; crc: number; flags: number; method: number }[] = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50)
    const flags = v.getUint16(p + 8, true)
    const method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true)
    const size = v.getUint32(p + 20, true)
    expect(v.getUint32(p + 24, true)).toBe(size)
    const nameLen = v.getUint16(p + 28, true)
    const extraLen = v.getUint16(p + 30, true)
    const commentLen = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen))
    // Local header must agree with the central directory.
    expect(v.getUint32(local, true)).toBe(0x04034b50)
    expect(v.getUint32(local + 14, true)).toBe(crc)
    expect(v.getUint32(local + 18, true)).toBe(size)
    const lName = v.getUint16(local + 26, true)
    const lExtra = v.getUint16(local + 28, true)
    expect(dec.decode(buf.subarray(local + 30, local + 30 + lName))).toBe(name)
    const start = local + 30 + lName + lExtra
    const bytes = buf.subarray(start, start + size)
    expect(crc32(bytes)).toBe(crc)
    files.push({ name, data: dec.decode(bytes), crc, flags, method })
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

describe('createZip', () => {
  it('writes a valid STORE archive', () => {
    const zip = createZip([
      { name: 'hello.txt', data: 'Hello, world!' },
      { name: 'data/numbers.csv', data: enc.encode('a,b\n1,2\n') },
      { name: 'empty.txt', data: '' },
    ])
    const files = readZip(zip)
    expect(files.map((f) => f.name)).toEqual(['hello.txt', 'data/numbers.csv', 'empty.txt'])
    expect(files[0].data).toBe('Hello, world!')
    expect(files[1].data).toBe('a,b\n1,2\n')
    expect(files[0].crc).toBe(crc32(enc.encode('Hello, world!')))
    expect(files.every((f) => f.method === 0 && f.flags === 0x0800)).toBe(true)
  })

  it('encodes UTF-8 names and contents', () => {
    const files = readZip(createZip([{ name: 'données – 日本.csv', data: 'é,ü\n' }]))
    expect(files[0].name).toBe('données – 日本.csv')
    expect(files[0].data).toBe('é,ü\n')
  })

  it('handles an empty archive', () => {
    const zip = createZip([])
    expect(zip.length).toBe(22)
    expect(readZip(zip)).toEqual([])
  })

  it('writes DOS timestamps', () => {
    const zip = createZip([{ name: 'a', data: 'x', date: new Date(2024, 2, 5, 13, 45, 30) }])
    const v = new DataView(zip.buffer)
    const time = v.getUint16(10, true)
    const date = v.getUint16(12, true)
    expect([time >> 11, (time >> 5) & 63, (time & 31) * 2]).toEqual([13, 45, 30])
    expect([(date >> 9) + 1980, (date >> 5) & 15, date & 31]).toEqual([2024, 3, 5])
  })

  it('deduplicates entry names', () => {
    expect(uniqueEntryNames(['a.csv', 'A.csv', 'a.csv', '/b', 'b'])).toEqual(['a.csv', 'A (2).csv', 'a (3).csv', 'b', 'b (2)'])
    expect(readZip(createZip([{ name: 'x.txt', data: '1' }, { name: 'x.txt', data: '2' }])).map((f) => f.name)).toEqual(['x.txt', 'x (2).txt'])
  })
})

describe('serializeText', () => {
  const t: Table = { name: 't', columns: ['a', 'b'], rows: [[1, 'x;y'], [null, true]] }
  it('writes CSV with delimiter and optional BOM', () => {
    expect(serializeText(t, 'csv', { ...DEFAULT_CONVERT, bom: false })).toBe('a,b\r\n1,x;y\r\n,true')
    expect(serializeText(t, 'csv', { ...DEFAULT_CONVERT, delimiter: ';', bom: false })).toBe('a;b\r\n1;"x;y"\r\n;true')
    expect(serializeText(t, 'csv', DEFAULT_CONVERT).charCodeAt(0)).toBe(0xfeff)
    expect(serializeText(t, 'tsv', { ...DEFAULT_CONVERT, bom: false })).toBe('a\tb\r\n1\tx;y\r\n\ttrue')
  })
  it('writes JSON objects or arrays, pretty or compact', () => {
    expect(serializeText(t, 'json', { ...DEFAULT_CONVERT, pretty: false })).toBe('[{"a":1,"b":"x;y"},{"a":null,"b":true}]')
    expect(serializeText(t, 'json', { ...DEFAULT_CONVERT, pretty: false, arrays: true })).toBe('[["a","b"],[1,"x;y"],[null,true]]')
    expect(serializeText(t, 'json', DEFAULT_CONVERT)).toContain('\n  {')
    expect(serializeText(t, 'ndjson', DEFAULT_CONVERT)).toBe('{"a":1,"b":"x;y"}\n{"a":null,"b":true}')
  })
})
