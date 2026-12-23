import type { Cell } from '@/lib/data/types'

export interface Snapshot {
  columns: string[]
  rows: Cell[][]
  /** What the change that followed this snapshot did ("Remove duplicates"). */
  label: string
}

/**
 * Undo/redo stacks of table snapshots. Operations are immutable and share
 * unchanged rows, so a snapshot is just two references.
 */
export class History {
  past: Snapshot[] = []
  future: Snapshot[] = []
  readonly limit: number

  constructor(limit = 50) {
    this.limit = limit
  }

  /** Record the state before a change. Clears the redo stack. */
  push(before: Snapshot) {
    this.past.push(before)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }

  /** Step back: returns the state to restore, saving `current` for redo. */
  undo(current: Omit<Snapshot, 'label'>): Snapshot | null {
    const prev = this.past.pop()
    if (!prev) return null
    this.future.push({ ...current, label: prev.label })
    return prev
  }

  redo(current: Omit<Snapshot, 'label'>): Snapshot | null {
    const next = this.future.pop()
    if (!next) return null
    this.past.push({ ...current, label: next.label })
    return next
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  get undoLabel() {
    return this.past.at(-1)?.label ?? null
  }
  get redoLabel() {
    return this.future.at(-1)?.label ?? null
  }
}

/** One history per dataset, kept in memory for the session (survives switching datasets). */
const histories = new Map<string, History>()

export function historyFor(id: string): History {
  let h = histories.get(id)
  if (!h) {
    h = new History()
    histories.set(id, h)
  }
  return h
}

/** Drop histories of datasets that no longer exist (frees their snapshots). */
export function pruneHistories(alive: Iterable<string>) {
  const keep = new Set(alive)
  for (const id of histories.keys()) if (!keep.has(id)) histories.delete(id)
}
