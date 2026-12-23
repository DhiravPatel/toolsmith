import { describe, expect, it } from 'vitest'
import { buildQuery, isTrackingParam, parseQuery, parseUrl, processLines, urlDecode, urlEncode, UrlCodecError, withParams } from './url'

describe('urlEncode', () => {
  const s = "a b&c=d/é?#!'()*~😀"
  it('component', () => expect(urlEncode(s, 'component')).toBe(encodeURIComponent(s)))
  it('full URI keeps reserved chars', () => expect(urlEncode('https://x.com/a b?q=1&r=é#h', 'uri')).toBe('https://x.com/a%20b?q=1&r=%C3%A9#h'))
  it('form matches URLSearchParams', () => {
    expect(urlEncode(s, 'form')).toBe(new URLSearchParams({ k: s }).toString().slice(2))
    expect(urlEncode('a b', 'form')).toBe('a+b')
  })
  it('rejects lone surrogates clearly', () => expect(() => urlEncode('ok\ud800', 'component')).toThrow(/position 3/))
})

describe('urlDecode', () => {
  it('round-trips each mode', () => {
    const s = 'héllo wörld & 日本 + 😀 = 100%'
    for (const mode of ['component', 'form'] as const) expect(urlDecode(urlEncode(s, mode), mode)).toBe(s)
  })
  it('form decodes + as space; component keeps it', () => {
    expect(urlDecode('a+b%2B', 'form')).toBe('a b+')
    expect(urlDecode('a+b', 'component')).toBe('a+b')
  })
  it('full URI leaves reserved escapes intact', () => {
    expect(urlDecode('a%2Fb%20c%3F', 'uri')).toBe('a%2Fb c%3F')
  })
  it('points at malformed % sequences', () => {
    try {
      urlDecode('abc%2Gdef', 'component')
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(UrlCodecError)
      expect((e as UrlCodecError).index).toBe(3)
      expect((e as UrlCodecError).message).toContain('"%2G"')
    }
    expect(() => urlDecode('100%', 'component')).toThrow(/position 4/)
  })
  it('reports invalid and incomplete UTF-8', () => {
    expect(() => urlDecode('%FF', 'component')).toThrow(/can't start a character/)
    expect(() => urlDecode('x%E6%97', 'component')).toThrow(/Incomplete UTF-8 sequence "%E6%97"/)
    expect(() => urlDecode('%C3%28', 'component')).toThrow(/Invalid UTF-8 sequence/)
  })
  it('processes line by line with line numbers in errors', () => {
    expect(processLines('a%20b\nc%20d', (l) => urlDecode(l, 'component'))).toBe('a b\nc d')
    expect(processLines('a b\r\nc', (l) => urlEncode(l, 'component'))).toBe('a%20b\r\nc')
    expect(() => processLines('ok\nbad%zz', (l) => urlDecode(l, 'component'))).toThrow(/^Line 2:/)
  })
})

describe('parseUrl', () => {
  it('splits all parts', () => {
    const r = parseUrl('https://user:p%40ss@example.com:8080/a/b%20c/?q=1&q=2&x=%C3%A9#frag')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const u = r.url
    expect(u.protocol).toBe('https:')
    expect(u.username).toBe('user')
    expect(u.password).toBe('p@ss')
    expect(u.hostname).toBe('example.com')
    expect(u.port).toBe('8080')
    expect(u.defaultPort).toBe('443')
    expect(u.segments).toEqual(['a', 'b c'])
    expect(u.hash).toBe('#frag')
    expect(u.origin).toBe('https://example.com:8080')
    expect(u.params).toEqual([
      { key: 'q', value: '1' },
      { key: 'q', value: '2' },
      { key: 'x', value: 'é' },
    ])
  })
  it('suggests https:// for scheme-less input', () => {
    const r = parseUrl('example.com/path?a=1')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.suggestion).toBe('https://example.com/path?a=1')
  })
  it('explains other failures', () => {
    expect(parseUrl('').ok).toBe(false)
    const r = parseUrl('http://exa mple.com')
    expect(!r.ok && r.error).toMatch(/spaces/)
  })
})

describe('query editing', () => {
  it('parses and rebuilds with duplicates and empty values', () => {
    const params = parseQuery('?a=1&a=2&b&c=x+y&=')
    expect(params).toEqual([
      { key: 'a', value: '1' },
      { key: 'a', value: '2' },
      { key: 'b', value: '' },
      { key: 'c', value: 'x y' },
      { key: '', value: '' },
    ])
    expect(parseQuery(buildQuery(params))).toEqual(params)
  })
  it('keeps the hash and path when rebuilding', () => {
    expect(withParams('https://x.com/p?old=1#top', [{ key: 'q', value: 'a b&c' }])).toBe('https://x.com/p?q=a%20b%26c#top')
    expect(withParams('https://x.com/p?old=1#top', [])).toBe('https://x.com/p#top')
  })
  it('recognises tracking params', () => {
    expect(isTrackingParam('utm_source')).toBe(true)
    expect(isTrackingParam('UTM_Campaign')).toBe(true)
    expect(isTrackingParam('fbclid')).toBe(true)
    expect(isTrackingParam('gclid')).toBe(true)
    expect(isTrackingParam('page')).toBe(false)
  })
})
