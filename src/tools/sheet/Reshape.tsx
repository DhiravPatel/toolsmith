import { useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { Pane, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Checkbox, Field, Input, Segmented, Select } from '@/components/ui/Field'
import { Notice, Spinner } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import type { Dataset } from '@/lib/data/types'
import { ColumnSelect, FieldChips, NoDataset, OptionGroup, SaveDatasetButton } from '../analysis/common'
import { useDatasetChoice } from '../analysis/theme'
import { useAsyncCompute } from './hooks'
import { flip, guessWide, unpivot, widen, type Clash } from './shapes'

type Mode = 'long' | 'wide' | 'flip'
const HELP: Record<Mode, string> = {
  long: 'Good for charts and SQL. Columns such as Jan, Feb and Mar become one “month” column and one “sales” column.',
  wide: 'Good for reading and spreadsheets. Each different value in one column becomes its own column.',
  flip: 'Every row becomes a column. The first column gives the new headings.',
}

export default function Reshape() {
  const [ds, choose] = useDatasetChoice()
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a CSV, Excel or JSON file to turn its columns into rows, or its rows into columns. Files never leave your browser." />
      </ToolLayout>
    )
  return <Shape key={ds.id} ds={ds} choose={choose} />
}

function Shape({ ds, choose }: { ds: Dataset; choose: (id: string) => void }) {
  const [mode, setMode] = useState<Mode>('long')
  const [cols, setCols] = useState(() => guessWide(ds.columns))
  const [names, setNames] = useState({ name: 'name', value: 'value' })
  const [skipEmpty, setSkipEmpty] = useState(false)
  const [head, setHead] = useState<number | null>(null)
  const [val, setVal] = useState<number | null>(null)
  const [clash, setClash] = useState<Clash>('first')
  const label = useDebounced(names, 250)
  const ready = mode === 'long' ? cols.length > 0 : mode === 'wide' ? head !== null && val !== null : true
  const { value, busy, error } = useAsyncCompute(() => (mode === 'long' ? { table: unpivot(ds, cols, label, skipEmpty), clashes: 0 } : mode === 'wide' ? widen(ds, head!, val!, clash) : { table: flip(ds), clashes: 0 }), [ds, mode, cols, label, skipEmpty, head, val, clash], ready)
  const out = ready && !error ? value : undefined
  const table = out?.table ?? ds

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
        <ToolbarDivider />
        <Segmented<Mode> label="What to do" value={mode} onChange={setMode} options={[{ value: 'long', label: 'Columns to rows' }, { value: 'wide', label: 'Rows to columns' }, { value: 'flip', label: 'Flip' }]} />
      </Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      {out && out.clashes > 0 && clash !== 'sum' && clash !== 'count' && clash !== 'join' && (
        <Notice tone="warning">
          {pluralize(out.clashes, 'cell')} had more than one value, and only the {clash} was kept. Choose “Add them up” or “List them all” to keep the rest.
        </Notice>
      )}
      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-13rem)] lg:min-h-[520px] lg:flex-none lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Pane title="Options" fill={false} bodyClassName="space-y-4 p-4">
          <p className="text-[13px] text-fg-muted">{HELP[mode]}</p>
          {mode === 'long' && (
            <>
              <OptionGroup label="Columns to turn into rows">
                <FieldChips label="Columns to turn into rows" columns={ds.columns} value={cols} onChange={setCols} />
              </OptionGroup>
              <Field label="Call the headings column">{(p) => <Input {...p} value={names.name} onChange={(e) => setNames({ ...names, name: e.target.value })} />}</Field>
              <Field label="Call the values column">{(p) => <Input {...p} value={names.value} onChange={(e) => setNames({ ...names, value: e.target.value })} />}</Field>
              <Checkbox label="Leave out empty cells" checked={skipEmpty} onChange={(e) => setSkipEmpty(e.target.checked)} />
            </>
          )}
          {mode === 'wide' && (
            <>
              <OptionGroup label="New headings come from">
                <ColumnSelect label="New headings come from" columns={ds.columns} value={head} onChange={setHead} />
              </OptionGroup>
              <OptionGroup label="Cells are filled from">
                <ColumnSelect label="Cells are filled from" columns={ds.columns} value={val} onChange={setVal} />
              </OptionGroup>
              <Field label="If a cell gets several values" hint="Every other column is kept, and decides which rows belong together.">
                {(p) => (
                  <Select {...p} value={clash} onChange={(e) => setClash(e.target.value as Clash)}>
                    <option value="first">Keep the first</option>
                    <option value="last">Keep the last</option>
                    <option value="sum">Add them up</option>
                    <option value="count">Count them</option>
                    <option value="join">List them all</option>
                  </Select>
                )}
              </Field>
            </>
          )}
        </Pane>
        <Pane
          title={out ? 'New table' : 'Your table'}
          meta={busy ? <Spinner className="size-3.5" /> : <span>{pluralize(table.rows.length, 'row')}, {pluralize(table.columns.length, 'column')}</span>}
          className="min-h-[420px]"
          actions={
            out && (
              <>
                <SaveDatasetButton table={() => out.table} source="Reshape" />
                <ExportMenu table={out.table} />
              </>
            )
          }
          footer={!ready ? (mode === 'long' ? 'Choose the columns to turn into rows on the left.' : 'Choose both columns on the left.') : undefined}
        >
          <DataGrid key={`${mode}${table.columns.length}`} label="Table" columns={table.columns} rows={table.rows} />
        </Pane>
      </div>
    </ToolLayout>
  )
}
