import { useMemo, useState, type ReactNode } from 'react'
import { AlertCircle, FileUp, Plus, Trash2 } from 'lucide-react'
import { ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { DataGrid } from '@/components/data/DataGrid'
import { DatasetDropzone, useLoadFiles } from '@/components/data/DatasetPicker'
import { ExportMenu } from '@/components/data/ExportMenu'
import { Button, IconButton } from '@/components/ui/Button'
import { useFilePicker } from '@/components/ui/Dropzone'
import { Checkbox, Input, Segmented, Select, Switch } from '@/components/ui/Field'
import { Badge, Notice } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDatasets } from '@/store/datasets'
import { DATA_ACCEPT } from '@/lib/data/parse'
import { inferTypes } from '@/lib/data/infer'
import { formatNumber } from '@/lib/format'
import type { Dataset, Table } from '@/lib/data/types'
import { appendTables, joinTables, suggestKeys, type JoinStats, type JoinType } from './combine'
import { useAsyncCompute } from './hooks'
import { ColumnSelect, GridCard, MiniLabel, SaveDatasetButton, Section } from './shared'

type Mode = 'append' | 'join'
interface KeyPair {
  left: number
  right: number
}

const JOIN_HELP: Record<JoinType, string> = {
  inner: 'Only rows whose key exists in both tables.',
  left: 'Every left row; right columns empty where there is no match.',
  right: 'Every right row; left columns empty where there is no match.',
  full: 'Every row from both tables, matched where possible.',
}

export default function MergeSheets() {
  const datasets = useDatasets((s) => s.datasets)
  const [mode, setMode] = useToolState<Mode>('mode', 'append')
  const { load, loading } = useLoadFiles()
  const pick = useFilePicker((f) => void load(f), { accept: DATA_ACCEPT, multiple: true })

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Mode>
          label="Merge mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'append', label: 'Append rows', title: 'Stack tables on top of each other (union)' },
            { value: 'join', label: 'Join on a key', title: 'Match rows by key columns (like VLOOKUP / SQL JOIN)' },
          ]}
        />
        <ToolbarDivider />
        <Button size="sm" icon={<FileUp aria-hidden />} onClick={pick} loading={loading}>
          Open files
        </Button>
        <span className="text-xs text-fg-subtle">{datasets.length ? `${datasets.length} dataset${datasets.length === 1 ? '' : 's'} loaded` : ''}</span>
      </Toolbar>
      {datasets.length === 0 ? (
        <DatasetDropzone title="Drop two or more files to merge" hint="CSV, TSV, Excel, ODS, JSON. Every sheet of a workbook becomes its own dataset. Nothing is uploaded." />
      ) : mode === 'append' ? (
        <AppendMode datasets={datasets} />
      ) : (
        <JoinMode datasets={datasets} />
      )}
    </ToolLayout>
  )
}

function Layout({ config, result }: { config: ReactNode; result: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
      <aside aria-label="Merge settings" className="shrink-0 overflow-y-auto rounded-[var(--radius-card)] border border-line bg-surface shadow-card lg:w-[340px]">
        {config}
      </aside>
      {result}
    </div>
  )
}

function ResultCard({ table, busy, error, meta, empty }: { table: Table | null; busy: boolean; error: string | null; meta?: ReactNode; empty: string }) {
  const types = useMemo(() => (table ? inferTypes(table) : []), [table])
  return (
    <GridCard
      busy={busy ? 'Merging…' : null}
      header={
        <>
          <h2 className="font-semibold text-fg">Result</h2>
          {table && (
            <span className="text-xs text-fg-subtle">
              {formatNumber(table.rows.length)} rows · {table.columns.length} columns
            </span>
          )}
          {meta}
          <div className="ml-auto flex items-center gap-1.5">
            <SaveDatasetButton source="Merge files" table={() => table} disabled={!table} />
            <ExportMenu table={() => table ?? { name: 'merged', columns: [], rows: [] }} disabled={!table} />
          </div>
        </>
      }
    >
      {error ? (
        <div className="p-4">
          <Notice tone="danger" icon={<AlertCircle />}>
            {error}
          </Notice>
        </div>
      ) : table ? (
        <DataGrid label="Merged result" columns={table.columns} rows={table.rows} types={types} />
      ) : (
        <p className="flex h-full items-center justify-center p-6 text-center text-sm text-fg-muted">{empty}</p>
      )}
    </GridCard>
  )
}

/* ------------------------------------------------------------------ */

function AppendMode({ datasets }: { datasets: Dataset[] }) {
  // Track exclusions so newly opened files are included by default.
  const [excluded, setExcluded] = useState<string[]>([])
  const [match, setMatch] = useToolState<'name' | 'position'>('match', 'name')
  const [addSource, setAddSource] = useToolState('addSource', false)
  const [sourceName, setSourceName] = useToolState('sourceName', 'source')
  const [name, setName] = useState('appended')

  const chosen = datasets.filter((d) => !excluded.includes(d.id))
  const ids = chosen.map((d) => d.id).join(',')
  const result = useAsyncCompute(
    () => (chosen.length >= 2 ? appendTables(chosen, { match, sourceColumn: addSource ? sourceName || 'source' : undefined, name: name.trim() || 'appended' }) : null),
    [ids, datasets, match, addSource, sourceName, name],
  )
  const mismatch = useMemo(() => {
    if (chosen.length < 2) return null
    const first = chosen[0].columns.join('\u0000')
    return chosen.some((d) => d.columns.join('\u0000') !== first)
  }, [chosen])

  return (
    <Layout
      config={
        <>
          <Section title="Datasets to append" aside={<Badge>{chosen.length} selected</Badge>}>
            <ul className="space-y-1">
              {datasets.map((d) => (
                <li key={d.id}>
                  <Checkbox
                    label={d.name}
                    description={`${formatNumber(d.rows.length)} rows · ${d.columns.length} columns`}
                    checked={!excluded.includes(d.id)}
                    onChange={(e) => setExcluded((x) => (e.target.checked ? x.filter((id) => id !== d.id) : [...x, d.id]))}
                  />
                </li>
              ))}
            </ul>
            {chosen.length < 2 && <p className="text-xs text-warning">Pick at least two datasets.</p>}
          </Section>
          <Section title="Match columns">
            <Segmented<'name' | 'position'>
              label="Match columns by"
              value={match}
              onChange={setMatch}
              options={[
                { value: 'name', label: 'By header name' },
                { value: 'position', label: 'By position' },
              ]}
            />
            <p className="text-xs text-fg-subtle">
              {match === 'name' ? 'Columns with the same name line up; columns missing from a file are left empty.' : 'The first column of every file goes into the first column, and so on. Header names come from the first file.'}
            </p>
            {mismatch && match === 'name' && <p className="text-xs text-info">Headers differ between files — the result has the union of all columns.</p>}
          </Section>
          <Section title="Options">
            <Switch label="Add a source column" description="Each row records which dataset it came from." checked={addSource} onCheckedChange={setAddSource} />
            {addSource && <Input aria-label="Source column name" value={sourceName} onChange={(e) => setSourceName(e.target.value)} className="h-8 text-[13px]" />}
            <div className="space-y-1">
              <MiniLabel htmlFor="append-name">Result name</MiniLabel>
              <Input id="append-name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-[13px]" />
            </div>
          </Section>
        </>
      }
      result={<ResultCard table={result.value ?? null} busy={result.busy} error={result.error} empty="Select at least two datasets to append them." />}
    />
  )
}

/* ------------------------------------------------------------------ */

function DatasetSelect({ datasets, value, onChange, label }: { datasets: Dataset[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 text-[13px]">
      {datasets.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name} · {formatNumber(d.rows.length)} × {d.columns.length}
        </option>
      ))}
    </Select>
  )
}

function JoinMode({ datasets }: { datasets: Dataset[] }) {
  const [leftId, setLeftId] = useState(datasets[0].id)
  const [rightId, setRightId] = useState((datasets[1] ?? datasets[0]).id)
  const [type, setType] = useToolState<JoinType>('joinType', 'left')
  const [suffixL, setSuffixL] = useToolState('suffixLeft', '_left')
  const [suffixR, setSuffixR] = useToolState('suffixRight', '_right')
  const [ignoreCase, setIgnoreCase] = useToolState('ignoreCase', false)

  const left = datasets.find((d) => d.id === leftId) ?? datasets[0]
  const right = datasets.find((d) => d.id === rightId) ?? datasets[datasets.length > 1 ? 1 : 0]
  const pairKey = `${left.id}|${right.id}`
  const [keysState, setKeysState] = useState<{ for: string; pairs: KeyPair[] } | null>(null)
  const suggested = useMemo<KeyPair[]>(() => {
    const s = suggestKeys(left.columns, right.columns)
    return [s ? { left: s[0], right: s[1] } : { left: 0, right: 0 }]
  }, [left.columns, right.columns])
  const pairs = keysState?.for === pairKey ? keysState.pairs : suggested
  const setPairs = (p: KeyPair[]) => setKeysState({ for: pairKey, pairs: p })

  const valid = pairs.length > 0 && left.columns.length > 0 && right.columns.length > 0
  const result = useAsyncCompute(
    () =>
      valid
        ? joinTables(left, right, {
            leftKeys: pairs.map((p) => Math.min(p.left, left.columns.length - 1)),
            rightKeys: pairs.map((p) => Math.min(p.right, right.columns.length - 1)),
            type,
            suffixes: [suffixL, suffixR],
            ignoreCase,
            name: `${left.name}_${type}_join_${right.name}`,
          })
        : null,
    [left, right, pairs, type, suffixL, suffixR, ignoreCase, valid],
  )
  const stats = result.value?.stats

  return (
    <Layout
      config={
        <>
          <Section title="Tables">
            <div className="space-y-1">
              <MiniLabel>Left table</MiniLabel>
              <DatasetSelect label="Left table" datasets={datasets} value={left.id} onChange={setLeftId} />
            </div>
            <div className="space-y-1">
              <MiniLabel>Right table</MiniLabel>
              <DatasetSelect label="Right table" datasets={datasets} value={right.id} onChange={setRightId} />
            </div>
            {datasets.length < 2 && <p className="text-xs text-warning">Only one dataset is loaded — open another file to join against (a self-join works too).</p>}
          </Section>
          <Section title="Match rows where">
            {pairs.map((p, i) => (
              <div key={i} className="space-y-1.5 rounded-lg border border-line bg-surface-2/40 p-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-10 shrink-0 text-[11px] font-medium text-fg-subtle">Left</span>
                  <ColumnSelect label={`Left key ${i + 1}`} columns={left.columns} value={Math.min(p.left, left.columns.length - 1)} onChange={(v) => setPairs(pairs.map((x, j) => (j === i ? { ...x, left: v } : x)))} className="min-w-0 flex-1" />
                  <IconButton size="xs" label={`Remove key ${i + 1}`} disabled={pairs.length === 1} onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden />
                  </IconButton>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-10 shrink-0 text-[11px] font-medium text-fg-subtle">= Right</span>
                  <ColumnSelect label={`Right key ${i + 1}`} columns={right.columns} value={Math.min(p.right, right.columns.length - 1)} onChange={(v) => setPairs(pairs.map((x, j) => (j === i ? { ...x, right: v } : x)))} className="min-w-0 flex-1" />
                  <span className="size-7 shrink-0" aria-hidden />
                </div>
              </div>
            ))}
            <Button size="xs" icon={<Plus aria-hidden />} onClick={() => setPairs([...pairs, { left: 0, right: 0 }])}>
              Add key column
            </Button>
            <Checkbox label="Ignore case in keys" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
            <p className="text-xs text-fg-subtle">Keys are compared as text with surrounding spaces ignored, so 42 matches “42”. Empty keys never match.</p>
          </Section>
          <Section title="Join type">
            <Segmented<JoinType>
              label="Join type"
              value={type}
              onChange={setType}
              options={[
                { value: 'inner', label: 'Inner' },
                { value: 'left', label: 'Left' },
                { value: 'right', label: 'Right' },
                { value: 'full', label: 'Full outer' },
              ]}
            />
            <p className="text-xs text-fg-subtle">{JOIN_HELP[type]}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <MiniLabel htmlFor="sfx-l">Left suffix</MiniLabel>
                <Input id="sfx-l" value={suffixL} onChange={(e) => setSuffixL(e.target.value)} className="h-8 font-mono text-[13px]" />
              </div>
              <div className="space-y-1">
                <MiniLabel htmlFor="sfx-r">Right suffix</MiniLabel>
                <Input id="sfx-r" value={suffixR} onChange={(e) => setSuffixR(e.target.value)} className="h-8 font-mono text-[13px]" />
              </div>
            </div>
            <p className="text-xs text-fg-subtle">Added to column names that exist in both tables.</p>
          </Section>
          {stats && <JoinSummary stats={stats} left={left.name} right={right.name} />}
        </>
      }
      result={
        <ResultCard
          table={result.value?.table ?? null}
          busy={result.busy}
          error={result.error}
          empty="Choose key columns to join the tables."
          meta={stats && stats.leftMatched === 0 && <Badge tone="warning">No matching keys</Badge>}
        />
      }
    />
  )
}

function JoinSummary({ stats, left, right }: { stats: JoinStats; left: string; right: string }) {
  const rows: [string, number, number][] = [
    [left, stats.leftMatched, stats.leftUnmatched],
    [right, stats.rightMatched, stats.rightUnmatched],
  ]
  return (
    <Section title="Match report">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] text-fg-subtle uppercase">
            <th className="pb-1 font-medium">Table</th>
            <th className="pb-1 text-right font-medium">Matched</th>
            <th className="pb-1 text-right font-medium">Unmatched</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, m, u], i) => (
            <tr key={i} className="border-t border-line">
              <td className="max-w-32 truncate py-1 text-fg">{name}</td>
              <td className="py-1 text-right font-mono text-success tabular-nums">{formatNumber(m)}</td>
              <td className={`py-1 text-right font-mono tabular-nums ${u ? 'text-warning' : 'text-fg-muted'}`}>{formatNumber(u)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-fg-muted">
        Result: <strong className="text-fg">{formatNumber(stats.rows)}</strong> rows. Duplicate keys produce one row per matching pair.
      </p>
    </Section>
  )
}
