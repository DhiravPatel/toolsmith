/** Find rows that are almost the same. Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'

/** "ACME, Inc." and "acme inc" are the same; word order does not matter. */
export function normalizeText(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').sort().join(' ')
}

/** Overlapping three-letter pieces. Repeats are numbered so they count. */
function pieces(s: string): string[] {
  const seen = new Map<string, number>()
  const out: string[] = []
  for (const word of s.split(' ')) {
    const p = `  ${word} `
    for (let i = 0; i + 3 <= p.length; i++) {
      const g = p.slice(i, i + 3)
      const n = seen.get(g) ?? 0
      seen.set(g, n + 1)
      out.push(n ? g + n : g)
    }
  }
  return out
}

/** 0 to 1: how much of the two texts is shared. */
export function similarity(a: string, b: string): number {
  const [x, y] = [normalizeText(a), normalizeText(b)]
  if (x === y) return 1
  const [p, q] = [pieces(x), new Set(pieces(y))]
  return (2 * p.filter((g) => q.has(g)).length) / (p.length + q.size)
}

export interface FuzzyGroup {
  rows: number[]
  /** Lowest similarity that joins this group. */
  score: number
}

/**
 * Compare only texts that share a rare piece. Any pair above the limit must
 * share one, so nothing is missed and big files don't need every pair checked.
 */
export async function fuzzyGroups(t: Table, columns: number[], min: number, cancelled: () => boolean = () => false): Promise<FuzzyGroup[] | null> {
  if (!columns.length) throw new Error('Choose at least one column to compare.')
  const byText = new Map<string, number[]>()
  t.rows.forEach((r, i) => {
    if (columns.every((c) => isEmpty(r[c] ?? null))) return
    const s = columns.map((c) => normalizeText(cellText(r[c] ?? null))).join('\u0001')
    if (columns.every((c) => !normalizeText(cellText(r[c] ?? null)))) return
    const l = byText.get(s)
    if (l) l.push(i)
    else byText.set(s, [i])
  })
  const texts = [...byText.keys()]
  // Pieces from different columns never match each other.
  const grams = texts.map((s) => s.split('\u0001').flatMap((part, c) => (part ? pieces(part).map((g) => `${c}${g}`) : [])))
  const freq = new Map<string, number>()
  for (const g of grams) for (const x of g) freq.set(x, (freq.get(x) ?? 0) + 1)
  const sets = grams.map((g) => new Set(g))
  for (const g of grams) g.sort((a, b) => freq.get(a)! - freq.get(b)! || (a < b ? -1 : a > b ? 1 : 0))

  const parent = texts.map((_, i) => i)
  const score = texts.map(() => 1)
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const index = new Map<string, number[]>()
  // Shortest first, so earlier texts in the index are never longer.
  const order = texts.map((_, i) => i).sort((a, b) => grams[a].length - grams[b].length)
  const share = min / (2 - min)
  let started = performance.now()
  for (const [step, i] of order.entries()) {
    if (step % 256 === 0 && performance.now() - started > 40) {
      await new Promise((r) => setTimeout(r))
      if (cancelled()) return null
      started = performance.now()
    }
    const g = grams[i]
    const prefix = g.length - Math.ceil(share * g.length - 1e-9) + 1
    const tried = new Set<number>()
    for (const x of g.slice(0, prefix)) {
      const list = index.get(x)
      if (list)
        for (const j of list) {
          if (tried.has(j)) continue
          tried.add(j)
          if (grams[j].length < share * g.length - 1e-9) continue
          const [a, b] = [find(i), find(j)]
          let both = 0
          for (const y of grams[j]) if (sets[i].has(y)) both++
          const s = (2 * both) / (g.length + grams[j].length)
          if (s < min - 1e-9) continue
          if (a !== b) {
            parent[a] = b
            score[b] = Math.min(score[a], score[b], s)
          }
        }
      if (list) list.push(i)
      else index.set(x, [i])
    }
  }
  const groups = new Map<number, number[]>()
  texts.forEach((s, i) => {
    const r = find(i)
    groups.set(r, [...(groups.get(r) ?? []), ...byText.get(s)!])
  })
  return [...groups].filter(([, rows]) => rows.length > 1).map(([r, rows]) => ({ rows: rows.sort((a, b) => a - b), score: score[r] })).sort((a, b) => a.rows[0] - b.rows[0])
}

/** Keep the most complete row of each group, or the first when they tie. */
export function keepBest(t: Table, groups: FuzzyGroup[], skip: Set<number>): Table {
  const drop = new Set<number>()
  groups.forEach((g, i) => {
    if (skip.has(i)) return
    const filled = (r: number) => t.rows[r].filter((v) => !isEmpty(v ?? null)).length
    const best = g.rows.reduce((a, b) => (filled(b) > filled(a) ? b : a))
    for (const r of g.rows) if (r !== best) drop.add(r)
  })
  return { name: `${t.name}_unique`, columns: t.columns, rows: t.rows.filter((_, i) => !drop.has(i)) }
}
