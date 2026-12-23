import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, FileText, Info, X, XCircle } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Input, Segmented, Select, Switch } from '@/components/ui/Field'
import { Badge, Notice, Spinner } from '@/components/ui/misc'
import { Dropzone } from '@/components/ui/Dropzone'
import { Button, IconButton } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage, formatBytes } from '@/lib/format'
import { cn } from '@/lib/cn'
import { HASH_ALGOS, HASH_BITS, MAX_WEBCRYPTO_FILE, digestAll, encodeDigest, findMatches, guessAlgo, hashFile, parseKey, utf8, type HashAlgo, type OutputEncoding } from './hash'

const SAMPLE = 'The quick brown fox jumps over the lazy dog'

type Mode = 'text' | 'file'
type KeyFormat = 'text' | 'hex' | 'base64'
type Digests = Partial<Record<HashAlgo, Uint8Array>>

export default function HashGenerator() {
  const [mode, setMode] = useToolState<Mode>('mode', 'text')
  const [input, setInput] = useToolState('input', '')
  const [encoding, setEncoding] = useToolState<OutputEncoding>('encoding', 'hex')
  const [hmac, setHmac] = useToolState('hmac', false)
  const [keyText, setKeyText] = useToolState('key', '')
  const [keyFormat, setKeyFormat] = useToolState<KeyFormat>('keyFormat', 'text')
  const [compare, setCompare] = useToolState('compare', '')
  const [file, setFile] = useState<File | null>(null)
  useHandoff((t) => {
    setMode('text')
    setInput(t)
  })

  const keyResult = useMemo(() => {
    if (!hmac) return { key: undefined, error: null }
    try {
      return { key: parseKey(keyText, keyFormat), error: null }
    } catch (e) {
      return { key: undefined, error: errorMessage(e) }
    }
  }, [hmac, keyText, keyFormat])
  const key = useDebounced(keyResult.key, 150)

  const text = useDebounced(input, input.length > 1_000_000 ? 300 : 60)
  const textDigests = useTextDigests(mode === 'text' ? text : null, key)
  const fileState = useFileDigests(mode === 'file' ? file : null, key)

  const digests: Digests | null = mode === 'text' ? textDigests : fileState.digests
  const matches = useMemo(() => (digests && compare.trim() ? findMatches(compare, digests) : []), [digests, compare])
  const expectedAlgo = guessAlgo(compare)

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Mode>
          label="Input"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'text', label: 'Text' },
            { value: 'file', label: 'File' },
          ]}
        />
        <Segmented<OutputEncoding>
          label="Output encoding"
          value={encoding}
          onChange={setEncoding}
          options={[
            { value: 'hex', label: 'hex' },
            { value: 'HEX', label: 'HEX' },
            { value: 'base64', label: 'Base64' },
          ]}
        />
        <ToolbarDivider />
        <Switch label="HMAC" checked={hmac} onCheckedChange={setHmac} className="gap-2" />
        {hmac && (
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md">
            <Input value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder="Secret key" aria-label="HMAC secret key" aria-invalid={keyResult.error ? true : undefined} className="h-8 font-mono text-[13px]" spellCheck={false} autoComplete="off" />
            <Select value={keyFormat} onChange={(e) => setKeyFormat(e.target.value as KeyFormat)} aria-label="Key format" className="h-8 w-auto text-[13px]">
              <option value="text">UTF-8</option>
              <option value="hex">Hex</option>
              <option value="base64">Base64</option>
            </Select>
          </div>
        )}
      </Toolbar>

      {keyResult.error && (
        <Notice tone="danger" icon={<AlertCircle />} title="Invalid HMAC key">
          {keyResult.error}
        </Notice>
      )}

      <Panes className="grid-cols-1">
        {mode === 'text' ? (
          <Pane
            title="Text"
            meta={input && <span>{formatBytes(utf8(input).length)} UTF-8</span>}
            actions={<InputActions value={input} onChange={setInput} sample={SAMPLE} />}
          >
            <CodeEditor label="Text to hash" value={input} onChange={setInput} placeholder="Type or paste text. It is hashed as UTF-8 bytes, exactly as typed (including trailing newlines)." />
          </Pane>
        ) : (
          <Pane title="File" meta={file && <span className="truncate">{file.name}</span>} fill={false} bodyClassName="p-4">
            {file ? <FileCard file={file} state={fileState} onClear={() => setFile(null)} /> : <Dropzone onFiles={([f]) => setFile(f)} title="Drop a file to hash" hint={`Hashed locally in your browser. MD5 streams any size; SHA needs the whole file in memory (up to ${formatBytes(MAX_WEBCRYPTO_FILE)}).`} className="h-full" />}
          </Pane>
        )}

        <Pane
          title={hmac ? 'HMAC digests' : 'Digests'}
          meta={compare.trim() && digests ? matches.length ? <Badge tone="success"><CheckCircle2 className="size-3" aria-hidden /> Match: {matches.join(', ')}</Badge> : <Badge tone="danger"><XCircle className="size-3" aria-hidden /> No match</Badge> : null}
          fill={false}
          bodyClassName="p-4"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="hash-compare" className="block text-[13px] font-medium text-fg">
                Compare with
              </label>
              <Input id="hash-compare" value={compare} onChange={(e) => setCompare(e.target.value)} placeholder="Paste an expected hash (hex or Base64) to verify" className="font-mono text-[13px]" spellCheck={false} autoComplete="off" />
              {compare.trim() && digests && !matches.length && (
                <p className="text-xs text-fg-subtle">{expectedAlgo ? `Looks like ${expectedAlgo} (${HASH_BITS[expectedAlgo]} bits) — the ${expectedAlgo} digest below is different.` : 'Does not match any digest below (hex is compared case-insensitively).'}</p>
              )}
            </div>
            {mode === 'text' && !input && <p className="text-[13px] text-fg-muted">Digests of empty input are shown below. Type text on the left to hash it.</p>}
            {mode === 'file' && !file && <p className="text-[13px] text-fg-muted">Choose a file to see its digests.</p>}
            <ul className="space-y-2">
              {HASH_ALGOS.map((algo) => {
                const d = digests?.[algo]
                const value = d ? encodeDigest(d, encoding) : ''
                const matched = matches.includes(algo)
                const skipped = mode === 'file' && fileState.skippedSha && algo !== 'MD5'
                return (
                  <li key={algo} className={cn('rounded-xl border bg-surface px-3 py-2.5', matched ? 'border-success ring-1 ring-success/30' : 'border-line')}>
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-fg">{hmac ? `HMAC-${algo}` : algo}</span>
                      <span className="text-[11px] text-fg-subtle">{HASH_BITS[algo]} bits</span>
                      {algo === 'MD5' || algo === 'SHA-1' ? <Badge tone="warning">not collision-safe</Badge> : null}
                      {matched && <Badge tone="success">match</Badge>}
                      <span className="ml-auto">
                        <CopyButton text={value} size="xs" label={`Copy ${algo}`} disabled={!value} />
                      </span>
                    </div>
                    <p className={cn('mt-1 font-mono text-[12.5px] break-all', value ? 'text-fg' : 'text-fg-subtle')}>{skipped ? `Skipped — file is over ${formatBytes(MAX_WEBCRYPTO_FILE)}` : value || '—'}</p>
                  </li>
                )
              })}
            </ul>
          </div>
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function useTextDigests(text: string | null, key: Uint8Array | undefined): Digests | null {
  const [digests, setDigests] = useState<Digests | null>(null)
  useEffect(() => {
    if (text === null) return
    let cancelled = false
    digestAll(utf8(text), key).then((d) => {
      if (!cancelled) setDigests(d)
    })
    return () => {
      cancelled = true
    }
  }, [text, key])
  return text === null ? null : digests
}

interface FileState {
  digests: Digests | null
  progress: number
  busy: boolean
  error: string | null
  skippedSha: boolean
}

const IDLE: FileState = { digests: null, progress: 0, busy: false, error: null, skippedSha: false }

function useFileDigests(file: File | null, key: Uint8Array | undefined): FileState {
  // Results are tagged with the file + key they belong to, so a stale result is never shown.
  const [state, setState] = useState<FileState & { file: File | null; key: Uint8Array | undefined }>({ ...IDLE, file: null, key: undefined })
  const lastTick = useRef(0)
  useEffect(() => {
    if (!file) return
    const ctrl = new AbortController()
    const tag = { file, key }
    hashFile(file, {
      key,
      signal: ctrl.signal,
      onProgress: ({ done, total }) => {
        const now = performance.now()
        if (now - lastTick.current < 50 && done < total) return
        lastTick.current = now
        setState({ ...IDLE, busy: true, progress: total ? done / total : 1, ...tag })
      },
    })
      .then(({ digests, skippedSha }) => {
        if (!ctrl.signal.aborted) setState({ ...IDLE, digests, progress: 1, skippedSha, ...tag })
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setState({ ...IDLE, error: `Could not read the file: ${errorMessage(e)}`, ...tag })
      })
    return () => ctrl.abort()
  }, [file, key])
  if (!file) return IDLE
  if (state.file !== file || state.key !== key) return { ...IDLE, busy: true }
  return state
}

function FileCard({ file, state, onClear }: { file: File; state: FileState; onClear: () => void }) {
  const pct = Math.round(state.progress * 100)
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-surface text-fg-muted ring-1 ring-line">
          <FileText className="size-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-fg">{file.name}</p>
          <p className="text-xs text-fg-muted">
            {formatBytes(file.size)}
            {file.type && ` · ${file.type}`}
            {file.lastModified ? ` · modified ${new Date(file.lastModified).toLocaleString()}` : ''}
          </p>
        </div>
        <IconButton size="sm" label="Remove file" onClick={onClear}>
          <X aria-hidden />
        </IconButton>
      </div>

      {state.busy && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center gap-2 text-[13px] text-fg-muted">
            <Spinner className="size-4" /> Hashing… {pct}%
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Hashing progress">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {state.error && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {state.error}
        </Notice>
      )}
      {state.skippedSha && (
        <Notice tone="warning" icon={<Info />} title="Only MD5 was computed">
          Web Crypto has no streaming API, so SHA digests need the whole file in memory. Files over {formatBytes(MAX_WEBCRYPTO_FILE)} are hashed with MD5 only (streamed in chunks).
        </Notice>
      )}
      {!state.busy && state.digests && (
        <Notice tone="success" icon={<CheckCircle2 />}>
          Hashed {formatBytes(file.size)} locally — the file never left your device.
        </Notice>
      )}
      <Button size="sm" onClick={onClear}>
        Hash another file
      </Button>
    </div>
  )
}
