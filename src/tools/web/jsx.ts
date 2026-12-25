/** HTML or SVG markup → JSX. Pure tokenizer, no DOM. */

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '))
const RENAME: Record<string, string> = Object.fromEntries(
  `className htmlFor tabIndex readOnly maxLength minLength colSpan rowSpan cellPadding cellSpacing autoComplete autoFocus autoPlay contentEditable crossOrigin dateTime encType formAction formEncType formMethod formNoValidate formTarget frameBorder allowFullScreen hrefLang inputMode noValidate playsInline referrerPolicy spellCheck srcDoc srcLang srcSet useMap acceptCharset accessKey enterKeyHint itemProp itemScope itemType fetchPriority popoverTarget`
    .split(' ')
    .map((n) => [n.toLowerCase(), n]),
)
RENAME.class = 'className'
RENAME.for = 'htmlFor'
RENAME['accept-charset'] = 'acceptCharset'
const BOOLEAN = new Set('allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert loop multiple muted novalidate open playsinline readonly required reversed selected itemscope'.split(' '))
const NUMERIC = new Set(['tabindex', 'maxlength', 'minlength', 'colspan', 'rowspan', 'rows', 'cols', 'size', 'span'])
const EVENTS: Record<string, string> = Object.fromEntries(
  'onClick onChange onInput onSubmit onFocus onBlur onKeyDown onKeyUp onKeyPress onMouseDown onMouseUp onMouseEnter onMouseLeave onMouseMove onMouseOver onMouseOut onDoubleClick onLoad onError onScroll onWheel onDragStart onDragEnd onDragOver onDrop onTouchStart onTouchEnd onPaste onCopy onReset'.split(' ').map((e) => [e.toLowerCase(), e]),
)
EVENTS.ondblclick = 'onDoubleClick'

const camel = (s: string) => s.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase())

function attrName(raw: string): string {
  const n = raw.toLowerCase()
  if (n.startsWith('data-') || n.startsWith('aria-')) return n
  if (RENAME[n]) return RENAME[n]
  if (EVENTS[n]) return EVENTS[n]
  // SVG: stroke-width → strokeWidth, xlink:href → xlinkHref. viewBox keeps its case.
  return /[-:]/.test(raw) ? camel(raw) : raw
}

function styleObject(css: string): string {
  const parts = css.match(/(?:[^;"'(]|"[^"]*"|'[^']*'|\([^)]*\))+/g) ?? []
  const props = parts.flatMap((p) => {
    const i = p.indexOf(':')
    if (i < 1) return []
    const name = p.slice(0, i).trim()
    const value = p.slice(i + 1).trim()
    const key = name.startsWith('--') ? `'${name}'` : name.toLowerCase().startsWith('-ms-') ? camel(name.slice(1)) : camel(name.toLowerCase())
    return [`${key}: ${/^-?\d+(\.\d+)?$/.test(value) && !name.startsWith('--') ? value : `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`}`]
  })
  return `{{ ${props.join(', ')} }}`
}

const text = (s: string) => s.replace(/[{}]/g, (c) => `{'${c}'}`)
const TAG = /^<([A-Za-z][\w:.-]*)((?:\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?|\s*\/(?!>))*)\s*(\/?)>/
const ATTR = /([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g

export interface JsxOptions {
  component: string | null
  /** Pass props to the root element, e.g. <svg {...props}>. */
  spreadProps?: boolean
}

export function toJsx(input: string, opts: JsxOptions = { component: null }): string {
  const s = input.trim().replace(/<\?xml[\s\S]*?\?>|<!doctype[^>]*>/gi, '').trim()
  let out = ''
  let i = 0
  let depth = 0
  let roots = 0
  let first = true
  while (i < s.length) {
    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4)
      const c = s.slice(i + 4, end < 0 ? undefined : end)
      if (depth) out += `{/*${c.replace(/\*\//g, '* /')}*/}`
      i = end < 0 ? s.length : end + 3
      continue
    }
    const close = /^<\/([A-Za-z][\w:.-]*)\s*>/.exec(s.slice(i, i + 200))
    if (close) {
      if (!VOID.has(close[1].toLowerCase())) {
        out += `</${close[1]}>`
        depth = Math.max(0, depth - 1)
      }
      i += close[0].length
      continue
    }
    if (s[i] === '<') {
      const m = TAG.exec(s.slice(i))
      if (m) {
        const [all, name, attrs, slash] = m
        let a = ''
        for (const [, key, d, q, u] of attrs.matchAll(ATTR)) {
          const value = d ?? q ?? u
          const n = key.toLowerCase()
          const target = attrName(key)
          if (n === 'style' && value !== undefined) a += ` style=${styleObject(value)}`
          else if (BOOLEAN.has(n) && (value === undefined || value === '' || value.toLowerCase() === n)) a += ` ${target}`
          else if (value === undefined) a += ` ${target}=""`
          else if (EVENTS[n]) a += ` ${target}={() => { ${value} }}`
          else if (NUMERIC.has(n) && /^-?\d+$/.test(value)) a += ` ${target}={${value}}`
          else a += value.includes('"') ? ` ${target}='${value}'` : ` ${target}="${value}"`
        }
        if (first && opts.spreadProps) a += ' {...props}'
        first = false
        if (!depth) roots++
        const selfClose = Boolean(slash) || VOID.has(name.toLowerCase())
        out += `<${name}${a}${selfClose ? ' />' : '>'}`
        i += all.length
        if (!selfClose) {
          if (/^(script|style)$/i.test(name)) {
            const end = s.toLowerCase().indexOf(`</${name.toLowerCase()}`, i)
            const raw = s.slice(i, end < 0 ? undefined : end)
            if (raw.trim()) out += `{\`${raw.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`}`
            i += raw.length
          }
          depth++
        }
        continue
      }
      out += "{'<'}"
      i++
      continue
    }
    let end = s.indexOf('<', i)
    if (end < 0) end = s.length
    const t = s.slice(i, end)
    if (!depth && t.trim()) roots += 2 // bare text needs a fragment
    out += text(t)
    i = end
  }
  out = out.trim()
  if (roots > 1) out = `<>\n${indent(out, 2)}\n</>`
  if (!opts.component) return out && `${out}\n`
  return `export function ${opts.component}(${opts.spreadProps ? 'props' : ''}) {\n  return (\n${indent(out, 4)}\n  )\n}\n`
}

const indent = (s: string, n: number) => s.split('\n').map((l) => (l.trim() ? ' '.repeat(n) + l : l)).join('\n')
