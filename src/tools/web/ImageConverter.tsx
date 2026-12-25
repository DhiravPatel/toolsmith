import { useEffect, useRef, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Pane, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Button, IconButton } from '@/components/ui/Button'
import { Dropzone, useFilePicker } from '@/components/ui/Dropzone'
import { Segmented, Select, Slider } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/misc'
import { useToolState } from '@/hooks/useToolState'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadBlob } from '@/lib/download'
import { errorMessage, formatBytes, pluralize } from '@/lib/format'
import { cn } from '@/lib/cn'
import { convertImage, outputName, type ImageFormat, type ImageResult } from './image'

interface Item {
  id: number
  file: File
  url: string
}
type Done = (ImageResult & { url: string }) | { error: string }
const ACCEPT = 'image/*'

export default function ImageConverter() {
  const [format, setFormat] = useToolState<ImageFormat>('format', 'webp')
  const [quality, setQuality] = useToolState('quality', 80)
  const [max, setMax] = useToolState('max', '0')
  const [items, setItems] = useState<Item[]>([])
  const [done, setDone] = useState<Record<number, Done>>({})
  const nextId = useRef(0)
  const q = useDebounced(quality, 200)

  const add = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (images.length < files.length) toast.error(`${pluralize(files.length - images.length, 'file')} skipped because ${files.length - images.length === 1 ? 'it is' : 'they are'} not an image.`)
    setItems((old) => [...old, ...images.map((file) => ({ id: nextId.current++, file, url: URL.createObjectURL(file) }))])
  }
  const pick = useFilePicker(add, { accept: ACCEPT, multiple: true })

  useEffect(() => {
    let stale = false
    const made: string[] = []
    setDone({})
    void (async () => {
      // One at a time: large photos decode to hundreds of megabytes.
      for (const it of items) {
        let r: Done
        try {
          const out = await convertImage(it.url, { format, quality: q / 100, max: Number(max) })
          r = { ...out, url: URL.createObjectURL(out.blob) }
          made.push(r.url)
        } catch (e) {
          r = { error: errorMessage(e) }
        }
        if (stale) return made.forEach((u) => URL.revokeObjectURL(u))
        setDone((d) => ({ ...d, [it.id]: r }))
      }
    })()
    return () => {
      stale = true
      made.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [items, format, q, max])

  const remove = (it: Item) => {
    URL.revokeObjectURL(it.url)
    setItems((x) => x.filter((y) => y.id !== it.id))
  }
  const ready = items.flatMap((it) => {
    const r = done[it.id]
    return r && 'blob' in r ? [{ it, r }] : []
  })
  const before = ready.reduce((a, { it }) => a + it.file.size, 0)
  const after = ready.reduce((a, { r }) => a + r.blob.size, 0)

  return (
    <ToolLayout>
      <Toolbar className="gap-x-5 gap-y-3">
        <Segmented<ImageFormat>
          label="Convert to"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'webp', label: 'WebP' },
            { value: 'jpeg', label: 'JPEG' },
            { value: 'png', label: 'PNG' },
          ]}
        />
        <label className="flex items-center gap-2 text-[13px] font-medium text-fg">
          Longest side
          <Select value={max} onChange={(e) => setMax(e.target.value)} className="h-8 w-auto text-[13px]">
            <option value="0">Keep size</option>
            {[2560, 1920, 1280, 800, 400, 128].map((n) => (
              <option key={n} value={n}>
                {n} px
              </option>
            ))}
          </Select>
        </label>
        {format !== 'png' && (
          <div className="w-52">
            <Slider label="Quality" value={quality} min={10} max={100} onChange={setQuality} />
          </div>
        )}
      </Toolbar>
      {!items.length ? (
        <Dropzone accept={ACCEPT} multiple onFiles={add} title="Drop images to convert or shrink" hint="PNG, JPEG, WebP, GIF, SVG and more. Location and camera details are removed." className="flex-1" />
      ) : (
        <Pane
          title={pluralize(items.length, 'image')}
          meta={ready.length > 0 && `${formatBytes(before)} before, ${formatBytes(after)} after`}
          fill={false}
          className="min-h-72 flex-1"
          actions={
            <div className="flex gap-1.5">
              <Button size="xs" onClick={pick}>
                Add images
              </Button>
              <Button size="xs" variant="primary" disabled={!ready.length} onClick={() => ready.forEach(({ it, r }) => downloadBlob(r.blob, outputName(it.file.name, format)))}>
                {ready.length > 1 ? 'Download all' : 'Download'}
              </Button>
            </div>
          }
        >
          <ul>
            {items.map((it) => {
              const r = done[it.id]
              const ok = r && 'blob' in r ? r : null
              const change = ok ? Math.round((1 - ok.blob.size / it.file.size) * 100) : 0
              return (
                <li key={it.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3.5 py-3 last:border-b-0">
                  <img src={ok?.url ?? it.url} alt="" className="size-14 rounded border border-line bg-surface-2 object-contain" />
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-medium text-fg">{it.file.name}</p>
                    {!r && (
                      <p className="mt-1 flex items-center gap-2 text-[13px] text-fg-muted">
                        <Spinner className="size-3.5" /> Converting…
                      </p>
                    )}
                    {r && 'error' in r && <p className="mt-0.5 text-[13px] text-danger">{r.error}</p>}
                    {ok && (
                      <p className="mt-0.5 text-[13px] text-fg-muted">
                        {ok.width} × {ok.height}, {formatBytes(it.file.size)} → {formatBytes(ok.blob.size)}{' '}
                        <span className={cn('font-medium', change > 0 ? 'text-success' : 'text-warning')}>{change > 0 ? `${change}% smaller` : change < 0 ? `${-change}% larger` : 'same size'}</span>
                      </p>
                    )}
                  </div>
                  {ok && (
                    <div className="flex items-center">
                      {ok.blob.size < 100_000 && <DataUrlButton blob={ok.blob} />}
                      <IconButton size="sm" label={`Download ${outputName(it.file.name, format)}`} onClick={() => downloadBlob(ok.blob, outputName(it.file.name, format))}>
                        <Download aria-hidden />
                      </IconButton>
                    </div>
                  )}
                  <IconButton size="sm" label={`Remove ${it.file.name}`} onClick={() => remove(it)}>
                    <Trash2 aria-hidden />
                  </IconButton>
                </li>
              )
            })}
          </ul>
        </Pane>
      )}
    </ToolLayout>
  )
}

function DataUrlButton({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const r = new FileReader()
    r.onload = () => setUrl(String(r.result))
    r.readAsDataURL(blob)
    return () => {
      r.onload = null
    }
  }, [blob])
  return <CopyButton text={url} label="Copy as data URL" disabled={!url} />
}
