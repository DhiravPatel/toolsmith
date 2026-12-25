import { describe, expect, it } from 'vitest'
import { shellWords } from '@/lib/shell'
import { CURL_TARGETS, generateCode, parseCurl } from './curl'
import { MIME_TYPES, searchStatus, STATUS_CODES } from './http'
import { toJsx } from './jsx'

describe('shellWords', () => {
  it('follows bash quoting', () => {
    expect(shellWords(`a 'b c' "d \\"e\\" \\n" f\\ g h'i'"j" '' $'x\\ty\\'z' # end`)).toEqual(['a', 'b c', 'd "e" \\n', 'f g', 'hij', '', "x\ty'z"])
    expect(shellWords('a \\\n  b')).toEqual(['a', 'b'])
    expect(() => shellWords("a 'b")).toThrow(/never closed/)
  })
})

describe('curl', () => {
  it('reads a browser "Copy as cURL"', () => {
    const r = parseCurl(`curl 'https://api.example.com/v1/users?x=1' \\
  -H 'accept: application/json' -H 'content-type: application/json' -b 'sid=abc' \\
  --data-raw '{"name":"Ada\\u0027s","tags":[]}' --compressed`)
    expect(r).toMatchObject({ method: 'POST', url: 'https://api.example.com/v1/users?x=1', body: '{"name":"Ada\\u0027s","tags":[]}', warnings: [] })
    expect(r.headers).toContainEqual(['Cookie', 'sid=abc'])
  })
  it('follows curl rules', () => {
    expect(parseCurl('curl -XPUT -d a=1 -d b=2 example.com')).toMatchObject({ method: 'PUT', url: 'http://example.com', body: 'a=1&b=2' })
    expect(parseCurl('curl -G -d q=1 --data-urlencode "s=a b" http://x.io/?z=1')).toMatchObject({ method: 'GET', url: 'http://x.io/?z=1&q=1&s=a%20b', body: null })
    expect(parseCurl('curl -sSLk https://x.io')).toMatchObject({ method: 'GET', follow: true, insecure: true, warnings: [] })
    expect(parseCurl('curl -I https://x.io').method).toBe('HEAD')
    expect(parseCurl(`curl --json '{"a":1}' https://x.io`).headers).toEqual([['Content-Type', 'application/json'], ['Accept', 'application/json']])
    expect(parseCurl('curl -F file=@a.png -F n=1 https://x.io').form).toEqual([{ name: 'file', value: 'a.png', file: true }, { name: 'n', value: '1', file: false }])
  })
  it.each([['wget x', /start with/], ['curl', /no URL/], ['curl -H', /needs a value/]])('explains %s', (s, e) => expect(() => parseCurl(s)).toThrow(e))

  const code = (cmd: string, t: Parameters<typeof generateCode>[1]) => generateCode(parseCurl(cmd), t)
  it('writes fetch that sends the same request', async () => {
    const src = code(`curl -u me:pw -H 'X-A: it'\\''s "q" \${x}' --json '{"n":1,"s":"a\\nb"}' https://x.io/p`, 'fetch')
    let got: [string, RequestInit] | null = null
    const fetchMock = (u: string, o: RequestInit) => ((got = [u, o]), Promise.resolve({ ok: true, text: () => '' }))
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
    await new AsyncFunction('fetch', src)(fetchMock)
    const [url, init] = got as unknown as [string, RequestInit]
    expect(url).toBe('https://x.io/p')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ 'X-A': 'it\'s "q" ${x}', Authorization: `Basic ${btoa('me:pw')}` })
    expect(JSON.parse(init.body as string)).toEqual({ n: 1, s: 'a\nb' })
  })
  it('writes every target', () => {
    for (const { value } of CURL_TARGETS) expect(code('curl -d a=1 https://x.io', value)).toContain('https://x.io')
    expect(code(`curl --json '{"a":true,"b":null}' https://x.io`, 'python')).toMatch(/"a": True[\s\S]*"b": None[\s\S]*json=payload/)
    expect(code(`curl --json '{"id":12345678901234567890}' https://x.io`, 'fetch')).toContain('12345678901234567890')
  })
})

describe('jsx', () => {
  const cases: [string, string][] = [
    ['<div class="a" tabindex="0"><input disabled type="text"><br></div>', '<div className="a" tabIndex={0}><input disabled type="text" /><br /></div>\n'],
    ['<p style="margin-top: 4px; --x: 1; background: url(a;b)">x</p>', "<p style={{ marginTop: '4px', '--x': '1', background: 'url(a;b)' }}>x</p>\n"],
    ['<svg viewBox="0 0 1 1" stroke-width="2" xlink:href="#a"/>', '<svg viewBox="0 0 1 1" strokeWidth="2" xlinkHref="#a" />\n'],
    ['<b data-foo-bar="1" aria-label="x">{a}</b><!-- c -->', "<b data-foo-bar=\"1\" aria-label=\"x\">{'{'}a{'}'}</b>\n"],
    ['<label for="x">a</label><i></i>', '<>\n  <label htmlFor="x">a</label><i></i>\n</>\n'],
    ['', ''],
  ]
  it.each(cases)('%s', (html, jsx) => expect(toJsx(html)).toBe(jsx))
  it('wraps a component', () => expect(toJsx('<svg width="1"/>', { component: 'Icon', spreadProps: true })).toBe('export function Icon(props) {\n  return (\n    <svg width="1" {...props} />\n  )\n}\n'))
})

describe('http reference', () => {
  it('has unique, ordered codes', () => expect(STATUS_CODES.map((s) => s.code)).toEqual([...new Set(STATUS_CODES.map((s) => s.code))].sort((a, b) => a - b)))
  it('searches by number, class and words', () => {
    expect(searchStatus('404')[0].name).toBe('Not Found')
    expect(searchStatus('5xx').every((s) => s.code >= 500)).toBe(true)
    expect(searchStatus('teapot').length + searchStatus('gateway').length).toBeGreaterThan(1)
    expect(new Set(MIME_TYPES.map((m) => m[1])).size).toBe(MIME_TYPES.length)
  })
})
