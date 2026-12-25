import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { exportTable, EXPORT_FORMATS, type ExportFormat } from '@/lib/data/export'
import { downloadBlob } from '@/lib/download'
import { errorMessage } from '@/lib/format'
import type { Table } from '@/lib/data/types'

/** "Export" dropdown for a table (or a function that builds it lazily). */
export function ExportMenu({ table, formats, label = 'Export', disabled, extra }: { table: Table | (() => Table); formats?: ExportFormat[]; label?: string; disabled?: boolean; /** More menu items after the formats. */ extra?: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const list = formats ? EXPORT_FORMATS.filter((f) => formats.includes(f.value)) : EXPORT_FORMATS
  const run = async (format: ExportFormat) => {
    setBusy(true)
    try {
      const t = typeof table === 'function' ? table() : table
      const { blob, name } = await exportTable(t, format)
      if (!downloadBlob(blob, name)) toast.error('Your browser blocked the download.')
    } catch (e) {
      toast.error('Export failed', { description: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Menu
      trigger={
        <Button size="sm" variant="primary" icon={<Download aria-hidden />} loading={busy} disabled={disabled}>
          {label}
        </Button>
      }
    >
      <MenuLabel>Download as</MenuLabel>
      {list.map((f) => (
        <MenuItem key={f.value} onSelect={() => void run(f.value)}>
          {f.label}
        </MenuItem>
      ))}
      {extra}
    </Menu>
  )
}
