import { describe, expect, it } from 'vitest'
import { ENTITY_COUNT, escapeHtml, unescapeHtml } from './entities'
import { bitLength, charView, formatBigInt, groupDigits, parseBigInt, twosComplement } from './numberBaseLib'
import { escapeString, unescapeString, type EscapeFormat } from './stringEscapeLib'

describe('HTML entities', () => {
  it('has a comprehensive table', () => expect(ENTITY_COUNT).toBeGreaterThanOrEqual(250))
  it('minimal escape', () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a> é`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt; é')
  })
  it('non-ASCII in each format', () => {
    expect(escapeHtml('é © 😀 ✓', 'non-ascii', 'named')).toBe('&eacute; &copy; &#128512; &check;')
    expect(escapeHtml('é😀<', 'non-ascii', 'decimal')).toBe('&#233;&#128512;&#60;')
    expect(escapeHtml('é😀<', 'non-ascii', 'hex')).toBe('&#xE9;&#x1F600;&#x3C;')
  })
  it('unescapes named, decimal and hex', () => {
    expect(unescapeHtml('&lt;p&gt; &amp;amp; &eacute;&#233;&#xE9;&#X1f600; &hellip; &nbsp;&euro;').text).toBe('<p> &amp; ééé😀 … \u00a0€')
  })
  it('handles legacy refs, unknown names and invalid code points', () => {
    expect(unescapeHtml('&copy2026 &amp &notit;').text).toBe('©2026 & &notit;')
    const r = unescapeHtml('&bogus; &#0; &#x110000; &#128;')
    expect(r.text).toBe('&bogus; \uFFFD \uFFFD €')
    expect(r.unknown).toEqual(['&bogus;'])
  })
  it('round-trips arbitrary text', () => {
    const s = `<script>alert("x & y")</script> ½ café ™ 日本 😀 'q'`
    for (const scope of ['minimal', 'non-ascii'] as const)
      for (const fmt of ['named', 'decimal', 'hex'] as const) expect(unescapeHtml(escapeHtml(s, scope, fmt)).text).toBe(s)
  })
})

describe('number base', () => {
  it('parses each base with prefixes and separators', () => {
    expect(parseBigInt('0xFF', 16)).toEqual({ ok: true, value: 255n })
    expect(parseBigInt('0b1111_0000', 2)).toEqual({ ok: true, value: 240n })
    expect(parseBigInt('0o777', 8)).toEqual({ ok: true, value: 511n })
    expect(parseBigInt('1 000 000', 10)).toEqual({ ok: true, value: 1_000_000n })
    expect(parseBigInt('0x10', 10)).toEqual({ ok: true, value: 16n })
    expect(parseBigInt('zz', 36)).toEqual({ ok: true, value: 1295n })
    expect(parseBigInt('-42', 10)).toEqual({ ok: true, value: -42n })
  })
  it('treats 0b as hex digits in the hex field', () => {
    expect(parseBigInt('0b1', 16)).toEqual({ ok: true, value: 0xb1n })
  })
  it('reports invalid digits', () => {
    const r = parseBigInt('12a', 10)
    expect(!r.ok && r.error).toMatch(/Invalid digit "a" for base 10/)
    expect(parseBigInt('102', 2).ok).toBe(false)
    expect(parseBigInt('', 10).ok).toBe(false)
    expect(parseBigInt('0x', 16).ok).toBe(false)
  })
  it('handles arbitrarily large values exactly', () => {
    const big = 2n ** 200n + 12345n
    for (const base of [2, 3, 7, 8, 10, 16, 32, 36]) {
      const r = parseBigInt(formatBigInt(big, base), base)
      expect(r.ok && r.value).toBe(big)
      const neg = parseBigInt(formatBigInt(-big, base), base)
      expect(neg.ok && neg.value).toBe(-big)
    }
    expect(formatBigInt(2n ** 64n, 10)).toBe('18446744073709551616')
  })
  it('bit length and grouping', () => {
    expect(bitLength(0n)).toBe(0)
    expect(bitLength(255n)).toBe(8)
    expect(bitLength(-256n)).toBe(9)
    expect(groupDigits('101101', 4)).toBe('0010 1101')
    expect(groupDigits('fff', 2)).toBe('0f ff')
  })
  it("two's complement", () => {
    const t = twosComplement(-1n, 8)
    expect(t).toMatchObject({ fits: true, unsigned: 255n, signed: -1n, binary: '1111 1111', hex: 'FF' })
    expect(twosComplement(200n, 8)).toMatchObject({ fits: true, signed: -56n })
    expect(twosComplement(256n, 8).fits).toBe(false)
    expect(twosComplement(-129n, 8).fits).toBe(false)
    expect(twosComplement(-(2n ** 63n), 64)).toMatchObject({ fits: true, hex: '80 00 00 00 00 00 00 00' })
  })
  it('chars view', () => {
    expect(charView(65n).codePoint?.char).toBe('A')
    expect(charView(0x48656c6c6fn).utf8).toBe('Hello')
    expect(charView(0x1f600n).codePoint).toEqual({ label: 'U+1F600', char: '😀' })
    expect(charView(-1n)).toEqual({})
  })
})

describe('string escape', () => {
  const tricky = `He said "hi" & it's \\ fine\n\ttab\r é 😀 \u0001 \${x} \``
  const roundTrip: EscapeFormat[] = ['json', 'js', 'java', 'sql', 'csv', 'regex', 'shell', 'html-attr', 'xml']
  it.each(roundTrip)('%s round-trips', (fmt) => {
    expect(unescapeString(escapeString(tricky, fmt), fmt)).toBe(tricky)
    expect(unescapeString(escapeString(tricky, fmt, { asciiOnly: true }), fmt)).toBe(tricky)
  })
  it.each(["'", '"', '`'] as const)('js %s quotes round-trip', (quote) => {
    expect(unescapeString(escapeString(tricky, 'js', { quote }), 'js')).toBe(tricky)
  })
  it('JSON escape matches JSON.stringify', () => {
    expect(escapeString(tricky, 'json')).toBe(JSON.stringify(tricky).slice(1, -1))
    expect(escapeString('é', 'json', { asciiOnly: true })).toBe('\\u00E9')
  })
  it('specific outputs', () => {
    expect(escapeString("O'Brien", 'sql')).toBe("O''Brien")
    expect(escapeString('a,b', 'csv')).toBe('"a,b"')
    expect(escapeString('plain', 'csv')).toBe('plain')
    expect(escapeString('say "x"', 'csv')).toBe('"say ""x"""')
    expect(escapeString('a.b*c?(d)', 'regex')).toBe('a\\.b\\*c\\?\\(d\\)')
    expect(new RegExp(escapeString('1+1=[2]', 'regex'), 'u').test('1+1=[2]')).toBe(true)
    expect(escapeString("it's", 'shell')).toBe(`'it'\\''s'`)
    expect(escapeString(`<a b="c">'`, 'xml')).toBe('&lt;a b=&quot;c&quot;&gt;&apos;')
    expect(escapeString('a${b}`', 'js', { quote: '`' })).toBe('a\\${b}\\`')
    expect(escapeString('😀', 'js', { asciiOnly: true })).toBe('\\u{1F600}')
    expect(escapeString('😀', 'java', { asciiOnly: true })).toBe('\\uD83D\\uDE00')
  })
  it('unescape extras', () => {
    expect(unescapeString('"a\\nb"', 'json')).toBe('a\nb')
    expect(unescapeString('\\x41\\u{1F600}\\q', 'js')).toBe('A😀q')
    expect(unescapeString('\\101\\x41\\U0001F600\\a', 'java')).toBe('AA😀\x07')
    expect(unescapeString(`'a b'"c \\"d\\""\\ e`, 'shell')).toBe('a bc "d" e')
  })
  it('reports invalid escapes', () => {
    expect(() => unescapeString('a\\x', 'json')).toThrow(/Invalid JSON escape "\\x" \(at position 2\)/)
    expect(() => unescapeString('\\u12', 'json')).toThrow(/4 hex digits/)
    expect(() => unescapeString('abc\\', 'js')).toThrow(/Trailing backslash/)
    expect(() => unescapeString('\\1', 'js')).toThrow(/Octal/)
    expect(() => unescapeString('\\q', 'java')).toThrow(/Invalid escape/)
    expect(() => unescapeString("O'Brien", 'sql')).toThrow(/single quote/)
    expect(() => unescapeString('"abc', 'csv')).toThrow(/closing/)
    expect(() => unescapeString('"a"b"', 'csv')).toThrow(/Lone double quote/)
    expect(() => unescapeString("'abc", 'shell')).toThrow(/Unterminated single quote/)
    expect(() => unescapeString('&nbsp;', 'xml')).toThrow(/Unknown XML entity/)
    expect(() => unescapeString('\\d', 'regex')).toThrow(/class/)
  })
})
