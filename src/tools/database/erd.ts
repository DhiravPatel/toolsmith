/** Place tables for a diagram: referenced tables on the left, the ones that use them to the right. Pure. */
import type { Schema, TableDef } from './ddl'

export const HEAD_H = 30
export const ROW_H = 22
const GAP_X = 90
const GAP_Y = 28
const PAD = 16
const MAX_COLUMN_H = 1500

export interface Box {
  table: TableDef
  x: number
  y: number
  w: number
  h: number
}

export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
export const NAME_MAX = 26
export const TYPE_MAX = 16

export function layoutErd(s: Schema): { boxes: Box[]; width: number; height: number } {
  const byName = new Map(s.tables.map((t) => [t.name, t]))
  const parents = (t: TableDef) => [...new Set(t.foreignKeys.map((f) => f.refTable))].filter((n) => n !== t.name && byName.has(n)).map((n) => byName.get(n)!)
  const linked = new Set(s.tables.flatMap((t) => (parents(t).length ? [t.name, ...parents(t).map((p) => p.name)] : [])))
  const rank = new Map<string, number>()
  const visit = (t: TableDef, path: Set<string>): number => {
    const known = rank.get(t.name)
    if (known !== undefined) return known
    path.add(t.name)
    // Tables that refer to each other in a circle would never settle, so the loop is cut.
    const r = Math.max(-1, ...parents(t).filter((p) => !path.has(p.name)).map((p) => visit(p, path))) + 1
    path.delete(t.name)
    rank.set(t.name, r)
    return r
  }
  const size = (t: TableDef) => {
    const name = Math.max(4, ...t.columns.map((c) => Math.min(NAME_MAX, c.name.length)))
    const type = Math.max(4, ...t.columns.map((c) => Math.min(TYPE_MAX, c.type.length)))
    return { w: Math.round(Math.max((name + type) * 7.3 + 66, Math.min(34, t.name.length) * 8 + 28)), h: HEAD_H + t.columns.length * ROW_H + 6 }
  }
  const groups: TableDef[][] = []
  for (const t of s.tables) if (linked.has(t.name)) (groups[visit(t, new Set())] ??= []).push(t)
  const loose = s.tables.filter((t) => !linked.has(t.name))
  const side = Math.ceil(Math.sqrt(loose.length))
  for (let i = 0; i < loose.length; i += side) groups.push(loose.slice(i, i + side))

  const boxes: Box[] = []
  const center = new Map<string, number>()
  let x = PAD
  for (const group of groups) {
    if (!group) continue
    // Sit next to the tables they point to, so lines cross less.
    const pull = (t: TableDef) => {
      const ys = parents(t).map((p) => center.get(p.name)).filter((y) => y !== undefined)
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0
    }
    const sorted = [...group].sort((a, b) => pull(a) - pull(b))
    let y = PAD
    let w = 0
    for (const t of sorted) {
      const z = size(t)
      if (y > PAD && y + z.h > MAX_COLUMN_H) {
        x += w + GAP_X
        y = PAD
        w = 0
      }
      boxes.push({ table: t, x, y, ...z })
      center.set(t.name, y + z.h / 2)
      y += z.h + GAP_Y
      w = Math.max(w, z.w)
    }
    x += w + GAP_X
  }
  return { boxes, ...bounds(boxes) }
}

export function bounds(boxes: Box[]): { width: number; height: number } {
  return { width: Math.max(0, ...boxes.map((b) => b.x + b.w)) + PAD, height: Math.max(0, ...boxes.map((b) => b.y + b.h)) + PAD }
}

export const rowY = (b: Box, column: string) => b.y + HEAD_H + (Math.max(0, b.table.columns.findIndex((c) => c.name === column)) + 0.5) * ROW_H + 3

export interface Edge {
  d: string
  /** Where the "many" end meets the child table, and which way it faces. */
  many: { x: number; y: number; dir: 1 | -1 }
  one: { x: number; y: number; dir: 1 | -1 }
}

export function edge(child: Box, from: string, parent: Box, to: string): Edge {
  const y1 = rowY(child, from)
  const y2 = rowY(parent, to)
  let [x1, x2]: [number, number] = [0, 0]
  let [d1, d2]: [1 | -1, 1 | -1] = [1, 1]
  if (child.x >= parent.x + parent.w) [x1, x2, d1, d2] = [child.x, parent.x + parent.w, -1, 1]
  else if (parent.x >= child.x + child.w) [x1, x2, d1, d2] = [child.x + child.w, parent.x, 1, -1]
  // Stacked above each other, or the same table: loop round the right-hand side.
  else [x1, x2] = [child.x + child.w, parent.x + parent.w]
  const bend = d1 === d2 ? 50 : Math.max(36, Math.abs(x1 - x2) / 2)
  return { d: `M${x1} ${y1} C${x1 + d1 * bend} ${y1} ${x2 + d2 * bend} ${y2} ${x2} ${y2}`, many: { x: x1, y: y1, dir: d1 }, one: { x: x2, y: y2, dir: d2 } }
}
