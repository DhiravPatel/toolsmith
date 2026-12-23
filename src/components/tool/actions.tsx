import { useEffect, useState, type ReactNode } from 'react'
import { Check, ClipboardPaste, Copy, Download, Eraser, FileUp, FlaskConical, Send } from 'lucide-react'
import { IconButton, Button } from '@/components/ui/Button'
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu'
import { useFilePicker } from '@/components/ui/Dropzone'
import { copyText, pasteText } from '@/lib/clipboard'
import { downloadText, readText } from '@/lib/download'
import { toast } from 'sonner'
import { useSendTo } from '@/hooks/useHandoff'
import { toolById } from '@/tools/registry'
import { formatBytes } from '@/lib/format'

/** Copy button that briefly shows a check mark. */
export function CopyButton({ text, label = 'Copy', size = 'sm', disabled, withText }: { text: string | (() => string); label?: string; size?: 'xs' | 'sm'; disabled?: boolean; withText?: boolean }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const id = setTimeout(() => setDone(false), 1400)
    return () => clearTimeout(id)
  }, [done])
  const run = async () => {
    const value = typeof text === 'function' ? text() : text
    if (await copyText(value)) setDone(true)
  }
  if (withText)
    return (
      <Button size={size === 'xs' ? 'xs' : 'sm'} onClick={run} disabled={disabled} icon={done ? <Check aria-hidden /> : <Copy aria-hidden />}>
        {done ? 'Copied' : label}
      </Button>
    )
  return (
    <IconButton size={size} label={label} onClick={run} disabled={disabled}>
      {done ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />}
    </IconButton>
  )
}

export function DownloadButton({ text, fileName, size = 'sm', disabled }: { text: string | (() => string); fileName: string; size?: 'xs' | 'sm'; disabled?: boolean }) {
  return (
    <IconButton
      size={size}
      label={`Download ${fileName}`}
      disabled={disabled}
      onClick={() => {
        if (!downloadText(typeof text === 'function' ? text() : text, fileName)) toast.error('Your browser blocked the download.')
      }}
    >
      <Download aria-hidden />
    </IconButton>
  )
}

/** "Send to another tool" dropdown. */
export function SendToMenu({ text, targets, disabled }: { text: string | (() => string); targets: string[]; disabled?: boolean }) {
  const send = useSendTo()
  const tools = targets.map(toolById).filter((x) => x !== undefined)
  if (!tools.length) return null
  return (
    <Menu
      trigger={
        <IconButton size="sm" label="Send to another tool" disabled={disabled}>
          <Send aria-hidden />
        </IconButton>
      }
    >
      <MenuLabel>Open result in</MenuLabel>
      {tools.map((tool) => (
        <MenuItem key={tool.id} icon={<tool.icon />} onSelect={() => send(tool.id, typeof text === 'function' ? text() : text)}>
          {tool.name}
        </MenuItem>
      ))}
    </Menu>
  )
}

/** Standard output pane actions: copy, download, send to. */
export function OutputActions({ text, fileName, sendTo, extra }: { text: string; fileName?: string; sendTo?: string[]; extra?: ReactNode }) {
  const empty = !text
  return (
    <>
      {extra}
      {sendTo && <SendToMenu text={text} targets={sendTo} disabled={empty} />}
      {fileName && <DownloadButton text={text} fileName={fileName} disabled={empty} />}
      <CopyButton text={text} disabled={empty} />
    </>
  )
}

const MAX_TEXT_FILE = 50 * 1024 * 1024

/** Standard input pane actions: sample, open file, paste, clear. */
export function InputActions({ onChange, sample, accept, value }: { onChange: (v: string) => void; sample?: string | (() => string); accept?: string; value?: string }) {
  const pick = useFilePicker(
    async ([file]) => {
      if (file.size > MAX_TEXT_FILE) {
        toast.error(`That file is ${formatBytes(file.size)}. Text tools handle up to ${formatBytes(MAX_TEXT_FILE)}.`)
        return
      }
      onChange(await readText(file))
      toast.success(`Loaded ${file.name}`)
    },
    { accept },
  )
  return (
    <>
      {sample !== undefined && (
        <IconButton size="sm" label="Load sample" onClick={() => onChange(typeof sample === 'function' ? sample() : sample)}>
          <FlaskConical aria-hidden />
        </IconButton>
      )}
      <IconButton size="sm" label="Open file" onClick={pick}>
        <FileUp aria-hidden />
      </IconButton>
      <IconButton
        size="sm"
        label="Paste from clipboard"
        onClick={async () => {
          const text = await pasteText()
          if (text !== null) onChange(text)
        }}
      >
        <ClipboardPaste aria-hidden />
      </IconButton>
      <IconButton size="sm" label="Clear" onClick={() => onChange('')} disabled={value === ''}>
        <Eraser aria-hidden />
      </IconButton>
    </>
  )
}
