import { useDatasetHandoff } from '@/components/data/useDatasetHandoff'
import { useEffect, useMemo, useState } from 'react'
import { useDatasets } from '@/store/datasets'
import { formatNumber } from '@/lib/format'
import type { Dataset } from '@/lib/data/types'

/** Tracks the `.dark` class on <html>, so charts can pick their dark palette. */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const el = document.documentElement
    const obs = new MutationObserver(() => setDark(el.classList.contains('dark')))
    obs.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

/**
 * Validated categorical palette (8 slots, fixed order), selected per theme.
 * Light steps are for white surfaces, dark steps for near-black ones.
 */
export const PALETTE = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}
/** Neutral for the folded "Other" series. */
export const OTHER_COLOR = { light: '#9ca3af', dark: '#6b7280' }
/** Single-hue sequential ramp (blue, light → dark) for heatmaps. */
export const SEQUENTIAL = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e']

/** Read a CSS variable from the document (theme tokens). */
export function cssVar(name: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

/** Heatmap colour for t ∈ [0,1], plus a readable text colour on top of it. */
export function heatColor(t: number, dark: boolean): { bg: string; fg: string } {
  const clamped = Math.max(0, Math.min(1, t))
  // In dark mode start further up the ramp and blend with the surface so low values recede.
  const idx = Math.round(clamped * (SEQUENTIAL.length - 1))
  const color = SEQUENTIAL[idx]
  const alpha = dark ? 0.25 + clamped * 0.75 : 0.35 + clamped * 0.65
  const bg = `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`
  const fg = idx >= 7 ? '#ffffff' : dark ? 'var(--fg)' : '#0e3d7e'
  return { bg, fg }
}

/**
 * The dataset a tool works on: the tool's own choice if still loaded,
 * else the globally active dataset, else the newest one.
 */
export function useDatasetChoice(): [Dataset | null, (id: string) => void] {
  useDatasetHandoff()
  const datasets = useDatasets((s) => s.datasets)
  const activeId = useDatasets((s) => s.activeId)
  const setActive = useDatasets((s) => s.setActive)
  const [chosen, setChosen] = useState<string | null>(null)
  const ds = useMemo(() => datasets.find((d) => d.id === chosen) ?? datasets.find((d) => d.id === activeId) ?? datasets.at(-1) ?? null, [datasets, chosen, activeId])
  const choose = (id: string) => {
    setChosen(id)
    setActive(id)
  }
  return [ds, choose]
}

/** Keep stored column indices valid when the dataset changes. Uses names to remap. */
export function remapColumns(names: string[], columns: string[]): number[] {
  return names.map((n) => columns.indexOf(n)).filter((i) => i >= 0)
}

export const fmtNum = (n: number | null | undefined, digits = 2): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return Number.isInteger(n) ? formatNumber(n) : n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}
