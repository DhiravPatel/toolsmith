import { useMemo, useState } from 'react'
import { AlertCircle, ArrowRightLeft, Download, FileDown, FileUp, Info, X } from 'lucide-react'
import { toast } from 'sonner'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar, ToolbarDivider } from '@/components/tool/Pane'
import { CopyButton, InputActions, OutputActions } from '@/components/tool/actions'
import { Segmented, Switch } from '@/components/ui/Field'
import { Badge, EmptyState, Notice, Stat } from '@/components/ui/misc'
import { Button, IconButton } from '@/components/ui/Button'
import { Dropzone } from '@/components/ui/Dropzone'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadBlob } from '@/lib/download'
import { baseName, formatBytes, errorMessage } from '@/lib/format'
import { bytesToBase64, decodeBinary, decodeText, detectMime, encodeText, hexPreview, toDataUrl, type BinaryDecodeResult } from './base64Lib'
import { ErrorSnippet, ImagePreview, KeyValue } from './shared'

const SAMPLE_TEXT = 'Hello, Toolsmith! 👋\nBase64 handles UTF-8 properly: café, naïve, 日本語, emoji 🚀.'
const SAMPLE_B64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAACT0lEQVR42hXMobJGUACF0f0AoiiKoiiKonCDkU4ygmCkk4wgSZIkSZLH+l5i3/nXAyzxl4g+ESERQyKmRCyJiIlYE7En4kjEmYgrEXcinkS8ifgSib9U9KkIqRhSMaVmSU1MzZqaPTVHas7UXKm5U/Gk4k3Fl/6CTPSZCJkYMjNlZslMzMyamT0zR2bOzFyZuTPzZOLNxJf9glz0uQi5GXIz5WbJTczNmps9N0duztxcublz8+TmzcWX/4JC9IUJhRkKMxVmKUwszFqYvTBHYc7CXIW5C/MU5i3MV/yCUvSlCaUZSjOVZilNLM1amr00R2nO0lyluUvzlOYtzVf+gkr0lQmVGSozVWapTKzMWpm9Mkdlzspclbkr81TmrcxX/YJa9LUJtRlqM9VmqU2szVqbvTZHbc7aXLW5a/PU5q3NV/+CRvSNCY0ZGjM1ZmlMbMzamL0xR2POxlyNuRvzNOZtzNf8glb0rQmtGVoztWZpTWzN2pq9NUdrztZcrblb87Tmbc3X/oJO9J0JnRk6M3Vm6UzszNqZvTNHZ87OXJ25O/N05u3M1/2CIPpgQjBDMFMwSzAxmDWYPZgjmDOYK5g7mCeYN5gv/IJR9KMIoxlGM41mGU0czTqafTTHaM7RXKO5R/OM5h3FN/6CWfSzCLMYZjPNZplNnM06m302x2zO2VyzuWfzzOKdxTf/gij6KEIUQxRTNEs0MZo1mj2aI5ozmiuaO4onijeKL/6CTfSbCJsYNjFtYtlE3MS6iX0TxybOTVybuDfxbOLdxLfpH1k3YnO1Ak4wAAAAAElFTkSuQmCC'

/** Show at most this many characters in the editor; copy/download always use the full text. */
const PREVIEW_CHARS = 400_000
const MAX_FILE = 25 * 1024 * 1024

type Mode = 'text' | 'file'
type Direction = 'encode' | 'decode'
type FileDirection = 'to-base64' | 'to-file'
type OutputView = 'base64' | 'data-url'

const textBytes = (s: string) => new Blob([s]).size

export default function Base64() {
  const [mode, setMode] = useToolState<Mode>('mode', 'text')
  const [direction, setDirection] = useToolState<Direction>('direction', 'encode')
  const [fileDirection, setFileDirection] = useToolState<FileDirection>('fileDirection', 'to-base64')
  const [urlSafe, setUrlSafe] = useToolState('urlSafe', false)
  const [wrap, setWrap] = useToolState('wrap', false)
  const [input, setInput] = useToolState('input', '')
  const [fileInput, setFileInput] = useToolState('fileInput', '')

  useHandoff((text) => {
    setMode('text')
    setInput(text)
  })

  const openDecodedAsFile = () => {
    setFileInput(input)
    setMode('file')
    setFileDirection('to-file')
  }

  const showEncodeOptions = (mode === 'text' && direction === 'encode') || (mode === 'file' && fileDirection === 'to-base64')

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Mode>
          label="Input type"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'text', label: 'Text' },
            { value: 'file', label: 'File' },
          ]}
        />
        {mode === 'text' ? (
          <Segmented<Direction>
            label="Direction"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'encode', label: 'Encode' },
              { value: 'decode', label: 'Decode' },
            ]}
          />
        ) : (
          <Segmented<FileDirection>
            label="Direction"
            value={fileDirection}
            onChange={setFileDirection}
            options={[
              { value: 'to-base64', label: 'File → Base64' },
              { value: 'to-file', label: 'Base64 → File' },
            ]}
          />
        )}
        {showEncodeOptions && (
          <>
            <ToolbarDivider />
            <Switch label="URL-safe" checked={urlSafe} onCheckedChange={setUrlSafe} className="gap-2" />
            <Switch label="Wrap at 76" checked={wrap} onCheckedChange={setWrap} className="gap-2" />
          </>
        )}
        {!showEncodeOptions && <span className="text-xs text-fg-subtle">Standard / URL-safe, padding and line breaks are detected automatically.</span>}
      </Toolbar>

      {mode === 'text' ? (
        <TextMode
          input={input}
          setInput={setInput}
          direction={direction}
          urlSafe={urlSafe}
          wrap={wrap}
          onSwap={(output) => {
            setInput(output)
            setDirection(direction === 'encode' ? 'decode' : 'encode')
          }}
          onOpenAsFile={openDecodedAsFile}
        />
      ) : fileDirection === 'to-base64' ? (
        <FileToBase64 urlSafe={urlSafe} wrap={wrap} />
      ) : (
        <Base64ToFile input={fileInput} setInput={setFileInput} />
      )}
    </ToolLayout>
  )
}

// ------------------------------------------------------------------ text

function TextMode({
  input,
  setInput,
  direction,
  urlSafe,
  wrap,
  onSwap,
  onOpenAsFile,
}: {
  input: string
  setInput: (v: string) => void
  direction: Direction
  urlSafe: boolean
  wrap: boolean
  onSwap: (output: string) => void
  onOpenAsFile: () => void
}) {
  const debounced = useDebounced(input, input.length > 200_000 ? 250 : 60)
  const result = useMemo(() => {
    if (!debounced) return null
    if (direction === 'encode') return { ok: true as const, text: encodeText(debounced, { urlSafe, wrap }), info: null }
    const r = decodeText(debounced)
    if (!r.ok) return r
    return { ok: true as const, text: r.text, info: r }
  }, [debounced, direction, urlSafe, wrap])

  const output = result?.ok ? result.text : ''
  const binary = result && !result.ok ? result.binary : undefined
  const sniffed = binary ? detectMime(binary) : null

  return (
    <>
      {result && !result.ok && !binary && (
        <Notice tone="danger" icon={<AlertCircle />} title="Invalid Base64">
          {result.error}
          {result.index !== undefined && <ErrorSnippet text={debounced} index={result.index} length={1} />}
        </Notice>
      )}
      {binary && (
        <Notice tone="info" icon={<Info />} title={`Decoded ${formatBytes(binary.length)} of binary data${sniffed ? ` — looks like a ${sniffed.label}` : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              It isn't UTF-8 text. First bytes: <code className="font-mono text-xs">{hexPreview(binary, 16)}</code>
            </span>
            <Button size="xs" variant="secondary" icon={<FileDown aria-hidden />} onClick={onOpenAsFile}>
              Open as file
            </Button>
          </div>
        </Notice>
      )}
      <Panes>
        <Pane
          title={direction === 'encode' ? 'Text' : 'Base64'}
          meta={input && <span>{formatBytes(textBytes(input))}</span>}
          actions={<InputActions value={input} onChange={setInput} sample={direction === 'encode' ? SAMPLE_TEXT : encodeText(SAMPLE_TEXT)} />}
        >
          <CodeEditor
            label={direction === 'encode' ? 'Text to encode' : 'Base64 to decode'}
            value={input}
            onChange={setInput}
            placeholder={direction === 'encode' ? 'Type or paste text to encode…' : 'Paste Base64 (standard or URL-safe, with or without padding)…'}
          />
        </Pane>
        <Pane
          title={direction === 'encode' ? 'Base64' : 'Text'}
          meta={
            result?.ok && (
              <>
                <span>{formatBytes(textBytes(output))}</span>
                {input && <span>({sizeChange(textBytes(input), textBytes(output))})</span>}
                {result.info && <Badge tone="neutral">{result.info.variant === 'url-safe' ? 'URL-safe' : 'Standard'}</Badge>}
                {result.info?.missingPadding && <Badge tone="info">No padding</Badge>}
              </>
            )
          }
          actions={
            <>
              <IconButton size="sm" label="Use output as input" disabled={!output} onClick={() => onSwap(output)}>
                <ArrowRightLeft aria-hidden />
              </IconButton>
              <OutputActions text={output} fileName={direction === 'encode' ? 'encoded.txt' : 'decoded.txt'} sendTo={direction === 'encode' ? ['url-encode', 'hash'] : ['json-formatter', 'text-stats', 'hash']} />
            </>
          }
        >
          <CodeEditor label={direction === 'encode' ? 'Base64 output' : 'Decoded text'} value={output} readOnly placeholder={direction === 'encode' ? 'Base64 appears here.' : 'Decoded text appears here.'} />
        </Pane>
      </Panes>
    </>
  )
}

function sizeChange(before: number, after: number): string {
  if (!before) return ''
  const pct = Math.round(((after - before) / before) * 100)
  return `${pct >= 0 ? '+' : ''}${pct}%`
}

// ---------------------------------------------------------- file → base64

interface LoadedFile {
  name: string
  type: string
  bytes: Uint8Array<ArrayBuffer>
}

function FileToBase64({ urlSafe, wrap }: { urlSafe: boolean; wrap: boolean }) {
  const [loaded, setLoaded] = useState<LoadedFile | null>(null)
  const [view, setView] = useToolState<OutputView>('fileView', 'base64')
  const [busy, setBusy] = useState(false)

  const load = async ([file]: File[]) => {
    if (file.size > MAX_FILE) {
      toast.error(`That file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_FILE)}.`)
      return
    }
    setBusy(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const type = file.type || detectMime(bytes)?.mime || 'application/octet-stream'
      setLoaded({ name: file.name, type, bytes })
    } catch (e) {
      toast.error(`Couldn't read the file: ${errorMessage(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const base64 = useMemo(() => (loaded ? bytesToBase64(loaded.bytes, { urlSafe, wrap }) : ''), [loaded, urlSafe, wrap])
  const dataUrl = useMemo(() => (loaded ? toDataUrl(loaded.bytes, loaded.type) : ''), [loaded])
  const isImage = Boolean(loaded?.type.startsWith('image/'))

  const output = view === 'base64' ? base64 : dataUrl
  const shown = output.length > PREVIEW_CHARS ? output.slice(0, PREVIEW_CHARS) : output

  return (
    <Panes>
      <Pane
        title="File"
        fill={false}
        meta={loaded && <span className="truncate">{loaded.name}</span>}
        actions={
          loaded && (
            <IconButton size="sm" label="Remove file" onClick={() => setLoaded(null)}>
              <X aria-hidden />
            </IconButton>
          )
        }
      >
        {!loaded ? (
          <div className="p-4">
            <Dropzone onFiles={load} disabled={busy} title="Drop any file to encode" hint={`Images, PDFs, fonts, anything up to ${formatBytes(MAX_FILE)}. Nothing is uploaded.`} />
          </div>
        ) : (
          <div className="flex h-full flex-col gap-3 p-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Original" value={formatBytes(loaded.bytes.length)} />
              <Stat label="Base64" value={formatBytes(base64.length)} />
              <Stat label="Change" value={sizeChange(loaded.bytes.length, base64.length)} className="col-span-2 sm:col-span-1" />
            </div>
            <dl className="rounded-lg border border-line">
              <KeyValue label="Name">{loaded.name}</KeyValue>
              <KeyValue label="Type">{loaded.type}</KeyValue>
            </dl>
            {isImage && <ImagePreview src={dataUrl} alt={`Preview of ${loaded.name}`} className="min-h-40 flex-1" />}
            <Dropzone compact onFiles={load} disabled={busy} title="Encode a different file" buttonLabel="Choose another" />
          </div>
        )}
      </Pane>
      <Pane
        title="Output"
        meta={loaded && <span>{output.length.toLocaleString()} chars</span>}
        actions={
          <>
            <Segmented<OutputView>
              label="Output format"
              value={view}
              onChange={setView}
              options={[
                { value: 'base64', label: 'Base64' },
                { value: 'data-url', label: 'Data URL' },
              ]}
            />
            <OutputActions text={output} fileName={loaded ? `${baseName(loaded.name)}.${view === 'base64' ? 'b64' : 'txt'}` : undefined} extra={loaded && view === 'base64' && <CopyButton text={dataUrl} label="Copy data URL" />} />
          </>
        }
        footer={output.length > PREVIEW_CHARS && <span>Showing the first {PREVIEW_CHARS.toLocaleString()} characters. Copy or download to get all {output.length.toLocaleString()}.</span>}
      >
        {loaded ? (
          <CodeEditor label={view === 'base64' ? 'Base64 of file' : 'Data URL of file'} value={shown} readOnly wrap />
        ) : (
          <EmptyState icon={<FileUp />} title="No file yet">
            Drop a file on the left to get its Base64 and a ready-to-paste data URL.
          </EmptyState>
        )}
      </Pane>
    </Panes>
  )
}

// ---------------------------------------------------------- base64 → file

const SOURCE_LABEL: Record<Extract<BinaryDecodeResult, { ok: true }>['source'], string> = {
  'data-url': 'from the data URL',
  magic: 'detected from file signature',
  text: 'valid UTF-8 text',
  unknown: 'unrecognised format',
}

function Base64ToFile({ input, setInput }: { input: string; setInput: (v: string) => void }) {
  const debounced = useDebounced(input, input.length > 200_000 ? 250 : 80)
  const result = useMemo(() => (debounced.trim() ? decodeBinary(debounced) : null), [debounced])
  const blob = useMemo(() => (result?.ok ? new Blob([result.bytes], { type: result.mime }) : null), [result])
  const previewUrl = useMemo(() => (result?.ok && result.mime.startsWith('image/') ? toDataUrl(result.bytes, result.mime) : null), [result])
  const [name, setName] = useState('decoded')

  const fileName = result?.ok ? `${name || 'decoded'}.${result.ext}` : ''

  return (
    <>
      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title="Can't decode">
          {result.error}
        </Notice>
      )}
      <Panes>
        <Pane title="Base64 or data URL" meta={input && <span>{formatBytes(textBytes(input))}</span>} actions={<InputActions value={input} onChange={setInput} sample={SAMPLE_B64} />}>
          <CodeEditor label="Base64 or data URL to decode" value={input} onChange={setInput} wrap placeholder="Paste Base64 or a data: URL (e.g. data:image/png;base64,iVBOR…)" />
        </Pane>
        <Pane title="Decoded file" fill={false} meta={result?.ok && <Badge tone="success">{result.label}</Badge>}>
          {!result?.ok || !blob ? (
            <EmptyState icon={<FileDown />} title="Paste Base64 to get a file">
              The file type is read from the data URL, or detected from its signature (PNG, JPEG, GIF, WebP, PDF, ZIP and more).
            </EmptyState>
          ) : (
            <div className="flex h-full flex-col gap-3 p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Stat label="Base64" value={formatBytes(textBytes(debounced))} />
                <Stat label="Decoded" value={formatBytes(result.bytes.length)} />
                <Stat label="Change" value={sizeChange(textBytes(debounced), result.bytes.length)} className="col-span-2 sm:col-span-1" />
              </div>
              <dl className="rounded-lg border border-line">
                <KeyValue label="MIME type" hint={SOURCE_LABEL[result.source]}>
                  {result.mime}
                </KeyValue>
                {result.variant && <KeyValue label="Alphabet">{result.variant === 'url-safe' ? 'URL-safe (- _)' : 'Standard (+ /)'}</KeyValue>}
                <KeyValue label="First bytes">{hexPreview(result.bytes, 16)}</KeyValue>
              </dl>
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-0 flex-1 items-center rounded-lg border border-line-strong bg-surface text-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
                  <span className="sr-only">File name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="h-9 min-w-0 flex-1 bg-transparent px-3 font-mono text-[13px] text-fg focus:outline-none" aria-label="File name" />
                  <span className="pr-3 font-mono text-[13px] text-fg-subtle">.{result.ext}</span>
                </label>
                <Button
                  variant="primary"
                  icon={<Download aria-hidden />}
                  onClick={() => {
                    if (!downloadBlob(blob, fileName)) toast.error('Your browser blocked the download.')
                  }}
                >
                  Download
                </Button>
              </div>
              {previewUrl && <ImagePreview src={previewUrl} alt="Decoded image preview" className="min-h-40 flex-1" />}
            </div>
          )}
        </Pane>
      </Panes>
    </>
  )
}
