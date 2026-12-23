import { create } from 'zustand'
import type { Dataset, Table } from '@/lib/data/types'

/**
 * In-memory datasets shared by every data tool (spreadsheet studio, merge,
 * split, convert, SQL, pivot, charts, profiler). Never persisted: data
 * stays in this tab only.
 */
interface DatasetsState {
  datasets: Dataset[]
  activeId: string | null
  add: (table: Table, source: string) => Dataset
  update: (id: string, patch: Partial<Table>) => void
  remove: (id: string) => void
  setActive: (id: string | null) => void
  clear: () => void
}

let seq = 0
const newId = () => `ds_${Date.now().toString(36)}_${(seq++).toString(36)}`

export const useDatasets = create<DatasetsState>((set, get) => ({
  datasets: [],
  activeId: null,
  add: (table, source) => {
    // Unique, readable names: "orders", "orders (2)".
    const names = new Set(get().datasets.map((d) => d.name))
    let name = table.name || 'data'
    for (let n = 2; names.has(name); n++) name = `${table.name} (${n})`
    const ds: Dataset = { ...table, name, id: newId(), source, createdAt: Date.now() }
    set((s) => ({ datasets: [...s.datasets, ds], activeId: ds.id }))
    return ds
  },
  update: (id, patch) => set((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
  remove: (id) =>
    set((s) => {
      const datasets = s.datasets.filter((d) => d.id !== id)
      return { datasets, activeId: s.activeId === id ? (datasets.at(-1)?.id ?? null) : s.activeId }
    }),
  setActive: (activeId) => set({ activeId }),
  clear: () => set({ datasets: [], activeId: null }),
}))

export const useActiveDataset = () => useDatasets((s) => s.datasets.find((d) => d.id === s.activeId) ?? null)
