import { describe, expect, it } from 'vitest'
import { base64ToBytes, bytesToBase64, decodeBinary, decodeText, detectMime, encodeText, parseDataUrl, toDataUrl, wrapLines } from './base64Lib'

const node = (s: string) => Buffer.from(s, 'utf8').toString('base64')

describe('base64 text', () => {
  const samples = ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', 'héllo wörld', '日本語テキスト', '😀🚀 emoji 👩‍💻', 'line1\nline2\r\n\ttab', '\u0000\u00ff']
  it.each(samples)('matches Node for %j', (s) => {
    expect(encodeText(s)).toBe(node(s))
  })
  it.each(samples)('round-trips %j', (s) => {
    const r = decodeText(encodeText(s))
    expect(r.ok && r.text).toBe(s)
  })
  it('handles RFC 4648 vectors', () => {
    expect(encodeText('foobar')).toBe('Zm9vYmFy')
    expect(encodeText('fooba')).toBe('Zm9vYmE=')
    expect(encodeText('foob')).toBe('Zm9vYg==')
  })
  it('url-safe uses - _ and drops padding', () => {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xbf, 0xfe])
    expect(bytesToBase64(bytes)).toBe('+/+//g==')
    expect(bytesToBase64(bytes, { urlSafe: true })).toBe('-_-__g')
  })
  it('wraps at 76 characters', () => {
    const out = encodeText('x'.repeat(200), { wrap: true })
    const lines = out.split('\n')
    expect(lines[0]).toHaveLength(76)
    expect(lines.every((l) => l.length <= 76)).toBe(true)
    expect(wrapLines('abc', 76)).toBe('abc')
  })
  it('encodes large input in chunks identically', () => {
    const bytes = new Uint8Array(100_001).map((_, i) => (i * 31) & 255)
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'))
  })
})

describe('base64 decode auto-detect', () => {
  it('detects url-safe and missing padding', () => {
    const r = base64ToBytes('-_-__g')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.variant).toBe('url-safe')
      expect(r.missingPadding).toBe(true)
      expect([...r.bytes]).toEqual([0xfb, 0xff, 0xbf, 0xfe])
    }
  })
  it('ignores whitespace and newlines', () => {
    const r = decodeText('Zm9v\nYmFy\r\n  ')
    expect(r.ok && r.text).toBe('foobar')
  })
  it('accepts unpadded standard input', () => {
    const r = decodeText('Zm9vYg')
    expect(r.ok && r.text).toBe('foob')
  })
  it('reports invalid characters with position', () => {
    const r = base64ToBytes('Zm9v*mFy')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain('"*"')
      expect(r.index).toBe(4)
    }
  })
  it('rejects bad length, mixed alphabets and data after padding', () => {
    expect(base64ToBytes('Zm9vY').ok).toBe(false)
    expect(base64ToBytes('ab+_').ok).toBe(false)
    expect(base64ToBytes('Zg==Zg').ok).toBe(false)
    expect(base64ToBytes('Zg=').ok).toBe(false)
  })
  it('flags binary output as non-UTF-8', () => {
    const r = decodeText(bytesToBase64(Uint8Array.from([0xff, 0xfe, 0x00, 0x80])))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.binary?.length).toBe(4)
  })
})

describe('magic bytes & data URLs', () => {
  const sig = (...b: number[]) => Uint8Array.from([...b, 0, 0, 0, 0, 0, 0, 0, 0])
  it('detects common formats', () => {
    expect(detectMime(sig(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe('image/png')
    expect(detectMime(sig(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe('image/jpeg')
    expect(detectMime(new TextEncoder().encode('GIF89a......'))?.mime).toBe('image/gif')
    expect(detectMime(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))?.mime).toBe('image/webp')
    expect(detectMime(new TextEncoder().encode('%PDF-1.7'))?.mime).toBe('application/pdf')
    expect(detectMime(sig(0x50, 0x4b, 0x03, 0x04))?.mime).toBe('application/zip')
    expect(detectMime(new TextEncoder().encode('hello'))).toBeNull()
    expect(detectMime(new Uint8Array())).toBeNull()
  })
  it('parses data URLs', () => {
    expect(parseDataUrl('data:image/png;base64,iVBO')).toEqual({ mime: 'image/png', params: [], base64: true, data: 'iVBO' })
    expect(parseDataUrl('data:,Hello%20World')).toEqual({ mime: 'text/plain', params: [], base64: false, data: 'Hello%20World' })
    expect(parseDataUrl('data:text/plain;charset=utf-8;base64,SGk=')?.params).toEqual(['charset=utf-8'])
    expect(parseDataUrl('SGVsbG8=')).toBeNull()
  })
  it('decodes files from raw base64 using magic bytes', () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
    const r = decodeBinary(bytesToBase64(png))
    expect(r.ok && r.mime).toBe('image/png')
    expect(r.ok && r.ext).toBe('png')
    expect(r.ok && r.source).toBe('magic')
  })
  it('uses the MIME from a data URL', () => {
    const r = decodeBinary(toDataUrl(new TextEncoder().encode('<svg/>'), 'image/svg+xml'))
    expect(r.ok && r.mime).toBe('image/svg+xml')
    expect(r.ok && r.ext).toBe('svg')
    expect(r.ok && r.source).toBe('data-url')
  })
  it('decodes percent-encoded data URLs', () => {
    const r = decodeBinary('data:text/plain,Hello%20W%C3%B6rld')
    expect(r.ok && new TextDecoder().decode(r.bytes)).toBe('Hello Wörld')
  })
  it('classifies text and unknown binaries', () => {
    expect(decodeBinary(encodeText('just text')).ok && (decodeBinary(encodeText('just text')) as { mime: string }).mime).toBe('text/plain')
    const r = decodeBinary(bytesToBase64(Uint8Array.from([0xff, 0x00, 0xfe, 0x81])))
    expect(r.ok && r.mime).toBe('application/octet-stream')
  })
})
