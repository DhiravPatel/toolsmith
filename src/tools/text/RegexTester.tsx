import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { Decoration, EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'
import { AlertCircle, BookOpen, Hourglass, ListTree, Replace, SearchX } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton, InputActions, OutputActions } from '@/components/tool/actions'
import { Input, Segmented } from '@/components/ui/Field'
import { Badge, EmptyState, Notice, Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { formatNumber, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { ALL_FLAGS, captureGroupNames, CHEAT_SHEET, COMMON_PATTERNS, compile, expandReplacement, FLAG_INFO, flagSupported, normalizeFlags, parseJsLiteral, toJsLiteral, type Flag, type MatchInfo, type MatchResult, type WorkerRequest, type WorkerResponse } from './regexLib'

const SAMPLE_TEXT = `Order #1042 placed 2026-03-14 by ada@example.com (IP 192.168.1.20)
Order #1043 placed 2026-03-15 by grace.hopper@navy.mil (IP 10.0.0.7)
Refund #0987 issued 2026-02-28 to alan@turing.org.uk
Visit https://example.com/orders?id=1042 for details.`
const SAMPLE_PATTERN = '(?<kind>Order|Refund) #(?<id>\\d+)'

/** Highlighted matches and listed matches are capped to keep the editor fast. */
const HIGHLIGHT_CAP = 5000
const LIST_CAP = 500
const TIMEOUT_MS = 2000

type Tab = 'matches' | 'replace' | 'cheatsheet'
const TAB_TITLES: Record<Tab, string> = { matches: 'Matches', replace: 'Replace', cheatsheet: 'Cheat sheet' }

type Done = { status: 'done'; result: MatchResult; replaced: string | null; ms: number; textLength: number }
type Outcome = Done | { status: 'timeout' } | { status: 'error'; error: string }
type RunState = { status: 'idle' } | { status: 'running'; prev?: Done } | Outcome
type Job = Omit<WorkerRequest, 'id'>

/** Runs matching in a Web Worker; a stuck job (catastrophic backtracking) is terminated. */
function useRegexWorker(job: Job | null): RunState {
  const workerRef = useRef<Worker | null>(null)
  const idRef = useRef(0)
  // Outcome of the latest finished job, tagged with that job; the last success is kept for display while running.
  const [finished, setFinished] = useState<{ job: Job; outcome: Outcome } | null>(null)
  const [lastDone, setLastDone] = useState<Done | undefined>(undefined)

  useEffect(() => () => workerRef.current?.terminate(), [])

  useEffect(() => {
    if (!job) return
    const id = ++idRef.current
    let busy = true
    const worker = (workerRef.current ??= new Worker(new URL('./regex.worker.ts', import.meta.url), { type: 'module' }))
    const kill = () => {
      worker.terminate()
      if (workerRef.current === worker) workerRef.current = null
    }
    const finish = (outcome: Outcome) => {
      busy = false
      clearTimeout(timer)
      setFinished({ job, outcome })
      if (outcome.status === 'done') setLastDone(outcome)
    }
    const started = performance.now()
    const timer = setTimeout(() => {
      kill()
      finish({ status: 'timeout' })
    }, TIMEOUT_MS)
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      const res = e.data
      if (res.id !== id) return
      finish(res.ok ? { status: 'done', result: res.result, replaced: res.replaced, ms: performance.now() - started, textLength: job.text.length } : { status: 'error', error: res.error })
    }
    const onError = (e: ErrorEvent) => {
      e.preventDefault()
      kill()
      finish({ status: 'error', error: e.message || 'The regex worker crashed.' })
    }
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage({ ...job, id } satisfies WorkerRequest)
    return () => {
      clearTimeout(timer)
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      // A newer job supersedes this one: don't wait for a possibly stuck worker.
      if (busy) kill()
    }
  }, [job])

  if (!job) return { status: 'idle' }
  if (finished?.job === job) return finished.outcome
  return { status: 'running', prev: lastDone }
}

const markA = Decoration.mark({ class: 'cm-rx-a' })
const markB = Decoration.mark({ class: 'cm-rx-b' })
const highlightTheme = EditorView.theme({
  '.cm-rx-a': { backgroundColor: 'color-mix(in srgb, var(--accent) 24%, transparent)', borderRadius: '2px', boxShadow: '0 -1px 0 color-mix(in srgb, var(--accent) 55%, transparent) inset' },
  '.cm-rx-b': { backgroundColor: 'color-mix(in srgb, var(--info) 24%, transparent)', borderRadius: '2px', boxShadow: '0 -1px 0 color-mix(in srgb, var(--info) 55%, transparent) inset' },
})

/** Decorations for matches; shown only while the editor holds the text they were computed for. */
function highlightExtension(matches: MatchInfo[], textLength: number): Extension[] {
  const ranges = []
  for (let i = 0; i < matches.length && ranges.length < HIGHLIGHT_CAP; i++) {
    const m = matches[i]
    if (m.end > m.index) ranges.push((i % 2 === 0 ? markA : markB).range(m.index, m.end))
  }
  const set = Decoration.set(ranges, true)
  return [highlightTheme, EditorView.decorations.of((view) => (view.state.doc.length === textLength ? set : Decoration.none))]
}

function FlagToggles({ flags, onChange }: { flags: string; onChange: (f: string) => void }) {
  const supported = useMemo(() => ALL_FLAGS.filter(flagSupported), [])
  const toggle = (f: Flag) => {
    const set = new Set(flags.split(''))
    if (set.has(f)) set.delete(f)
    else {
      set.add(f)
      if (f === 'u') set.delete('v')
      if (f === 'v') set.delete('u')
    }
    onChange(normalizeFlags([...set].join('')))
  }
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Flags">
      {supported.map((f) => {
        const on = flags.includes(f)
        return (
          <button
            key={f}
            type="button"
            aria-pressed={on}
            title={FLAG_INFO[f]}
            aria-label={`${f} flag: ${FLAG_INFO[f]}`}
            onClick={() => toggle(f)}
            className={cn('h-7 w-7 rounded-md font-mono text-[13px] font-semibold transition-colors', on ? 'bg-accent-soft text-accent-soft-fg ring-1 ring-accent/30 ring-inset' : 'text-fg-subtle hover:bg-surface-2 hover:text-fg')}
          >
            {f}
          </button>
        )
      })}
    </div>
  )
}

function MatchList({ result, names }: { result: MatchResult; names: (string | undefined)[] }) {
  const shown = result.matches.slice(0, LIST_CAP)
  if (!result.total)
    return (
      <EmptyState icon={<SearchX />} title="No matches">
        The pattern is valid but matches nothing in the test text.
      </EmptyState>
    )
  return (
    <div className="space-y-2 p-3">
      {(result.total > shown.length || result.totalCapped) && (
        <p className="px-1 text-xs text-fg-subtle">
          Showing the first {formatNumber(shown.length)} of {formatNumber(result.total)}
          {result.totalCapped ? '+' : ''} matches.
        </p>
      )}
      <ol className="space-y-2">
        {shown.map((m, i) => {
          return (
            <li key={`${m.index}-${i}`} className="rounded-xl border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs">
                <span className={cn('size-2 shrink-0 rounded-full', i % 2 === 0 ? 'bg-accent' : 'bg-info')} aria-hidden />
                <span className="font-semibold text-fg">Match {i + 1}</span>
                <span className="text-fg-subtle tabular-nums">
                  index {formatNumber(m.index)}–{formatNumber(m.end)}
                </span>
                <span className="ml-auto">
                  <CopyButton text={m.text} size="xs" label={`Copy match ${i + 1}`} />
                </span>
              </div>
              <div className="px-3 py-2">
                <code className="block font-mono text-[13px] break-all whitespace-pre-wrap text-fg">{m.text === '' ? <span className="text-fg-subtle italic">(empty match)</span> : m.text}</code>
                {m.groups.length > 0 && (
                  <table className="mt-2 w-full text-xs">
                    <tbody>
                      {m.groups.map((g, gi) => (
                        <tr key={gi} className="border-t border-line first:border-t-0">
                          <th scope="row" className="w-24 py-1 pr-2 text-left align-top font-mono font-medium whitespace-nowrap text-fg-muted">
                            ${gi + 1}
                            {names[gi] && <span className="ml-1 text-accent">&lt;{names[gi]}&gt;</span>}
                          </th>
                          <td className="py-1 font-mono break-all whitespace-pre-wrap text-fg">{g === undefined ? <span className="text-fg-subtle italic">undefined</span> : g === '' ? <span className="text-fg-subtle italic">(empty)</span> : g}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function CheatSheet({ onInsert, onUse }: { onInsert: (token: string) => void; onUse: (pattern: string, flags: string) => void }) {
  return (
    <div className="space-y-5 p-3.5">
      <section>
        <h3 className="mb-2 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">Common patterns</h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {COMMON_PATTERNS.map((p) => (
            <button key={p.name} type="button" onClick={() => onUse(p.pattern, p.flags)} className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-[13px] font-medium text-fg transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent-soft-fg" title={`/${p.pattern}/${p.flags}`}>
              {p.name}
            </button>
          ))}
        </div>
      </section>
      {CHEAT_SHEET.map((sec) => (
        <section key={sec.title}>
          <h3 className="mb-1.5 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">{sec.title}</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {sec.items.map((it) => (
              <li key={it.token}>
                <button type="button" onClick={() => onInsert(it.token)} className="flex w-full items-center gap-3 px-3 py-1.5 text-left text-[13px] hover:bg-surface-2" title="Insert at cursor">
                  <code className="w-28 shrink-0 font-mono font-semibold text-[var(--syn-keyword)]">{it.token}</code>
                  <span className="text-fg-muted">{it.desc}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default function RegexTester() {
  const [pattern, setPattern] = useToolState('pattern', '')
  const [flags, setFlags] = useToolState('flags', 'gm')
  const [rawText, setText] = useToolState('text', '')
  const [replacement, setReplacement] = useToolState('replacement', '')
  const [tab, setTab] = useToolState<Tab>('tab', 'matches')
  useHandoff(setText)
  const patternRef = useRef<HTMLInputElement>(null)

  // CodeMirror normalises line breaks to \n; match on the same text so offsets line up.
  const text = useMemo(() => rawText.replace(/\r\n?/g, '\n'), [rawText])
  const compiled = useMemo(() => (pattern ? compile(pattern, flags) : null), [pattern, flags])

  const dPattern = useDebounced(pattern, 120)
  const dFlags = useDebounced(flags, 60)
  const dText = useDebounced(text, text.length > 100_000 ? 300 : 120)
  const dReplacement = useDebounced(replacement, 120)
  const job = useMemo(() => {
    if (!dPattern || !compile(dPattern, dFlags).ok) return null
    return { pattern: dPattern, flags: dFlags, text: dText, replacement: tab === 'replace' ? dReplacement : null, detailCap: HIGHLIGHT_CAP }
  }, [dPattern, dFlags, dText, dReplacement, tab])
  const state = useRegexWorker(job)
  const done = state.status === 'done' ? state : state.status === 'running' ? state.prev : undefined

  const extensions = useMemo(() => (done && job ? highlightExtension(done.result.matches, done.textLength) : undefined), [done, job])

  const insertToken = (token: string) => {
    const el = patternRef.current
    const start = el?.selectionStart ?? pattern.length
    const end = el?.selectionEnd ?? pattern.length
    setPattern(pattern.slice(0, start) + token + pattern.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const onPatternPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const lit = parseJsLiteral(e.clipboardData.getData('text'))
    if (lit && e.currentTarget.value === '') {
      e.preventDefault()
      setPattern(lit.pattern)
      setFlags(lit.flags)
    }
  }

  const firstMatchPreview = useMemo(() => {
    if (!done?.result.matches[0] || tab !== 'replace') return null
    return expandReplacement(replacement, done.result.matches[0], text)
  }, [done, replacement, text, tab])

  const matchCount = done ? done.result.total : 0
  const groupNames = useMemo(() => captureGroupNames(pattern), [pattern])

  return (
    <ToolLayout>
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-2 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <div className={cn('flex min-w-0 flex-1 basis-72 items-center rounded-lg border bg-surface font-mono text-[14px] focus-within:ring-2 focus-within:ring-accent/25', compiled && !compiled.ok ? 'border-danger' : 'border-line-strong focus-within:border-accent')}>
            <span className="pl-3 text-fg-subtle select-none" aria-hidden>
              /
            </span>
            <label htmlFor="rx-pattern" className="sr-only">
              Regular expression pattern
            </label>
            <input
              id="rx-pattern"
              ref={patternRef}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              onPaste={onPatternPaste}
              placeholder="Enter a pattern, e.g. (\d{4})-(\d{2})"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={compiled && !compiled.ok ? true : undefined}
              className="h-9 min-w-0 flex-1 bg-transparent px-1 text-fg placeholder:font-sans placeholder:text-[13px] placeholder:text-fg-subtle focus:outline-none"
            />
            <span className="pr-3 text-fg-subtle select-none" aria-hidden>
              /{normalizeFlags(flags)}
            </span>
          </div>
          <FlagToggles flags={flags} onChange={setFlags} />
          <CopyButton text={() => toJsLiteral(pattern, flags)} label="Copy as JS literal" withText disabled={!pattern || !compiled?.ok} />
        </div>
      </div>

      {compiled && !compiled.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title="Invalid regular expression">
          {compiled.error}
        </Notice>
      )}
      {state.status === 'timeout' && (
        <Notice tone="warning" icon={<Hourglass />} title="Pattern took too long">
          Matching was stopped after {TIMEOUT_MS / 1000} seconds. The pattern probably causes catastrophic backtracking — look for nested quantifiers like <code className="font-mono">(a+)+</code> or overlapping alternatives, and make it more specific.
        </Notice>
      )}
      {state.status === 'error' && (
        <Notice tone="danger" icon={<AlertCircle />} title="Matching failed">
          {state.error}
        </Notice>
      )}

      <Panes>
        <Pane
          title="Test text"
          meta={
            job && done ? (
              <>
                <Badge tone={matchCount ? 'accent' : 'neutral'}>
                  {pluralize(matchCount, 'match', 'matches')}
                  {done.result.totalCapped ? '+' : ''}
                </Badge>
                <span className="tabular-nums">{done.ms < 1 ? '<1' : Math.round(done.ms)} ms</span>
                {matchCount > HIGHLIGHT_CAP && <span>· first {formatNumber(HIGHLIGHT_CAP)} highlighted</span>}
                {state.status === 'running' && <Spinner className="size-3" />}
              </>
            ) : null
          }
          actions={
            <InputActions
              value={rawText}
              onChange={setText}
              sample={() => {
                if (!pattern) setPattern(SAMPLE_PATTERN)
                return SAMPLE_TEXT
              }}
            />
          }
        >
          <CodeEditor label="Test text" value={text} onChange={setText} extensions={extensions} placeholder="Paste text to test the pattern against…" />
        </Pane>

        <Pane
          title={TAB_TITLES[tab]}
          fill={tab === 'replace'}
          actions={
            <Segmented<Tab>
              label="Panel"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'matches', label: <><ListTree aria-hidden /> Matches</>, title: 'Matches and capture groups' },
                { value: 'replace', label: <><Replace aria-hidden /> Replace</>, title: 'Replace matches' },
                { value: 'cheatsheet', label: <><BookOpen aria-hidden /> Reference</>, title: 'Cheat sheet and common patterns' },
              ]}
            />
          }
        >
          {tab === 'cheatsheet' ? (
            <CheatSheet
              onInsert={insertToken}
              onUse={(p, f) => {
                setPattern(p)
                setFlags(f)
              }}
            />
          ) : tab === 'replace' ? (
            <div className="flex h-full flex-col">
              <div className="space-y-1.5 border-b border-line p-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="rx-replacement" className="block text-[13px] font-medium text-fg">
                    Replace with
                  </label>
                  <span className="flex items-center">
                    <OutputActions text={job ? (done?.replaced ?? '') : ''} fileName="replaced.txt" sendTo={['text-diff', 'line-tools']} />
                  </span>
                </div>
                <Input id="rx-replacement" value={replacement} onChange={(e) => setReplacement(e.target.value)} className="font-mono" placeholder="e.g. $<id>: $1 — $& is the whole match, $$ a literal $" spellCheck={false} />
                <p className="text-xs text-fg-subtle">
                  {firstMatchPreview !== null ? (
                    <>
                      First match becomes <code className="rounded bg-surface-2 px-1 font-mono text-fg">{firstMatchPreview || '(empty)'}</code>
                    </>
                  ) : (
                    'Use $1, $2… for numbered groups, $<name> for named groups and $& for the whole match.'
                  )}
                </p>
              </div>
              <div className="relative min-h-0 flex-1">
                <div className="absolute inset-0">
                  <CodeEditor label="Replacement result" value={job ? (done?.replaced ?? '') : ''} readOnly placeholder={pattern ? 'The text with replacements appears here.' : 'Enter a pattern to see the replaced text.'} />
                </div>
              </div>
            </div>
          ) : !pattern ? (
            <EmptyState icon={<ListTree />} title="Matches and groups">
              Enter a pattern above and some test text. Every match, its position and its capture groups are listed here.
            </EmptyState>
          ) : done && job ? (
            <MatchList result={done.result} names={groupNames} />
          ) : null}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
