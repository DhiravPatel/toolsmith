import { useMemo, useState } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetPicker } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { IconButton } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Notice, Spinner } from '@/components/ui/misc'
import { useDebounced } from '@/hooks/useDebounced'
import { pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Dataset } from '@/lib/data/types'
import { useAsyncCompute } from '../sheet/hooks'
import { NoDataset, SaveDatasetButton } from './common'
import { MASKS, maskTable, suggestMask, type MaskMethod } from './mask'
import { useDatasetChoice } from './theme'

const randomSecret = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')

export default function MaskData() {
  const [ds, choose] = useDatasetChoice()
  // Held in memory only. It could undo the masking by trial and error.
  const [secret, setSecret] = useState(randomSecret)
  if (!ds)
    return (
      <ToolLayout>
        <NoDataset hint="Open a CSV, Excel or JSON file to replace names, emails and other personal data before you share it. Files never leave your browser." />
      </ToolLayout>
    )
  return <Mask key={ds.id} ds={ds} choose={choose} secret={secret} setSecret={setSecret} />
}

function Mask({ ds, choose, secret, setSecret }: { ds: Dataset; choose: (id: string) => void; secret: string; setSecret: (s: string) => void }) {
  const [methods, setMethods] = useState<MaskMethod[]>(() => suggestMask(ds))
  const phrase = useDebounced(secret, 300)
  const { value: masked, busy, error } = useAsyncCompute((cancelled) => maskTable(ds, { methods, secret: phrase }, cancelled), [ds, methods, phrase])
  const changed = methods.filter((m) => m !== 'keep').length
  const kept = useMemo(() => methods.map((m, i) => ({ m, i })).filter((x) => x.m !== 'remove'), [methods])
  const ready = masked && !busy ? masked : null

  return (
    <ToolLayout>
      <Toolbar>
        <DatasetPicker value={ds.id} onChange={choose} />
      </Toolbar>
      {error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {error}
        </Notice>
      )}
      <div className="grid min-h-0 flex-1 gap-3 lg:h-[calc(100dvh-12rem)] lg:min-h-[560px] lg:flex-none lg:grid-cols-[420px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Pane title="Columns" meta={<span>{changed ? `${changed} of ${methods.length} will change` : 'Nothing will change yet'}</span>} fill={false}>
          <ul className="divide-y divide-line">
            {ds.columns.map((c, i) => {
              const def = MASKS.find((m) => m.value === methods[i])!
              return (
                <li key={i} className="px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className={cn('min-w-0 flex-1 truncate font-mono text-[13px]', methods[i] === 'keep' ? 'text-fg-muted' : 'font-medium text-fg')} title={c}>
                      {c}
                    </span>
                    <Select aria-label={`What to do with ${c}`} value={methods[i]} onChange={(e) => setMethods((m) => m.map((x, j) => (j === i ? (e.target.value as MaskMethod) : x)))} className="h-8 w-56 text-[13px]">
                      {MASKS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {def.example && <p className="mt-1 text-xs break-words text-fg-subtle">{def.example}</p>}
                </li>
              )
            })}
          </ul>
          <div className="border-t border-line p-3.5">
            <Field label="Secret phrase" hint="The same phrase always gives the same replacements, so related files still join. Don’t share it with the data.">
              {(p) => (
                <div className="flex gap-1.5">
                  <Input {...p} value={secret} onChange={(e) => setSecret(e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" />
                  <IconButton label="Make a new phrase" onClick={() => setSecret(randomSecret())}>
                    <RefreshCw aria-hidden />
                  </IconButton>
                </div>
              )}
            </Field>
            {!secret && <p className="mt-1.5 text-xs text-danger">Without a phrase, anyone could work out the original values.</p>}
          </div>
        </Pane>
        <Pane
          title="Masked data"
          meta={busy ? <Spinner className="size-3.5" /> : <span>{pluralize(ds.rows.length, 'row')}</span>}
          className="min-h-[520px]"
          footer="Columns were picked by name and content, so check that none were missed. Rare combinations, such as a job title and a town, can still point to a person."
          actions={
            <>
              <SaveDatasetButton table={() => ready} source="Masked data" disabled={!ready || !secret} />
              <ExportMenu table={() => ready!} disabled={!ready || !secret} />
            </>
          }
        >
          {masked && <DataGrid label="Masked data" columns={masked.columns} rows={masked.rows} cellClassName={(_, c) => (kept[c] && kept[c].m !== 'keep' ? 'bg-accent-soft/60' : undefined)} />}
        </Pane>
      </div>
    </ToolLayout>
  )
}
