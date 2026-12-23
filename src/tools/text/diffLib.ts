import { diffArrays, diffChars, diffWordsWithSpace, type Change } from 'diff'

/** Pure diff model for the Text diff tool. */

export type Granularity = 'lines' | 'words' | 'chars'

export interface DiffOptions {
  ignoreWhitespace: boolean
  ignoreCase: boolean
}

/** Inline segment of a line: unchanged text or the changed part. */
export interface Segment {
  text: string
  changed: boolean
}

export interface SideCell {
  no: number
  text: string
  /** Intra-line highlights; absent when the whole line is the change. */
  segments?: Segment[]
}

export type RowKind = 'equal' | 'removed' | 'added' | 'changed'

/** One aligned side-by-side row. */
export interface SideRow {
  kind: RowKind
  left?: SideCell
  right?: SideCell
}

export interface DiffModel {
  rows: SideRow[]
  added: number
  removed: number
  /** True when the texts were too different to diff within the time budget. */
  gaveUp: boolean
}

export const splitLines = (text: string): string[] => (text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n'))

/** Key used to compare lines under the current options. */
export function lineKey(line: string, opts: DiffOptions): string {
  let k = line
  if (opts.ignoreWhitespace) k = k.trim().replace(/\s+/g, ' ')
  if (opts.ignoreCase) k = k.toLowerCase()
  return k
}

/** Above this many characters, character-level highlighting is switched off. */
export const CHAR_DIFF_LIMIT = 200_000

function intraLine(a: string, b: string, granularity: Granularity, opts: DiffOptions): [Segment[], Segment[]] | null {
  if (granularity === 'lines') return null
  // Very long lines are shown whole to keep things snappy.
  if (a.length + b.length > 4000) return null
  const parts: Change[] = granularity === 'chars' ? diffChars(a, b, { ignoreCase: opts.ignoreCase }) : diffWordsWithSpace(a, b, { ignoreCase: opts.ignoreCase })
  const left: Segment[] = []
  const right: Segment[] = []
  for (const p of parts) {
    if (p.added) right.push({ text: p.value, changed: true })
    else if (p.removed) left.push({ text: p.value, changed: true })
    else {
      left.push({ text: p.value, changed: false })
      right.push({ text: p.value, changed: false })
    }
  }
  // With ignoreCase the common value comes from the new text; re-slice the left side from the original.
  if (opts.ignoreCase) {
    let pos = 0
    for (const s of left) {
      s.text = a.slice(pos, pos + s.text.length)
      pos += s.text.length
    }
  }
  return [left, right]
}

/**
 * Diff two texts line by line and align them into side-by-side rows. A block of
 * removed lines followed by added lines is paired row by row as "changed".
 */
export function computeDiff(a: string, b: string, granularity: Granularity, opts: DiffOptions, timeout = 1000): DiffModel {
  const aLines = splitLines(a)
  const bLines = splitLines(b)
  const changes = diffArrays(
    aLines.map((l) => lineKey(l, opts)),
    bLines.map((l) => lineKey(l, opts)),
    { timeout },
  )
  const rows: SideRow[] = []
  let added = 0
  let removed = 0
  let i = 0
  let j = 0
  if (!changes) {
    aLines.forEach((t, k) => rows.push({ kind: 'removed', left: { no: k + 1, text: t } }))
    bLines.forEach((t, k) => rows.push({ kind: 'added', right: { no: k + 1, text: t } }))
    return { rows, added: bLines.length, removed: aLines.length, gaveUp: true }
  }
  for (let c = 0; c < changes.length; c++) {
    const ch = changes[c]
    const count = ch.count
    if (!ch.added && !ch.removed) {
      for (let k = 0; k < count; k++) rows.push({ kind: 'equal', left: { no: i + k + 1, text: aLines[i + k] }, right: { no: j + k + 1, text: bLines[j + k] } })
      i += count
      j += count
    } else if (ch.removed) {
      const next = changes[c + 1]
      const addCount = next?.added ? next.count : 0
      removed += count
      added += addCount
      const pairs = Math.min(count, addCount)
      for (let k = 0; k < Math.max(count, addCount); k++) {
        if (k < pairs) {
          const lt = aLines[i + k]
          const rt = bLines[j + k]
          const segs = intraLine(lt, rt, granularity, opts)
          rows.push({ kind: 'changed', left: { no: i + k + 1, text: lt, segments: segs?.[0] }, right: { no: j + k + 1, text: rt, segments: segs?.[1] } })
        } else if (k < count) rows.push({ kind: 'removed', left: { no: i + k + 1, text: aLines[i + k] } })
        else rows.push({ kind: 'added', right: { no: j + k + 1, text: bLines[j + k] } })
      }
      i += count
      j += addCount
      if (addCount) c++
    } else {
      added += count
      for (let k = 0; k < count; k++) rows.push({ kind: 'added', right: { no: j + k + 1, text: bLines[j + k] } })
      j += count
    }
  }
  return { rows, added, removed, gaveUp: false }
}

/** A row of the unified (inline) view. */
export interface UnifiedRow {
  kind: 'equal' | 'removed' | 'added'
  oldNo?: number
  newNo?: number
  text: string
  segments?: Segment[]
}

/** Flatten side-by-side rows into unified rows: removals of a changed block first, then additions. */
export function toUnified(rows: SideRow[]): UnifiedRow[] {
  const out: UnifiedRow[] = []
  let k = 0
  while (k < rows.length) {
    const r = rows[k]
    if (r.kind === 'equal') {
      out.push({ kind: 'equal', oldNo: r.left!.no, newNo: r.right!.no, text: r.left!.text })
      k++
      continue
    }
    const block: SideRow[] = []
    while (k < rows.length && rows[k].kind !== 'equal') block.push(rows[k++])
    for (const b of block) if (b.left) out.push({ kind: 'removed', oldNo: b.left.no, text: b.left.text, segments: b.left.segments })
    for (const b of block) if (b.right) out.push({ kind: 'added', newNo: b.right.no, text: b.right.text, segments: b.right.segments })
  }
  return out
}

/** A display item: a real row, or a fold standing in for unchanged rows. */
export type Folded<R> = { type: 'row'; row: R } | { type: 'fold'; count: number }

/**
 * Hide long runs of unchanged rows, keeping `context` rows around each change.
 * Runs shorter than or equal to 2×context+1 are kept as-is.
 */
export function foldUnchanged<R extends { kind: string }>(rows: R[], context = 3): Folded<R>[] {
  const out: Folded<R>[] = []
  let k = 0
  while (k < rows.length) {
    if (rows[k].kind !== 'equal') {
      out.push({ type: 'row', row: rows[k++] })
      continue
    }
    let end = k
    while (end < rows.length && rows[end].kind === 'equal') end++
    const run = end - k
    const keepHead = k === 0 ? 0 : context
    const keepTail = end === rows.length ? 0 : context
    if (run > keepHead + keepTail + 1) {
      for (let x = k; x < k + keepHead; x++) out.push({ type: 'row', row: rows[x] })
      out.push({ type: 'fold', count: run - keepHead - keepTail })
      for (let x = end - keepTail; x < end; x++) out.push({ type: 'row', row: rows[x] })
    } else for (let x = k; x < end; x++) out.push({ type: 'row', row: rows[x] })
    k = end
  }
  return out
}
