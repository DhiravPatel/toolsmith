/**
 * HTML entity table (the full HTML 4 set of 252 entities plus common HTML5
 * additions) and DOM-free escape/unescape. Decoding never touches innerHTML.
 */

// name:hex code point(s). Order matters for reverse lookup: the first name wins.
const RAW = `
quot:22 amp:26 apos:27 lt:3c gt:3e
nbsp:a0 iexcl:a1 cent:a2 pound:a3 curren:a4 yen:a5 brvbar:a6 sect:a7 uml:a8 copy:a9 ordf:aa laquo:ab not:ac shy:ad reg:ae macr:af
deg:b0 plusmn:b1 sup2:b2 sup3:b3 acute:b4 micro:b5 para:b6 middot:b7 cedil:b8 sup1:b9 ordm:ba raquo:bb frac14:bc frac12:bd frac34:be iquest:bf
Agrave:c0 Aacute:c1 Acirc:c2 Atilde:c3 Auml:c4 Aring:c5 AElig:c6 Ccedil:c7 Egrave:c8 Eacute:c9 Ecirc:ca Euml:cb Igrave:cc Iacute:cd Icirc:ce Iuml:cf
ETH:d0 Ntilde:d1 Ograve:d2 Oacute:d3 Ocirc:d4 Otilde:d5 Ouml:d6 times:d7 Oslash:d8 Ugrave:d9 Uacute:da Ucirc:db Uuml:dc Yacute:dd THORN:de szlig:df
agrave:e0 aacute:e1 acirc:e2 atilde:e3 auml:e4 aring:e5 aelig:e6 ccedil:e7 egrave:e8 eacute:e9 ecirc:ea euml:eb igrave:ec iacute:ed icirc:ee iuml:ef
eth:f0 ntilde:f1 ograve:f2 oacute:f3 ocirc:f4 otilde:f5 ouml:f6 divide:f7 oslash:f8 ugrave:f9 uacute:fa ucirc:fb uuml:fc yacute:fd thorn:fe yuml:ff
OElig:152 oelig:153 Scaron:160 scaron:161 Yuml:178 fnof:192 circ:2c6 tilde:2dc
Alpha:391 Beta:392 Gamma:393 Delta:394 Epsilon:395 Zeta:396 Eta:397 Theta:398 Iota:399 Kappa:39a Lambda:39b Mu:39c Nu:39d Xi:39e Omicron:39f Pi:3a0
Rho:3a1 Sigma:3a3 Tau:3a4 Upsilon:3a5 Phi:3a6 Chi:3a7 Psi:3a8 Omega:3a9
alpha:3b1 beta:3b2 gamma:3b3 delta:3b4 epsilon:3b5 zeta:3b6 eta:3b7 theta:3b8 iota:3b9 kappa:3ba lambda:3bb mu:3bc nu:3bd xi:3be omicron:3bf pi:3c0
rho:3c1 sigmaf:3c2 sigma:3c3 tau:3c4 upsilon:3c5 phi:3c6 chi:3c7 psi:3c8 omega:3c9 thetasym:3d1 upsih:3d2 piv:3d6
ensp:2002 emsp:2003 thinsp:2009 zwnj:200c zwj:200d lrm:200e rlm:200f ndash:2013 mdash:2014 lsquo:2018 rsquo:2019 sbquo:201a ldquo:201c rdquo:201d bdquo:201e
dagger:2020 Dagger:2021 bull:2022 hellip:2026 permil:2030 prime:2032 Prime:2033 lsaquo:2039 rsaquo:203a oline:203e frasl:2044 euro:20ac
image:2111 weierp:2118 real:211c trade:2122 alefsym:2135 larr:2190 uarr:2191 rarr:2192 darr:2193 harr:2194 crarr:21b5
lArr:21d0 uArr:21d1 rArr:21d2 dArr:21d3 hArr:21d4
forall:2200 part:2202 exist:2203 empty:2205 nabla:2207 isin:2208 notin:2209 ni:220b prod:220f sum:2211 minus:2212 lowast:2217 radic:221a prop:221d
infin:221e ang:2220 and:2227 or:2228 cap:2229 cup:222a int:222b there4:2234 sim:223c cong:2245 asymp:2248 ne:2260 equiv:2261 le:2264 ge:2265
sub:2282 sup:2283 nsub:2284 sube:2286 supe:2287 oplus:2295 otimes:2297 perp:22a5 sdot:22c5 lceil:2308 rceil:2309 lfloor:230a rfloor:230b
lang:27e8 rang:27e9 loz:25ca spades:2660 clubs:2663 hearts:2665 diams:2666
Tab:9 NewLine:a excl:21 num:23 dollar:24 percnt:25 lpar:28 rpar:29 ast:2a plus:2b comma:2c period:2e sol:2f colon:3a semi:3b equals:3d quest:3f
commat:40 lsqb:5b bsol:5c rsqb:5d Hat:5e lowbar:5f grave:60 lcub:7b verbar:7c rcub:7d
check:2713 cross:2717 star:2606 starf:2605 hyphen:2010 dash:2010 nbhy:2011 Vert:2016 bullet:2022 nldr:2025 mldr:2026 caret:2041 hairsp:200a puncsp:2008
numsp:2007 MediumSpace:205f NoBreak:2060 ZeroWidthSpace:200b rarrw:219d map:21a6 larrhk:21a9 rarrhk:21aa olarr:21ba orarr:21bb
langle:27e8 rangle:27e9 lbrack:5b rbrack:5d lbrace:7b rbrace:7d vert:7c midast:2a half:bd centerdot:b7 angle:2220 infintie:29dd copysr:2117
phone:260e female:2640 male:2642 sharp:266f flat:266d natural:266e spadesuit:2660 clubsuit:2663 heartsuit:2665 diamondsuit:2666 sext:2736
`

/** name → character(s) */
export const NAMED_ENTITIES: Record<string, string> = {}
/** code point → preferred entity name */
const NAME_BY_CODE = new Map<number, string>()

for (const token of RAW.split(/\s+/)) {
  if (!token) continue
  const [name, hex] = token.split(':')
  const cp = parseInt(hex, 16)
  NAMED_ENTITIES[name] = String.fromCodePoint(cp)
  if (!NAME_BY_CODE.has(cp)) NAME_BY_CODE.set(cp, name)
}

export const ENTITY_COUNT = Object.keys(NAMED_ENTITIES).length

/** Entities browsers decode even without the trailing semicolon (legacy HTML). */
const LEGACY = new Set(
  'AElig AMP Aacute Acirc Agrave Aring Atilde Auml COPY Ccedil ETH Eacute Ecirc Egrave Euml GT Iacute Icirc Igrave Iuml LT Ntilde Oacute Ocirc Ograve Oslash Otilde Ouml QUOT REG THORN Uacute Ucirc Ugrave Uuml Yacute aacute acirc acute aelig agrave amp aring atilde auml brvbar ccedil cedil cent copy curren deg divide eacute ecirc egrave eth euml frac12 frac14 frac34 gt iacute icirc iexcl igrave iquest iuml laquo lt macr micro middot nbsp not ntilde oacute ocirc ograve ordf ordm oslash otilde ouml para plusmn pound quot raquo reg sect shy sup1 sup2 sup3 szlig thorn times uacute ucirc ugrave uml uuml yacute yen yuml'.split(
    ' ',
  ),
)
// Upper-case aliases that HTML5 defines.
NAMED_ENTITIES.AMP = '&'
NAMED_ENTITIES.LT = '<'
NAMED_ENTITIES.GT = '>'
NAMED_ENTITIES.QUOT = '"'
NAMED_ENTITIES.COPY = '©'
NAMED_ENTITIES.REG = '®'

// HTML spec: numeric references 0x80–0x9F are interpreted as windows-1252.
const C1_REMAP: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
  0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
}

function numericToChar(cp: number): string {
  if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '\uFFFD'
  return String.fromCodePoint(C1_REMAP[cp] ?? cp)
}

export interface UnescapeResult {
  text: string
  /** Named references that weren't recognised (left as-is). */
  unknown: string[]
}

/** Decode named, decimal and hex character references, following HTML parsing rules. */
export function unescapeHtml(input: string): UnescapeResult {
  const unknown = new Set<string>()
  const text = input.replace(/&(#[xX][0-9a-fA-F]+;?|#\d+;?|[A-Za-z][A-Za-z0-9]*;?)/g, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const digits = body.slice(hex ? 2 : 1).replace(/;$/, '')
      const cp = parseInt(digits, hex ? 16 : 10)
      return numericToChar(Number.isFinite(cp) && digits.length < 10 ? cp : 0x110000)
    }
    if (body.endsWith(';')) {
      const name = body.slice(0, -1)
      const ch = NAMED_ENTITIES[name]
      if (ch !== undefined) return ch
      unknown.add(match)
      return match
    }
    // No semicolon: longest legacy prefix match ("&copy2026" → "©2026").
    for (let len = Math.min(body.length, 6); len >= 2; len--) {
      const name = body.slice(0, len)
      if (LEGACY.has(name)) return NAMED_ENTITIES[name] + body.slice(len)
    }
    return match
  })
  return { text, unknown: [...unknown] }
}

export type EscapeScope = 'minimal' | 'non-ascii'
export type EntityFormat = 'named' | 'decimal' | 'hex'

const MINIMAL: Record<string, string> = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": '#39' }

function entityFor(cp: number, format: EntityFormat): string {
  if (format === 'named') {
    const name = cp === 0x27 ? null : NAME_BY_CODE.get(cp)
    if (name && name !== 'Tab' && name !== 'NewLine') return `&${name};`
    return `&#${cp};`
  }
  return format === 'hex' ? `&#x${cp.toString(16).toUpperCase()};` : `&#${cp};`
}

/**
 * Escape text for HTML. "minimal" escapes & < > " ' only; "non-ascii" also
 * escapes every character outside printable ASCII (except tab/newline).
 */
export function escapeHtml(input: string, scope: EscapeScope = 'minimal', format: EntityFormat = 'named'): string {
  let out = ''
  for (const ch of input) {
    const cp = ch.codePointAt(0)!
    if (MINIMAL[ch] !== undefined) {
      out += format === 'named' ? `&${MINIMAL[ch]};` : entityFor(cp, format)
    } else if (scope === 'non-ascii' && cp > 0x7e) {
      out += entityFor(cp, format)
    } else {
      out += ch
    }
  }
  return out
}

export const entityList = () => Object.entries(NAMED_ENTITIES).map(([name, ch]) => ({ name, ch, cp: ch.codePointAt(0)! }))
