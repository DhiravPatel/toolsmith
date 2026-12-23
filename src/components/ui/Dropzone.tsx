import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { UploadCloud } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from './Button'

interface DropzoneProps {
  accept?: string
  multiple?: boolean
  onFiles: (files: File[]) => void
  title?: ReactNode
  hint?: ReactNode
  buttonLabel?: string
  compact?: boolean
  disabled?: boolean
  className?: string
  children?: ReactNode
}

/** Drag-and-drop area with a real button for keyboard and touch users. */
export function Dropzone({ accept, multiple, onFiles, title, hint, buttonLabel, compact, disabled, className, children }: DropzoneProps) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const depth = useRef(0)

  const take = (list: FileList | null) => {
    const files = list ? Array.from(list) : []
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    depth.current = 0
    setOver(false)
    if (!disabled) take(e.dataTransfer.files)
  }

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current++
        setOver(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      }}
      onDrop={onDrop}
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-colors',
        compact ? 'gap-2 px-4 py-6' : 'gap-4 px-6 py-14',
        over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:border-fg-subtle/50',
        disabled && 'pointer-events-none opacity-60',
        className,
      )}
    >
      {!compact && (
        <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-accent ring-1 ring-line">
          <UploadCloud className="size-6" aria-hidden />
        </div>
      )}
      <div>
        <p className={cn('font-semibold text-fg', compact ? 'text-sm' : 'text-base')}>{title ?? (multiple ? 'Drop files here' : 'Drop a file here')}</p>
        {hint && <p className="mt-1 text-sm text-fg-muted">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" size={compact ? 'sm' : 'md'} onClick={() => input.current?.click()} disabled={disabled}>
          {buttonLabel ?? (multiple ? 'Choose files' : 'Choose a file')}
        </Button>
        {children}
      </div>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** Hidden file input + trigger, for "Open file" buttons in toolbars. */
export function useFilePicker(onFiles: (files: File[]) => void, opts: { accept?: string; multiple?: boolean } = {}) {
  const open = () => {
    const el = document.createElement('input')
    el.type = 'file'
    if (opts.accept) el.accept = opts.accept
    el.multiple = Boolean(opts.multiple)
    el.onchange = () => {
      const files = el.files ? Array.from(el.files) : []
      if (files.length) onFiles(files)
    }
    el.click()
  }
  return open
}
