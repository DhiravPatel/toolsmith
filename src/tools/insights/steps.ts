/** How many people get through each step. Pure. */
import { cellText, isEmpty } from '@/lib/data/infer'
import type { Table } from '@/lib/data/types'
import { quantile } from '../analysis/stats'
import { parseWhen } from './when'

export interface StepResult {
  name: string
  people: number
  /** Share of the first step. */
  ofStart: number
  /** Share of the step before. */
  ofPrevious: number
  /** Middle time from the step before, in ms. */
  wait: number | null
}

/** Step names by how many people reached them: a good first guess at their order. */
export function stepNames(t: Table, person: number, event: number): string[] {
  const m = new Map<string, Set<string>>()
  for (const r of t.rows) {
    if (isEmpty(r[person] ?? null) || isEmpty(r[event] ?? null)) continue
    const k = cellText(r[event])
    const s = m.get(k)
    if (s) s.add(cellText(r[person]))
    else if (m.size < 300) m.set(k, new Set([cellText(r[person])]))
  }
  return [...m].sort((a, b) => b[1].size - a[1].size).map(([k]) => k)
}

/** With a time column, each step must come at the same time as or after the one before it. */
export function buildFunnel(t: Table, o: { person: number; event: number; time: number | null; steps: string[] }): { steps: StepResult[]; skipped: number } {
  const index = new Map(o.steps.map((s, i) => [s, i]))
  const people = new Map<string, { step: number; at: number }[]>()
  let skipped = 0
  for (const r of t.rows) {
    const step = index.get(cellText(r[o.event] ?? null))
    if (step === undefined) continue
    const at = o.time === null ? 0 : parseWhen(r[o.time], true)
    if (at === null || isEmpty(r[o.person] ?? null)) {
      skipped++
      continue
    }
    const who = cellText(r[o.person])
    const list = people.get(who)
    if (list) list.push({ step, at })
    else people.set(who, [{ step, at }])
  }
  const counts = o.steps.map(() => 0)
  const waits = o.steps.map((): number[] => [])
  for (const list of people.values()) {
    let before = -Infinity
    for (let s = 0; s < o.steps.length; s++) {
      // The earliest possible time leaves the most room for the steps after it.
      let at = Infinity
      for (const e of list) if (e.step === s && e.at >= before && e.at < at) at = e.at
      if (at === Infinity) break
      counts[s]++
      if (s && o.time !== null) waits[s].push(at - before)
      before = at
    }
  }
  return {
    skipped,
    steps: o.steps.map((name, i) => ({ name, people: counts[i], ofStart: counts[0] ? counts[i] / counts[0] : 0, ofPrevious: i ? (counts[i - 1] ? counts[i] / counts[i - 1] : 0) : 1, wait: waits[i].length ? quantile(Float64Array.from(waits[i]).sort(), 0.5) : null })),
  }
}

export function duration(ms: number): string {
  const [m, h, d] = [ms / 60_000, ms / 3_600_000, ms / 86_400_000]
  const f = (n: number, u: string) => `${n < 10 && n % 1 ? n.toFixed(1) : Math.round(n)} ${u}${Number(n.toFixed(1)) === 1 ? '' : 's'}`
  return d >= 1 ? f(d, 'day') : h >= 1 ? f(h, 'hour') : m >= 1 ? f(m, 'minute') : f(ms / 1000, 'second')
}
