/**
 * A JSONPath evaluator (Goessner syntax with RFC 9535 semantics where they
 * differ). Hand-written parser + interpreter — never uses eval/new Function.
 *
 * Supported: $ @ .key ['key'] ["key"] [n] [-n] [*] .* .. [start:end:step]
 * unions [0,2] ['a','b'], filters [?(@.price < 10 && @.tags)] / [?@.x]
 * with == != < <= > >= =~ /re/flags, && || ! ( ), existence checks,
 * literals (numbers, strings, true/false/null) and `.length` on arrays/strings.
 */

export type PathKey = string | number

export interface Match {
  value: unknown
  /** Location as keys from the root. */
  keys: PathKey[]
  /** Normalised path, e.g. $.items[2].price */
  path: string
}

export class JsonPathError extends Error {
  readonly position: number
  constructor(message: string, position: number) {
    super(message)
    this.name = 'JsonPathError'
    this.position = position
  }
}

type Selector =
  | { k: 'name'; name: string }
  | { k: 'index'; index: number }
  | { k: 'wild' }
  | { k: 'slice'; start: number | null; end: number | null; step: number | null }
  | { k: 'filter'; expr: Expr }

interface Segment {
  descendant: boolean
  selectors: Selector[]
}

interface Query {
  root: '$' | '@'
  segments: Segment[]
}

type CmpOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | '=~'

type Expr =
  | { k: 'or'; l: Expr; r: Expr }
  | { k: 'and'; l: Expr; r: Expr }
  | { k: 'not'; e: Expr }
  | { k: 'cmp'; op: CmpOp; l: Expr; r: Expr }
  | { k: 'lit'; value: unknown }
  | { k: 'regex'; re: RegExp }
  | { k: 'path'; q: Query }

const IDENT_START = /[A-Za-z_$\u0080-\uffff]/
const IDENT_CHAR = /[\w$\-\u0080-\uffff]/

class Parser {
  private i = 0
  private readonly s: string
  constructor(s: string) {
    this.s = s
  }

  parse(): Query {
    this.ws()
    const q = this.query(true)
    this.ws()
    if (this.i < this.s.length) this.fail(`Unexpected "${this.s[this.i]}"`)
    return q
  }

  private fail(msg: string, at = this.i): never {
    throw new JsonPathError(`${msg} at position ${at + 1}`, at)
  }

  private peek(n = 0) {
    return this.s[this.i + n]
  }

  private ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++
  }

  private eat(str: string) {
    if (this.s.startsWith(str, this.i)) {
      this.i += str.length
      return true
    }
    return false
  }

  private expect(str: string) {
    if (!this.eat(str)) this.fail(this.i >= this.s.length ? `Expected "${str}" but the expression ended` : `Expected "${str}" but found "${this.s[this.i]}"`)
  }

  /** A query: `$` or `@` followed by segments. At top level the `$` may be omitted. */
  private query(top: boolean): Query {
    let root: '$' | '@'
    if (this.eat('$')) root = '$'
    else if (this.eat('@')) root = '@'
    else if (top) {
      root = '$'
      // Allow "store.book" or "[0]" without a leading $.
      if (this.i < this.s.length && IDENT_START.test(this.s[this.i])) return { root, segments: [{ descendant: false, selectors: [{ k: 'name', name: this.ident() }] }, ...this.segments()] }
    } else this.fail('Expected a path starting with $ or @')
    return { root, segments: this.segments() }
  }

  private segments(): Segment[] {
    const out: Segment[] = []
    for (;;) {
      const save = this.i
      this.ws()
      if (this.eat('..')) {
        if (this.eat('*')) out.push({ descendant: true, selectors: [{ k: 'wild' }] })
        else if (this.peek() === '[') out.push({ descendant: true, selectors: this.bracket() })
        else if (this.i < this.s.length && IDENT_CHAR.test(this.s[this.i])) out.push({ descendant: true, selectors: [{ k: 'name', name: this.ident() }] })
        else this.fail('Expected a name, * or [ after ".."')
      } else if (this.peek() === '.') {
        this.i++
        if (this.eat('*')) out.push({ descendant: false, selectors: [{ k: 'wild' }] })
        else if (this.i < this.s.length && IDENT_CHAR.test(this.s[this.i])) out.push({ descendant: false, selectors: [{ k: 'name', name: this.ident() }] })
        else this.fail('Expected a property name or * after "."')
      } else if (this.peek() === '[') {
        out.push({ descendant: false, selectors: this.bracket() })
      } else {
        this.i = save
        return out
      }
    }
  }

  private ident(): string {
    const start = this.i
    while (this.i < this.s.length && IDENT_CHAR.test(this.s[this.i])) this.i++
    return this.s.slice(start, this.i)
  }

  private bracket(): Selector[] {
    const open = this.i
    this.expect('[')
    const sels: Selector[] = []
    for (;;) {
      this.ws()
      sels.push(this.selector())
      this.ws()
      if (this.eat(',')) continue
      if (this.eat(']')) break
      if (this.i >= this.s.length) this.fail('Unclosed "["', open)
      this.fail(`Expected "," or "]" but found "${this.s[this.i]}"`)
    }
    return sels
  }

  private selector(): Selector {
    const c = this.peek()
    if (c === undefined) this.fail('Expected a selector but the expression ended')
    if (c === '*') {
      this.i++
      return { k: 'wild' }
    }
    if (c === "'" || c === '"') return { k: 'name', name: this.string() }
    if (c === '?') {
      this.i++
      this.ws()
      // Goessner style ?( … ) and RFC style ?… are both accepted; the parens
      // are just a grouping in the expression grammar.
      return { k: 'filter', expr: this.orExpr() }
    }
    if (c === '-' || c === ':' || /\d/.test(c)) {
      const a = this.optInt()
      this.ws()
      if (this.peek() !== ':') {
        if (a === null) this.fail('Expected an index')
        return { k: 'index', index: a }
      }
      this.i++
      this.ws()
      const b = this.optInt()
      this.ws()
      let step: number | null = null
      if (this.eat(':')) {
        this.ws()
        step = this.optInt()
      }
      return { k: 'slice', start: a, end: b, step }
    }
    if (IDENT_START.test(c)) return { k: 'name', name: this.ident() }
    this.fail(`Unexpected "${c}" in brackets`)
  }

  private optInt(): number | null {
    const m = /^-?\d+/.exec(this.s.slice(this.i))
    if (!m) return null
    this.i += m[0].length
    return Number(m[0])
  }

  private string(): string {
    const q = this.s[this.i]
    const start = this.i
    this.i++
    let out = ''
    while (this.i < this.s.length && this.s[this.i] !== q) {
      const ch = this.s[this.i]
      if (ch === '\\') {
        const n = this.s[this.i + 1]
        this.i += 2
        switch (n) {
          case 'n':
            out += '\n'
            break
          case 't':
            out += '\t'
            break
          case 'r':
            out += '\r'
            break
          case 'b':
            out += '\b'
            break
          case 'f':
            out += '\f'
            break
          case 'u': {
            const hex = this.s.slice(this.i, this.i + 4)
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('Invalid \\u escape', this.i - 2)
            out += String.fromCharCode(parseInt(hex, 16))
            this.i += 4
            break
          }
          case undefined:
            this.fail('Unterminated string', start)
            break
          default:
            out += n
        }
        continue
      }
      out += ch
      this.i++
    }
    if (this.i >= this.s.length) this.fail('Unterminated string', start)
    this.i++
    return out
  }

  // ── filter expressions ────────────────────────────────────────────────
  private orExpr(): Expr {
    let l = this.andExpr()
    for (;;) {
      this.ws()
      if (!this.eat('||')) return l
      l = { k: 'or', l, r: this.andExpr() }
    }
  }

  private andExpr(): Expr {
    let l = this.unary()
    for (;;) {
      this.ws()
      if (!this.eat('&&')) return l
      l = { k: 'and', l, r: this.unary() }
    }
  }

  private unary(): Expr {
    this.ws()
    if (this.peek() === '!' && this.peek(1) !== '=') {
      this.i++
      return { k: 'not', e: this.unary() }
    }
    return this.comparison()
  }

  private comparison(): Expr {
    const l = this.primary()
    this.ws()
    const op = this.cmpOp()
    if (!op) return l
    this.ws()
    const r = this.primary()
    return { k: 'cmp', op, l, r }
  }

  private cmpOp(): CmpOp | null {
    for (const [tok, op] of [
      ['===', '=='],
      ['!==', '!='],
      ['==', '=='],
      ['!=', '!='],
      ['<=', '<='],
      ['>=', '>='],
      ['=~', '=~'],
      ['<', '<'],
      ['>', '>'],
    ] as const) {
      if (this.eat(tok)) return op
    }
    return null
  }

  private primary(): Expr {
    this.ws()
    const c = this.peek()
    if (c === undefined) this.fail('Expected a value but the expression ended')
    if (c === '(') {
      this.i++
      const e = this.orExpr()
      this.ws()
      this.expect(')')
      return e
    }
    if (c === '@' || c === '$') return { k: 'path', q: this.query(false) }
    if (c === "'" || c === '"') return { k: 'lit', value: this.string() }
    if (c === '/') return { k: 'regex', re: this.regex() }
    const num = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(this.s.slice(this.i))
    if (num) {
      this.i += num[0].length
      return { k: 'lit', value: Number(num[0]) }
    }
    for (const [w, v] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const) {
      if (this.s.startsWith(w, this.i) && !IDENT_CHAR.test(this.s[this.i + w.length] ?? '')) {
        this.i += w.length
        return { k: 'lit', value: v }
      }
    }
    this.fail(`Unexpected "${c}" in filter`)
  }

  private regex(): RegExp {
    const start = this.i
    this.i++
    let src = ''
    let inClass = false
    while (this.i < this.s.length) {
      const ch = this.s[this.i]
      if (ch === '\\') {
        src += ch + (this.s[this.i + 1] ?? '')
        this.i += 2
        continue
      }
      if (ch === '[') inClass = true
      else if (ch === ']') inClass = false
      else if (ch === '/' && !inClass) break
      src += ch
      this.i++
    }
    if (this.i >= this.s.length) this.fail('Unterminated regular expression', start)
    this.i++
    const flags = /^[a-z]*/.exec(this.s.slice(this.i))![0]
    this.i += flags.length
    try {
      // g/y make .test() stateful; they mean nothing for a match test.
      return new RegExp(src, flags.replace(/[gy]/g, ''))
    } catch (e) {
      this.fail(`Invalid regular expression: ${e instanceof Error ? e.message : String(e)}`, start)
    }
  }
}

/** Parse a JSONPath expression; throws JsonPathError with a position. */
export function compile(path: string): Query {
  if (!path.trim()) throw new JsonPathError('Enter a JSONPath expression, e.g. $.store.book[*].title', 0)
  return new Parser(path).parse()
}

// ── evaluation ─────────────────────────────────────────────────────────

interface Node {
  value: unknown
  keys: PathKey[]
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

function applySelector(sel: Selector, node: Node, root: unknown, out: Node[]) {
  const v = node.value
  switch (sel.k) {
    case 'name': {
      if (isObj(v)) {
        if (hasOwn(v, sel.name)) out.push({ value: v[sel.name], keys: [...node.keys, sel.name] })
      } else if (sel.name === 'length' && (Array.isArray(v) || typeof v === 'string')) {
        out.push({ value: v.length, keys: [...node.keys, 'length'] })
      }
      return
    }
    case 'index': {
      if (!Array.isArray(v)) return
      const i = sel.index < 0 ? v.length + sel.index : sel.index
      if (i >= 0 && i < v.length) out.push({ value: v[i], keys: [...node.keys, i] })
      return
    }
    case 'wild': {
      if (Array.isArray(v)) v.forEach((x, i) => out.push({ value: x, keys: [...node.keys, i] }))
      else if (isObj(v)) for (const k of Object.keys(v)) out.push({ value: v[k], keys: [...node.keys, k] })
      return
    }
    case 'slice': {
      if (!Array.isArray(v)) return
      for (const i of sliceIndices(v.length, sel.start, sel.end, sel.step)) out.push({ value: v[i], keys: [...node.keys, i] })
      return
    }
    case 'filter': {
      const children: Node[] = Array.isArray(v) ? v.map((x, i) => ({ value: x, keys: [...node.keys, i] })) : isObj(v) ? Object.keys(v).map((k) => ({ value: v[k], keys: [...node.keys, k] })) : []
      for (const c of children) if (truthy(sel.expr, root, c.value)) out.push(c)
      return
    }
  }
}

/** Python-style slice indices (RFC 9535 §2.3.4.2.2). */
export function sliceIndices(len: number, start: number | null, end: number | null, step: number | null): number[] {
  const st = step ?? 1
  if (st === 0) return []
  const norm = (i: number) => (i >= 0 ? i : len + i)
  const out: number[] = []
  if (st > 0) {
    const lo = Math.min(Math.max(norm(start ?? 0), 0), len)
    const hi = Math.min(Math.max(norm(end ?? len), 0), len)
    for (let i = lo; i < hi; i += st) out.push(i)
  } else {
    const hi = Math.min(Math.max(start === null ? len - 1 : norm(start), -1), len - 1)
    const lo = Math.min(Math.max(end === null ? -1 : norm(end), -1), len - 1)
    for (let i = hi; i > lo; i += st) out.push(i)
  }
  return out
}

function descendants(node: Node, out: Node[]) {
  out.push(node)
  const v = node.value
  if (Array.isArray(v)) v.forEach((x, i) => descendants({ value: x, keys: [...node.keys, i] }, out))
  else if (isObj(v)) for (const k of Object.keys(v)) descendants({ value: v[k], keys: [...node.keys, k] }, out)
}

function run(q: Query, root: unknown, current: unknown): Node[] {
  let nodes: Node[] = [{ value: q.root === '$' ? root : current, keys: [] }]
  for (const seg of q.segments) {
    const input = seg.descendant ? nodes.flatMap((n) => {
      const all: Node[] = []
      descendants(n, all)
      return all
    }) : nodes
    const next: Node[] = []
    for (const n of input) for (const sel of seg.selectors) applySelector(sel, n, root, next)
    nodes = next
  }
  return nodes
}

const NOTHING = Symbol('nothing')
type Operand = unknown | typeof NOTHING

function operand(e: Expr, root: unknown, cur: unknown): Operand {
  switch (e.k) {
    case 'lit':
      return e.value
    case 'regex':
      return e.re
    case 'path': {
      const nodes = run(e.q, root, cur)
      if (nodes.length === 0) return NOTHING
      if (nodes.length === 1) return nodes[0].value
      return nodes.map((n) => n.value)
    }
    default:
      return truthy(e, root, cur)
  }
}

function truthy(e: Expr, root: unknown, cur: unknown): boolean {
  switch (e.k) {
    case 'or':
      return truthy(e.l, root, cur) || truthy(e.r, root, cur)
    case 'and':
      return truthy(e.l, root, cur) && truthy(e.r, root, cur)
    case 'not':
      return !truthy(e.e, root, cur)
    case 'path':
      // Existence test: the path selects at least one node.
      return run(e.q, root, cur).length > 0
    case 'lit':
      return Boolean(e.value)
    case 'regex':
      return true
    case 'cmp':
      return compare(e.op, operand(e.l, root, cur), operand(e.r, root, cur))
  }
}

function compare(op: CmpOp, a: Operand, b: Operand): boolean {
  switch (op) {
    case '==':
      return equal(a, b)
    case '!=':
      return !equal(a, b)
    case '=~': {
      if (typeof a !== 'string') return false
      if (b instanceof RegExp) return b.test(a)
      if (typeof b === 'string') {
        try {
          return new RegExp(b).test(a)
        } catch {
          return false
        }
      }
      return false
    }
    default: {
      if (a === NOTHING || b === NOTHING) return false
      const ok = (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string')
      // RFC 9535: <= is "< or ==", so equal non-comparable values still satisfy it.
      if (!ok) return (op === '<=' || op === '>=') && equal(a, b)
      const x = a as number | string
      const y = b as number | string
      return op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : x >= y
    }
  }
}

export function equal(a: Operand, b: Operand): boolean {
  if (a === b) return true
  if (a === NOTHING || b === NOTHING) return false
  if (a instanceof RegExp || b instanceof RegExp) return false
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]))
  if (isObj(a)) {
    if (!isObj(b)) return false
    const ka = Object.keys(a)
    return ka.length === Object.keys(b).length && ka.every((k) => hasOwn(b, k) && equal(a[k], b[k]))
  }
  return false
}

/** Format keys as a normalised path: $.store.book[0]['first name'] */
export function formatPath(keys: PathKey[]): string {
  let s = '$'
  for (const k of keys) {
    if (typeof k === 'number') s += `[${k}]`
    else if (/^[A-Za-z_$][\w$]*$/.test(k)) s += `.${k}`
    else s += `['${k.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`
  }
  return s
}

/** Evaluate a JSONPath expression against a JSON value. */
export function query(json: unknown, path: string): Match[] {
  const q = compile(path)
  return run(q, json, json).map((n) => ({ value: n.value, keys: n.keys, path: formatPath(n.keys) }))
}
