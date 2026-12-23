import { useMemo } from 'react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { InputActions } from '@/components/tool/actions'
import { Switch } from '@/components/ui/Field'
import { Stat } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatBytes, formatNumber } from '@/lib/format'
import { cn } from '@/lib/cn'
import { CHAR_LIMITS, computeStats, formatDuration, limitUsage, topWords, type TextStats as Stats } from './statsLib'

const SAMPLE = `Toolsmith keeps your data on your device. Every tool runs entirely in the browser, so nothing you paste is ever uploaded.

Counting words sounds simple, but text is messy: emoji like 👩🏽‍💻 are several code points, accented letters can be one or two, and a "character" means different things to a tweet, a database column and a UTF-8 byte buffer.

This counter shows all of them at once — plus reading time, speaking time and the words you use most.`

function SectionTitle({ children }: { children: string }) {
  return <h3 className="mb-2 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{children}</h3>
}

function LimitRow({ label, limit, used, unit }: { label: string; limit: number; used: number; unit: string }) {
  const over = used > limit
  const pct = Math.min(100, (used / limit) * 100)
  const left = limit - used
  return (
    <li className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="truncate text-fg">{label}</span>
        <span className={cn('shrink-0 font-mono text-xs tabular-nums', over ? 'font-semibold text-danger' : left <= limit * 0.1 ? 'text-warning' : 'text-fg-muted')}>
          {over ? `${formatNumber(-left)} over` : `${formatNumber(left)} left`} · {formatNumber(limit)} {unit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label={`${label} usage`} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
        <div className={cn('h-full rounded-full transition-[width]', over ? 'bg-danger' : pct >= 90 ? 'bg-warning' : 'bg-accent')} style={{ width: `${pct}%` }} />
      </div>
    </li>
  )
}

function StatGrid({ s }: { s: Stats }) {
  const items: [string, string][] = [
    ['Words', formatNumber(s.words)],
    ['Characters', formatNumber(s.characters)],
    ['No spaces', formatNumber(s.charactersNoSpaces)],
    ['Graphemes', formatNumber(s.graphemes)],
    ['Sentences', formatNumber(s.sentences)],
    ['Paragraphs', formatNumber(s.paragraphs)],
    ['Lines', formatNumber(s.lines)],
    ['UTF-8 bytes', s.bytesUtf8 < 1024 ? formatNumber(s.bytesUtf8) : `${formatNumber(s.bytesUtf8)} (${formatBytes(s.bytesUtf8)})`],
    ['UTF-16 units', formatNumber(s.utf16Units)],
    ['Avg word length', s.avgWordLength ? s.avgWordLength.toFixed(1) : '0'],
    ['Reading time', formatDuration(s.readingSeconds)],
    ['Speaking time', formatDuration(s.speakingSeconds)],
  ]
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <Stat key={label} label={label} value={value} />
      ))}
    </div>
  )
}

export default function TextStats() {
  const [input, setInput] = useToolState('input', '')
  const [excludeStop, setExcludeStop] = useToolState('excludeStop', true)
  useHandoff(setInput)

  const debounced = useDebounced(input, input.length > 200_000 ? 300 : 60)
  const stats = useMemo(() => computeStats(debounced), [debounced])
  const words = useMemo(() => topWords(debounced, 10, excludeStop), [debounced, excludeStop])
  const maxCount = words[0]?.count ?? 1

  return (
    <ToolLayout>
      <Panes>
        <Pane title="Text" meta={input && <span>{formatNumber(stats.words)} words</span>} actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} accept=".txt,.md,text/plain" />}>
          <CodeEditor label="Text to analyse" value={input} onChange={setInput} wrap gutters={false} placeholder="Type or paste text to count words, characters, bytes and more…" />
        </Pane>
        <Pane title="Statistics" fill={false} bodyClassName="p-3.5">
          <div className="space-y-6">
            <StatGrid s={stats} />

            <section aria-labelledby="ts-top">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 id="ts-top" className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
                  Top words
                </h3>
                <Switch label="Hide stop words" checked={excludeStop} onCheckedChange={setExcludeStop} className="gap-2 [&_label]:text-xs" />
              </div>
              {words.length === 0 ? (
                <p className="text-sm text-fg-subtle">Frequent words appear here as you type.</p>
              ) : (
                <ol className="space-y-1.5">
                  {words.map((w) => (
                    <li key={w.word} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-[13px]">
                      <span className="truncate font-medium text-fg" title={w.word}>
                        {w.word}
                      </span>
                      <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                        <span className="block h-full rounded-full bg-accent/70" style={{ width: `${(w.count / maxCount) * 100}%` }} />
                      </span>
                      <span className="font-mono text-xs text-fg-muted tabular-nums">{formatNumber(w.count)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section>
              <SectionTitle>Character limits</SectionTitle>
              <ul className="space-y-3">
                {CHAR_LIMITS.map((l) => (
                  <LimitRow key={l.id} label={l.label} limit={l.limit} used={limitUsage(stats, l)} unit={l.unit === 'words' ? 'words' : 'chars'} />
                ))}
              </ul>
            </section>
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
