/** Find hidden, look-alike and unusual characters in text. Pure. */
export type CharKind = 'hidden' | 'direction' | 'space' | 'control' | 'lookalike' | 'typographic'

const NAMES: Record<number, [string, CharKind]> = {
  0xa0: ['No-break space', 'space'], 0xad: ['Soft hyphen', 'hidden'], 0x34f: ['Combining grapheme joiner', 'hidden'], 0x61c: ['Arabic letter mark', 'direction'], 0x1680: ['Ogham space', 'space'], 0x180e: ['Mongolian vowel separator', 'hidden'],
  0x2000: ['En quad', 'space'], 0x2001: ['Em quad', 'space'], 0x2002: ['En space', 'space'], 0x2003: ['Em space', 'space'], 0x2004: ['Three-per-em space', 'space'], 0x2005: ['Four-per-em space', 'space'], 0x2006: ['Six-per-em space', 'space'], 0x2007: ['Figure space', 'space'], 0x2008: ['Punctuation space', 'space'], 0x2009: ['Thin space', 'space'], 0x200a: ['Hair space', 'space'],
  0x200b: ['Zero-width space', 'hidden'], 0x200c: ['Zero-width non-joiner', 'hidden'], 0x200d: ['Zero-width joiner', 'hidden'], 0x200e: ['Left-to-right mark', 'direction'], 0x200f: ['Right-to-left mark', 'direction'],
  0x2028: ['Line separator', 'hidden'], 0x2029: ['Paragraph separator', 'hidden'], 0x202a: ['Left-to-right embedding', 'direction'], 0x202b: ['Right-to-left embedding', 'direction'], 0x202c: ['Pop directional formatting', 'direction'], 0x202d: ['Left-to-right override', 'direction'], 0x202e: ['Right-to-left override', 'direction'],
  0x202f: ['Narrow no-break space', 'space'], 0x205f: ['Medium mathematical space', 'space'], 0x2060: ['Word joiner', 'hidden'], 0x2066: ['Left-to-right isolate', 'direction'], 0x2067: ['Right-to-left isolate', 'direction'], 0x2068: ['First strong isolate', 'direction'], 0x2069: ['Pop directional isolate', 'direction'],
  0x3000: ['Ideographic space', 'space'], 0x3164: ['Hangul filler', 'hidden'], 0xfeff: ['Byte order mark', 'hidden'], 0xfffd: ['Replacement character (text was decoded wrongly)', 'control'],
  0x2018: ['Left single quote', 'typographic'], 0x2019: ['Right single quote', 'typographic'], 0x201c: ['Left double quote', 'typographic'], 0x201d: ['Right double quote', 'typographic'], 0x2013: ['En dash', 'typographic'], 0x2014: ['Em dash', 'typographic'], 0x2212: ['Minus sign', 'typographic'], 0x2026: ['Ellipsis', 'typographic'], 0x37e: ['Greek question mark', 'lookalike'],
}
const TYPO: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '−': '-', '…': '...' }
// Cyrillic and Greek letters that look the same as Latin ones.
const LOOK: Record<string, string> = Object.fromEntries([...'аеорсухіјѕһԁАВЕКМНОРСТХІЈЅΑΒΕΖΗΙΚΜΝΟΡΤΥΧοѵ'].map((c, i) => [c, 'aeopcyxijshdABEKMHOPCTXIJSABEZHIKMNOPTYXov'[i]]))
LOOK['\u037e'] = ';'

export interface Finding {
  index: number
  line: number
  column: number
  char: string
  code: string
  name: string
  kind: CharKind
  /** What cleaning puts in its place. */
  replacement: string
}

function classify(ch: string, cp: number, prev: string, next: string, latin: boolean): Omit<Finding, 'index' | 'line' | 'column' | 'char' | 'code'> | null {
  if (LOOK[ch] !== undefined) return latin || ch === '\u037e' ? { name: `Looks like "${LOOK[ch]}" but is ${cp >= 0x400 ? 'Cyrillic' : 'Greek'}`, kind: 'lookalike', replacement: LOOK[ch] } : null
  // Joiners are meaningful inside emoji and in scripts such as Hindi or Persian.
  if ((cp === 0x200d || cp === 0x200c) && /[\p{Extended_Pictographic}\u{fe0f}\p{Emoji_Modifier}\u0600-\u0dff]/u.test(prev) && /[\p{Extended_Pictographic}\u0600-\u0dff]/u.test(next)) return null
  const known = NAMES[cp]
  if (known) return { name: known[0], kind: known[1], replacement: known[1] === 'space' ? ' ' : cp === 0x2028 || cp === 0x2029 ? '\n' : known[1] === 'typographic' ? TYPO[ch] : cp === 0xfffd ? ch : '' }
  if (cp >= 0xe0000 && cp <= 0xe007f) return { name: 'Invisible tag character', kind: 'hidden', replacement: '' }
  if ((cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) || (cp >= 0x7f && cp < 0xa0)) return { name: 'Control character', kind: 'control', replacement: '' }
  return null
}

export function inspectText(text: string): Finding[] {
  const out: Finding[] = []
  let line = 1
  let column = 1
  let index = 0
  let word = ''
  let wordEnd = -1
  const chars = [...text]
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (i > wordEnd) {
      // A look-alike only matters when its word also has Latin letters.
      let j = i
      while (j < chars.length && /[\p{L}\p{N}]/u.test(chars[j])) j++
      word = chars.slice(i, j).join('')
      wordEnd = Math.max(i, j - 1)
    }
    const cp = ch.codePointAt(0)!
    if (cp > 126 || cp < 32) {
      const c = classify(ch, cp, chars[i - 1] ?? '', chars[i + 1] ?? '', /[A-Za-z]/.test(word))
      if (c) out.push({ index, line, column, char: ch, code: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`, ...c })
    }
    index += ch.length
    if (ch === '\n') [line, column] = [line + 1, 1]
    else column++
  }
  return out
}

export function cleanText(text: string, kinds: CharKind[]): string {
  let out = ''
  let at = 0
  for (const f of inspectText(text)) {
    if (!kinds.includes(f.kind)) continue
    out += text.slice(at, f.index) + f.replacement
    at = f.index + f.char.length
  }
  return out + text.slice(at)
}
