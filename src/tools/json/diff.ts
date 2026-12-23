/** Structural JSON diff + line diff helpers for the JSON diff tool. Pure — unit tested. */
import { diffArrays, diffLines } from 'diff'
import { formatPath, type PathKey } from './jsonpath'

export type ChangeType = 'added' | 'removed' | 'changed'

export interface DiffEntry {
  type: ChangeType
  path: string
  keys: PathKey[]
  oldValue?: unknown
  newValue?: unknown
}

export interface DiffOptions {
  /** Treat arrays as multisets: [1,2] equals [2,1]. */
  ignoreArrayOrder?: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Deterministic JSON text with sorted keys (and sorted arrays when ignoring order). */
export function canonical(v: unknown, ignoreArrayOrder = false): string {
  if (Array.isArray(v)) {
    const parts = v.map((x) => canonical(x, ignoreArrayOrder))
    if (ignoreArrayOrder) parts.sort()
    return `[${parts.join(',')}]`
  }
  if (isObj(v)) {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k], ignoreArrayOrder)}`)
      .join(',')}}`
  }
  return JSON.stringify(v) ?? 'null'
}

/** Sorted keys everywhere; arrays sorted too when ignoring their order. */
export function normalize(v: unknown, ignoreArrayOrder = false): unknown {
  if (Array.isArray(v)) {
    const items = v.map((x) => normalize(x, ignoreArrayOrder))
    if (!ignoreArrayOrder) return items
    return items
      .map((x) => [canonical(x, true), x] as const)
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([, x]) => x)
  }
  if (isObj(v)) {
    return Object.fromEntries(
      Object.keys(v)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .map((k) => [k, normalize(v[k], ignoreArrayOrder)]),
    )
  }
  return v
}

/** Every added, removed and changed path between two JSON values. */
export function diffJson(left: unknown, right: unknown, opts: DiffOptions = {}): DiffEntry[] {
  const ignore = !!opts.ignoreArrayOrder
  const out: DiffEntry[] = []
  const push = (type: ChangeType, keys: PathKey[], oldValue?: unknown, newValue?: unknown) => {
    const e: DiffEntry = { type, keys, path: formatPath(keys) }
    if (type !== 'added') e.oldValue = oldValue
    if (type !== 'removed') e.newValue = newValue
    out.push(e)
  }

  const walk = (a: unknown, b: unknown, keys: PathKey[]) => {
    if (isObj(a) && isObj(b)) {
      for (const k of Object.keys(a)) {
        if (!Object.prototype.hasOwnProperty.call(b, k)) push('removed', [...keys, k], a[k])
        else walk(a[k], b[k], [...keys, k])
      }
      for (const k of Object.keys(b)) if (!Object.prototype.hasOwnProperty.call(a, k)) push('added', [...keys, k], undefined, b[k])
      return
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (ignore) unordered(a, b, keys)
      else ordered(a, b, keys)
      return
    }
    if (a === b) return
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
      // object vs array
      push('changed', keys, a, b)
      return
    }
    if (canonical(a) !== canonical(b)) push('changed', keys, a, b)
  }

  /** LCS alignment so an insertion doesn't mark every later element as changed. */
  const ordered = (a: unknown[], b: unknown[], keys: PathKey[]) => {
    const ha = a.map((x) => canonical(x))
    const hb = b.map((x) => canonical(x))
    const changes = diffArrays(ha, hb)
    let ia = 0
    let ib = 0
    for (let c = 0; c < changes.length; c++) {
      const ch = changes[c]
      const n = ch.count
      if (!ch.added && !ch.removed) {
        ia += n
        ib += n
        continue
      }
      if (ch.removed) {
        const next = changes[c + 1]
        const adds = next?.added ? next.count : 0
        const paired = Math.min(n, adds)
        // Replaced elements: diff them structurally.
        for (let k = 0; k < paired; k++) walk(a[ia + k], b[ib + k], [...keys, ib + k])
        for (let k = paired; k < n; k++) push('removed', [...keys, ia + k], a[ia + k])
        for (let k = paired; k < adds; k++) push('added', [...keys, ib + k], undefined, b[ib + k])
        ia += n
        ib += adds
        if (adds) c++
        continue
      }
      for (let k = 0; k < n; k++) push('added', [...keys, ib + k], undefined, b[ib + k])
      ib += n
    }
  }

  const unordered = (a: unknown[], b: unknown[], keys: PathKey[]) => {
    const pool = new Map<string, number[]>()
    b.forEach((x, i) => {
      const h = canonical(x, true)
      const list = pool.get(h)
      if (list) list.push(i)
      else pool.set(h, [i])
    })
    const leftOver: number[] = []
    a.forEach((x, i) => {
      const list = pool.get(canonical(x, true))
      if (list?.length) list.shift()
      else leftOver.push(i)
    })
    const rightOver = [...pool.values()].flat().sort((x, y) => x - y)
    const paired = Math.min(leftOver.length, rightOver.length)
    for (let k = 0; k < paired; k++) walk(a[leftOver[k]], b[rightOver[k]], [...keys, rightOver[k]])
    for (let k = paired; k < leftOver.length; k++) push('removed', [...keys, leftOver[k]], a[leftOver[k]])
    for (let k = paired; k < rightOver.length; k++) push('added', [...keys, rightOver[k]], undefined, b[rightOver[k]])
  }

  walk(left, right, [])
  return out
}

export function countChanges(entries: DiffEntry[]): Record<ChangeType, number> {
  const c = { added: 0, removed: 0, changed: 0 }
  for (const e of entries) c[e.type]++
  return c
}

/** Short one-line preview of a value for the change list. */
export function preview(v: unknown, max = 120): string {
  const s = v === undefined ? 'undefined' : JSON.stringify(v)
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

// ── line diff of the normalised documents ─────────────────────────────

export type LineKind = 'same' | 'add' | 'del'

export interface UnifiedLine {
  kind: LineKind
  text: string
  oldNo?: number
  newNo?: number
}

export interface SideCell {
  no: number
  text: string
  kind: LineKind
}

export interface SideRow {
  left?: SideCell
  right?: SideCell
}

const splitLines = (s: string) => {
  const lines = s.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

export function unifiedLines(a: string, b: string): UnifiedLine[] {
  const out: UnifiedLine[] = []
  let o = 1
  let n = 1
  for (const ch of diffLines(a, b)) {
    for (const text of splitLines(ch.value)) {
      if (ch.added) out.push({ kind: 'add', text, newNo: n++ })
      else if (ch.removed) out.push({ kind: 'del', text, oldNo: o++ })
      else out.push({ kind: 'same', text, oldNo: o++, newNo: n++ })
    }
  }
  return out
}

/** Pair removed/added runs into side-by-side rows. */
export function sideBySide(lines: UnifiedLine[]): SideRow[] {
  const rows: SideRow[] = []
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (l.kind === 'same') {
      rows.push({ left: { no: l.oldNo!, text: l.text, kind: 'same' }, right: { no: l.newNo!, text: l.text, kind: 'same' } })
      i++
      continue
    }
    const dels: UnifiedLine[] = []
    const adds: UnifiedLine[] = []
    while (i < lines.length && lines[i].kind === 'del') dels.push(lines[i++])
    while (i < lines.length && lines[i].kind === 'add') adds.push(lines[i++])
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
      const d = dels[k]
      const a = adds[k]
      rows.push({ left: d && { no: d.oldNo!, text: d.text, kind: 'del' }, right: a && { no: a.newNo!, text: a.text, kind: 'add' } })
    }
  }
  return rows
}

export type Collapsed<T> = { type: 'row'; row: T } | { type: 'gap'; count: number; from: number }

/** Hide long unchanged runs, keeping `context` rows around each change. */
export function collapse<T>(rows: T[], isSame: (r: T) => boolean, context = 3): Collapsed<T>[] {
  const keep = new Array<boolean>(rows.length).fill(false)
  rows.forEach((r, i) => {
    if (!isSame(r)) for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) keep[k] = true
  })
  const out: Collapsed<T>[] = []
  let i = 0
  while (i < rows.length) {
    if (keep[i]) {
      out.push({ type: 'row', row: rows[i++] })
      continue
    }
    const from = i
    while (i < rows.length && !keep[i]) i++
    out.push({ type: 'gap', count: i - from, from })
  }
  return out
}
