import { shellQuote } from '@/lib/shell'

/** A command or query to copy, with parts the user fills in as {name}. */
export interface Recipe {
  id: string
  title: string
  /** When to use it, or what to know first. */
  about: string
  group: string
  code: string
  /** Set when it changes or deletes something that is hard to get back. */
  careful?: string
  words?: string
}

export interface Piece {
  text: string
  /** True for the parts that come from the user's own names. */
  mine: boolean
}

/**
 * Put the user's names into a recipe. With `shell`, names are quoted so a space
 * or symbol in a file name can't change what the command does.
 */
export function fillPieces(code: string, values: Record<string, string>, shell = false): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of code.matchAll(/\{([a-z_]+)\}/g)) {
    const v = values[m[1]]?.trim()
    if (!v) continue
    const inQuotes = code.slice(code.lastIndexOf('\n', m.index) + 1, m.index).split('"').length % 2 === 0
    if (m.index > at) out.push({ text: code.slice(at, m.index), mine: false })
    out.push({ text: !shell ? v : inQuotes ? v.replace(/["\\$`]/g, '\\$&') : shellQuote(v), mine: true })
    at = m.index + m[0].length
  }
  if (at < code.length) out.push({ text: code.slice(at), mine: false })
  return out
}
export const fillRecipe = (code: string, values: Record<string, string>, shell = false): string => fillPieces(code, values, shell).map((p) => p.text).join('')

export function searchRecipes(list: Recipe[], query: string): Recipe[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (r: Recipe) => {
    const title = r.title.toLowerCase()
    const all = `${title} ${r.about} ${r.group} ${r.code} ${r.words ?? ''}`.toLowerCase()
    if (!words.every((w) => all.includes(w))) return -1
    return words.filter((w) => title.includes(w)).length
  }
  return list.map((r) => ({ r, n: rank(r) })).filter((x) => x.n >= 0).sort((a, b) => b.n - a.n).map((x) => x.r)
}
