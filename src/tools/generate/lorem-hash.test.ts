import { describe, expect, it } from 'vitest'
import { generateLorem, loremBlocks, LOREM_START } from './lorem'
import { bytesToHex, digest, digestAll, encodeDigest, findMatches, guessAlgo, hashFile, parseKey, utf8 } from './hash'

describe('lorem', () => {
  it('starts with the classic opening when asked', () => {
    expect(generateLorem({ unit: 'paragraphs', count: 2, startWithLorem: true, format: 'text' }).startsWith(`${LOREM_START}.`)).toBe(true)
    expect(generateLorem({ unit: 'words', count: 3, startWithLorem: true, format: 'text' })).toBe('Lorem ipsum dolor')
  })
  it('produces the requested counts and formats', () => {
    expect(loremBlocks({ unit: 'paragraphs', count: 4, startWithLorem: false, format: 'text' })).toHaveLength(4)
    expect(generateLorem({ unit: 'words', count: 25, startWithLorem: false, format: 'text' }).split(' ')).toHaveLength(25)
    const html = generateLorem({ unit: 'list', count: 3, startWithLorem: false, format: 'html' })
    expect(html.match(/<li>/g)).toHaveLength(3)
    expect(html.startsWith('<ul>')).toBe(true)
    expect(generateLorem({ unit: 'list', count: 2, startWithLorem: false, format: 'markdown' })).toMatch(/^- .+\n- .+$/)
    expect(generateLorem({ unit: 'paragraphs', count: 2, startWithLorem: false, format: 'html' }).match(/<p>/g)).toHaveLength(2)
  })
  it('makes sentences of sensible length', () => {
    const sentences = generateLorem({ unit: 'sentences', count: 50, startWithLorem: false, format: 'text' }).split(/(?<=\.) /)
    expect(sentences).toHaveLength(50)
    for (const s of sentences) {
      const n = s.split(' ').length
      expect(n).toBeGreaterThanOrEqual(6)
      expect(n).toBeLessThanOrEqual(16)
      expect(s).toMatch(/^[A-Z].*\.$/)
    }
  })
})

describe('hash', () => {
  it('matches known digests', async () => {
    const d = await digestAll(utf8('abc'))
    expect(bytesToHex(d.MD5!)).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(bytesToHex(d['SHA-1']!)).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(bytesToHex(d['SHA-256']!)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('computes HMAC (RFC 2202 / 4231 vectors)', async () => {
    const key = utf8('Jefe')
    const msg = utf8('what do ya want for nothing?')
    expect(bytesToHex(await digest('MD5', msg, key))).toBe('750c783e6ab0b503eaa86e310a5db738')
    expect(bytesToHex(await digest('SHA-256', msg, key))).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')
  })
  it('encodes and compares case-insensitively', async () => {
    const d = await digestAll(utf8('abc'))
    expect(encodeDigest(d.MD5!, 'HEX')).toBe('900150983CD24FB0D6963F7D28E17F72')
    expect(encodeDigest(d.MD5!, 'base64')).toBe('kAFQmDzST7DWlj99KOF/cg==')
    expect(findMatches('  900150983CD24FB0D6963F7D28E17F72 ', d)).toEqual(['MD5'])
    expect(findMatches('sha256:BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD', d)).toEqual(['SHA-256'])
    expect(findMatches('kAFQmDzST7DWlj99KOF/cg==', d)).toEqual(['MD5'])
    expect(findMatches('deadbeef', d)).toEqual([])
    expect(guessAlgo('a'.repeat(64))).toBe('SHA-256')
  })
  it('hashes a blob in chunks with progress', async () => {
    const data = new Uint8Array(5 * 1024 * 1024 + 7).map((_, i) => i % 251)
    const progress: number[] = []
    const { digests, skippedSha } = await hashFile(new Blob([data]), { onProgress: (p) => progress.push(p.done) })
    const direct = await digestAll(data)
    expect(skippedSha).toBe(false)
    expect(bytesToHex(digests.MD5!)).toBe(bytesToHex(direct.MD5!))
    expect(bytesToHex(digests['SHA-512']!)).toBe(bytesToHex(direct['SHA-512']!))
    expect(progress.at(-1)).toBe(data.length)
  })
  it('parses keys as hex and base64', () => {
    expect([...parseKey('0a ff', 'hex')]).toEqual([10, 255])
    expect(() => parseKey('xyz', 'hex')).toThrow()
    expect([...parseKey('AQI=', 'base64')]).toEqual([1, 2])
  })
})
