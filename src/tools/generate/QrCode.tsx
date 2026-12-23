import { useEffect, useMemo, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { AlertCircle, AlertTriangle, ClipboardCopy, Download, QrCode as QrIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Checkbox, Field, Input, Segmented, Select, Slider, Textarea } from '@/components/ui/Field'
import { EmptyState, Notice } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { downloadBlob } from '@/lib/download'
import { errorMessage } from '@/lib/format'
import { contrastIssue, mailtoPayload, parseHex, smsPayload, telPayload, vcardPayload, wifiPayload, type VCardData, type WifiData } from './qr'

type Kind = 'text' | 'wifi' | 'vcard' | 'email' | 'sms' | 'phone'
type Ecc = 'L' | 'M' | 'Q' | 'H'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'text', label: 'URL / text' },
  { value: 'wifi', label: 'Wi-Fi' },
  { value: 'vcard', label: 'Contact' },
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
  { value: 'phone', label: 'Phone' },
]

const ECC: { value: Ecc; label: string; title: string }[] = [
  { value: 'L', label: 'L 7%', title: 'Low — about 7% of the code can be damaged' },
  { value: 'M', label: 'M 15%', title: 'Medium — about 15%' },
  { value: 'Q', label: 'Q 25%', title: 'Quartile — about 25%' },
  { value: 'H', label: 'H 30%', title: 'High — about 30% (best for logos/print)' },
]

const EMPTY_VCARD: VCardData = { firstName: '', lastName: '', phone: '', email: '', org: '', title: '', url: '' }
const EMPTY_WIFI: WifiData = { ssid: '', password: '', auth: 'WPA', hidden: false }

export default function QrCodeTool() {
  const [kind, setKind] = useToolState<Kind>('kind', 'text')
  const [text, setText] = useToolState('text', 'https://example.com')
  const [wifi, setWifi] = useToolState<WifiData>('wifi', EMPTY_WIFI)
  const [vcard, setVcard] = useToolState<VCardData>('vcard', EMPTY_VCARD)
  const [email, setEmail] = useToolState('email', { to: '', subject: '', body: '' })
  const [sms, setSms] = useToolState('sms', { phone: '', message: '' })
  const [phone, setPhone] = useToolState('phone', '')
  const [ecc, setEcc] = useToolState<Ecc>('ecc', 'M')
  const [size, setSize] = useToolState('size', 512)
  const [margin, setMargin] = useToolState('margin', 4)
  const [fg, setFg] = useToolState('fg', '#000000')
  const [bg, setBg] = useToolState('bg', '#ffffff')
  useHandoff((t) => {
    setKind('text')
    setText(t)
  })

  const payload = useMemo(() => {
    switch (kind) {
      case 'text':
        return text
      case 'wifi':
        return wifi.ssid ? wifiPayload(wifi) : ''
      case 'vcard':
        return Object.values(vcard).some((v) => v.trim()) ? vcardPayload(vcard) : ''
      case 'email':
        return email.to.trim() ? mailtoPayload(email.to, email.subject, email.body) : ''
      case 'sms':
        return sms.phone.trim() ? smsPayload(sms.phone, sms.message) : ''
      case 'phone':
        return phone.trim() ? telPayload(phone) : ''
    }
  }, [kind, text, wifi, vcard, email, sms, phone])

  const colorsValid = Boolean(parseHex(fg) && parseHex(bg))
  const issue = contrastIssue(fg, bg)
  const opts = useDebounced({ payload, ecc, margin, fg, bg }, 120)
  const qr = useQrSvg(opts.payload, opts.ecc, opts.margin, opts.fg, opts.bg, colorsValid)

  const renderOptions = { errorCorrectionLevel: ecc, margin, width: size, color: { dark: normHex(fg), light: normHex(bg) } }

  const downloadPng = async () => {
    try {
      const url = await QRCode.toDataURL(payload, { ...renderOptions, type: 'image/png' })
      const blob = await (await fetch(url)).blob()
      if (!downloadBlob(blob, 'qr-code.png')) toast.error('Your browser blocked the download.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const downloadSvg = async () => {
    try {
      const svg = await QRCode.toString(payload, { ...renderOptions, type: 'svg' })
      if (!downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg')) toast.error('Your browser blocked the download.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const canCopyImage = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write
  const copyPng = async () => {
    try {
      const url = await QRCode.toDataURL(payload, { ...renderOptions, type: 'image/png' })
      const blob = await (await fetch(url)).blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast.success('QR code copied as an image')
    } catch (e) {
      toast.error(`Could not copy the image: ${errorMessage(e)}`)
    }
  }

  const ready = Boolean(payload && qr.svg && !qr.error)

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Kind> label="Content type" value={kind} onChange={setKind} options={KINDS} />
      </Toolbar>

      <Panes className="grid-cols-1">
        <Pane title="Content" fill={false} bodyClassName="p-4">
          <div className="space-y-5">
            {kind === 'text' && (
              <Field label="URL or text" hint={`${new TextEncoder().encode(text).length} bytes · QR codes hold up to ~2,900 bytes at level L.`}>
                {(p) => <Textarea {...p} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://example.com" rows={5} />}
              </Field>
            )}
            {kind === 'wifi' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Network name (SSID)" value={wifi.ssid} onChange={(v) => setWifi({ ...wifi, ssid: v })} placeholder="MyNetwork" />
                <Field label="Security">
                  {(p) => (
                    <Select {...p} value={wifi.auth} onChange={(e) => setWifi({ ...wifi, auth: e.target.value as WifiData['auth'] })}>
                      <option value="WPA">WPA / WPA2 / WPA3</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">None (open)</option>
                    </Select>
                  )}
                </Field>
                {wifi.auth !== 'nopass' && <TextField label="Password" value={wifi.password} onChange={(v) => setWifi({ ...wifi, password: v })} mono />}
                <Checkbox label="Hidden network" description="The SSID is not broadcast." checked={wifi.hidden} onChange={(e) => setWifi({ ...wifi, hidden: e.target.checked })} className="sm:self-end sm:pb-2" />
              </div>
            )}
            {kind === 'vcard' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="First name" value={vcard.firstName} onChange={(v) => setVcard({ ...vcard, firstName: v })} />
                <TextField label="Last name" value={vcard.lastName} onChange={(v) => setVcard({ ...vcard, lastName: v })} />
                <TextField label="Phone" value={vcard.phone} onChange={(v) => setVcard({ ...vcard, phone: v })} type="tel" placeholder="+1 555 010 0000" />
                <TextField label="Email" value={vcard.email} onChange={(v) => setVcard({ ...vcard, email: v })} type="email" />
                <TextField label="Organisation" value={vcard.org} onChange={(v) => setVcard({ ...vcard, org: v })} />
                <TextField label="Job title" value={vcard.title} onChange={(v) => setVcard({ ...vcard, title: v })} />
                <TextField label="Website" value={vcard.url} onChange={(v) => setVcard({ ...vcard, url: v })} type="url" placeholder="https://" className="sm:col-span-2" />
              </div>
            )}
            {kind === 'email' && (
              <div className="space-y-4">
                <TextField label="To" value={email.to} onChange={(v) => setEmail({ ...email, to: v })} type="email" placeholder="someone@example.com" />
                <TextField label="Subject" value={email.subject} onChange={(v) => setEmail({ ...email, subject: v })} />
                <Field label="Body">{(p) => <Textarea {...p} value={email.body} onChange={(e) => setEmail({ ...email, body: e.target.value })} rows={4} className="font-sans text-sm" />}</Field>
              </div>
            )}
            {kind === 'sms' && (
              <div className="space-y-4">
                <TextField label="Phone number" value={sms.phone} onChange={(v) => setSms({ ...sms, phone: v })} type="tel" placeholder="+1 555 010 0000" />
                <Field label="Message">{(p) => <Textarea {...p} value={sms.message} onChange={(e) => setSms({ ...sms, message: e.target.value })} rows={4} className="font-sans text-sm" />}</Field>
              </div>
            )}
            {kind === 'phone' && <TextField label="Phone number" value={phone} onChange={setPhone} type="tel" placeholder="+1 555 010 0000" hint="Include the country code so it works anywhere." />}

            <div className="space-y-4 border-t border-line pt-5">
              <h3 className="text-[13px] font-semibold text-fg">Appearance</h3>
              <Segmented<Ecc> label="Error correction" showLabel value={ecc} onChange={setEcc} options={ECC} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Slider label="Export size" value={size} min={128} max={2048} step={32} onChange={setSize} format={(v) => `${v} px`} />
                <Slider label="Margin (quiet zone)" value={margin} min={0} max={10} onChange={setMargin} format={(v) => `${v} modules`} />
                <ColorField label="Foreground" value={fg} onChange={setFg} />
                <ColorField label="Background" value={bg} onChange={setBg} />
              </div>
              {issue && (
                <Notice tone={issue.tone} icon={<AlertTriangle />}>
                  {issue.message}
                </Notice>
              )}
              {margin < 2 && <Notice tone="warning" icon={<AlertTriangle />}>A quiet zone under 2 modules can stop some scanners from finding the code.</Notice>}
            </div>
          </div>
        </Pane>

        <Pane
          title="Preview"
          actions={
            <>
              <Button size="xs" variant="ghost" icon={<Download aria-hidden />} onClick={downloadPng} disabled={!ready}>
                PNG
              </Button>
              <Button size="xs" variant="ghost" icon={<Download aria-hidden />} onClick={downloadSvg} disabled={!ready}>
                SVG
              </Button>
              {canCopyImage && (
                <Button size="xs" variant="ghost" icon={<ClipboardCopy aria-hidden />} onClick={copyPng} disabled={!ready}>
                  Copy image
                </Button>
              )}
            </>
          }
          footer={
            payload && (
              <div className="flex items-start gap-2">
                <span className="shrink-0 font-medium text-fg">Encoded</span>
                <code className="line-clamp-2 min-w-0 flex-1 font-mono break-all whitespace-pre-wrap text-fg-muted">{payload}</code>
                <CopyButton text={payload} size="xs" label="Copy encoded text" />
              </div>
            )
          }
          fill={false}
          bodyClassName="flex items-center justify-center p-6"
        >
          {!payload ? (
            <EmptyState icon={<QrIcon />} title="Nothing to encode yet">
              Fill in the fields on the left — the QR code updates as you type.
            </EmptyState>
          ) : qr.error ? (
            <Notice tone="danger" icon={<AlertCircle />} title="Cannot create a QR code">
              {qr.error}
            </Notice>
          ) : qr.svg ? (
            <div className="flex flex-col items-center gap-3">
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`} alt={`QR code encoding: ${payload.slice(0, 120)}`} className="aspect-square w-full max-w-[340px] rounded-lg shadow-card ring-1 ring-line" />
              <p className="text-xs text-fg-subtle">
                Version {qr.version} · {qr.modules}×{qr.modules} modules · level {ecc}
              </p>
            </div>
          ) : null}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

/** qrcode wants #rrggbb(aa); expand #rgb. */
function normHex(hex: string): string {
  const rgb = parseHex(hex)
  return rgb ? `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}` : '#000000'
}

function useQrSvg(payload: string, ecc: Ecc, margin: number, fg: string, bg: string, colorsValid: boolean) {
  const [state, setState] = useState<{ svg: string; error: string | null; version: number; modules: number }>({ svg: '', error: null, version: 0, modules: 0 })
  useEffect(() => {
    if (!payload) return
    let cancelled = false
    const color = colorsValid ? { dark: normHex(fg), light: normHex(bg) } : undefined
    Promise.resolve()
      .then(async () => {
        const code = QRCode.create(payload, { errorCorrectionLevel: ecc })
        const svg = await QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: ecc, margin, color })
        if (!cancelled) setState({ svg, error: null, version: code.version, modules: code.modules.size })
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ svg: '', error: friendlyQrError(e), version: 0, modules: 0 })
      })
    return () => {
      cancelled = true
    }
  }, [payload, ecc, margin, fg, bg, colorsValid])
  return state
}

function friendlyQrError(e: unknown): string {
  const msg = errorMessage(e)
  if (/too big/i.test(msg)) return 'Too much data for a QR code at this error-correction level. Shorten the content or choose a lower level (L holds the most).'
  return msg
}

function TextField({ label, value, onChange, placeholder, type = 'text', mono, hint, className }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; mono?: boolean; hint?: ReactNode; className?: string }) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(p) => <Input {...p} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={mono ? 'font-mono text-[13px]' : undefined} spellCheck={false} autoComplete="off" />}
    </Field>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const valid = Boolean(parseHex(value))
  return (
    <Field label={label} error={valid ? null : 'Use a hex colour like #1a2b3c'}>
      {(p) => (
        <div className="flex items-center gap-2">
          <input type="color" value={valid ? normHex(value) : '#000000'} onChange={(e) => onChange(e.target.value)} aria-label={`${label} colour picker`} className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-line-strong bg-surface p-1" />
          <Input {...p} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-[13px]" spellCheck={false} />
        </div>
      )}
    </Field>
  )
}
