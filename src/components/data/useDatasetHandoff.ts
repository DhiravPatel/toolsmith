import { toast } from 'sonner'
import { useHandoff } from '@/hooks/useHandoff'
import { useDatasets } from '@/store/datasets'
import { jsonToTable, parseCsvText } from '@/lib/data/parse'
import { errorMessage } from '@/lib/format'

/**
 * Lets a data tool receive "Send to…" text: CSV/TSV or a JSON array becomes
 * a new dataset (and the active one, so the tool shows it straight away).
 */
export function useDatasetHandoff() {
  useHandoff((text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    try {
      const table = trimmed.startsWith('[') || trimmed.startsWith('{') ? jsonToTable(JSON.parse(trimmed), 'sent_data') : parseCsvText(trimmed, 'sent_data')
      if (!table.columns.length) throw new Error('No columns found.')
      useDatasets.getState().add(table, 'Sent from another tool')
    } catch (e) {
      toast.error('Could not open the data that was sent', { description: errorMessage(e) })
    }
  })
}
