import { Marked, TextRenderer, type Tokens } from 'marked'

/** Pure Markdown helpers. Sanitising (DOMPurify) happens in the component. */

/** GitHub-style heading slug: lower-case, punctuation removed, spaces → hyphens. */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-')
}

/** Produces unique slugs (foo, foo-1, foo-2…) for one document. */
export class Slugger {
  private seen = new Map<string, number>()
  slug(text: string): string {
    const base = slugify(text) || 'section'
    let slug = base
    let n = this.seen.get(base) ?? 0
    if (this.seen.has(base)) {
      do slug = `${base}-${++n}`
      while (this.seen.has(slug))
    }
    this.seen.set(base, n)
    this.seen.set(slug, 0)
    return slug
  }
}

export interface Heading {
  depth: number
  text: string
  id: string
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Render GitHub-flavoured Markdown to (unsanitised) HTML. Headings get unique
 * ids; external links open in a new tab with rel="noopener noreferrer".
 */
export function renderMarkdown(src: string): { html: string; headings: Heading[] } {
  const slugger = new Slugger()
  const headings: Heading[] = []
  const textRenderer = new TextRenderer()
  const md = new Marked({ gfm: true, breaks: false })
  md.use({
    renderer: {
      heading(token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens)
        const plain = this.parser.parseInline(token.tokens, textRenderer).replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e] ?? '')
        const id = slugger.slug(plain)
        headings.push({ depth: token.depth, text: plain, id })
        return `<h${token.depth} id="${escapeAttr(id)}">${inner}</h${token.depth}>\n`
      },
      link(token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens)
        const title = token.title ? ` title="${escapeAttr(token.title)}"` : ''
        const external = !token.href.startsWith('#')
        const extra = external ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a href="${escapeAttr(token.href)}"${title}${extra}>${inner}</a>`
      },
    },
  })
  const html = md.parse(src, { async: false })
  return { html, headings }
}

export interface DocStats {
  words: number
  characters: number
  readingMinutes: number
}

/** Word count of the readable text (markup, code fences' fences and URLs ignored). */
export function markdownStats(src: string): DocStats {
  const text = src
    .replace(/^```.*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~`|-]+/g, ' ')
  const words = text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu)?.length ?? 0
  return { words, characters: src.length, readingMinutes: words / 230 }
}

/** First H1 text (for the HTML <title>), or a fallback. */
export function documentTitle(headings: Heading[], fallback = 'Document'): string {
  return headings.find((h) => h.depth === 1)?.text ?? headings[0]?.text ?? fallback
}

const DOC_CSS = `
:root{color-scheme:light dark;--fg:#18181b;--muted:#52525b;--bg:#fff;--soft:#f4f4f5;--line:#e4e4e7;--accent:#c2410c}
@media (prefers-color-scheme:dark){:root{--fg:#f4f4f5;--muted:#a1a1aa;--bg:#111114;--soft:#1c1c21;--line:#2a2a30;--accent:#fb923c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.7 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:48px 24px 96px}
h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .6em;letter-spacing:-.01em}
h1{font-size:2em;margin-top:0}h2{font-size:1.5em;padding-bottom:.3em;border-bottom:1px solid var(--line)}h3{font-size:1.25em}
p,ul,ol,pre,blockquote,table{margin:1em 0}
a{color:var(--accent)}
code{font:.875em/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:.15em .4em;border-radius:4px}
pre{background:var(--soft);padding:16px;border-radius:8px;overflow:auto}pre code{background:none;padding:0}
blockquote{border-left:4px solid var(--line);padding-left:16px;color:var(--muted)}
table{border-collapse:collapse;width:100%}th,td{border:1px solid var(--line);padding:6px 12px;text-align:left}th{background:var(--soft)}
img{max-width:100%}hr{border:none;border-top:1px solid var(--line);margin:2em 0}
li>input[type=checkbox]{margin-right:.5em}
`.trim()

/** A complete, styled, standalone HTML document around already-sanitised body HTML. */
export function buildHtmlDocument(title: string, bodyHtml: string): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
${DOC_CSS}
</style>
</head>
<body>
<main>
${bodyHtml}
</main>
</body>
</html>
`
}
