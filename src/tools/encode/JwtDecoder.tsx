import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, KeyRound, ShieldAlert, ShieldCheck, ShieldQuestion, Wand2, XCircle } from 'lucide-react'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { RangeSetBuilder } from '@codemirror/state'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout, Toolbar } from '@/components/tool/Pane'
import { CopyButton, InputActions, OutputActions } from '@/components/tool/actions'
import { Field, Input, Segmented, Select, Switch, Textarea } from '@/components/ui/Field'
import { Badge, EmptyState, Notice, type Tone } from '@/components/ui/misc'
import { Button } from '@/components/ui/Button'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { useDebounced } from '@/hooks/useDebounced'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/cn'
import { algSpec, decodeJwt, describeClaims, HEADER_INFO, signHmac, tokenTimeStatus, verifyJwt, type DecodedJwt, type HmacAlg, type JsonObject, type VerifyStatus } from './jwt'
import { SectionTitle } from './shared'

const SAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL2F1dGguZXhhbXBsZS5jb20iLCJzdWIiOiJ1c2VyXzhmMmsxIiwiYXVkIjoidG9vbHNtaXRoLXdlYiIsIm5hbWUiOiJBZGEgTG92ZWxhY2UiLCJlbWFpbCI6ImFkYUBleGFtcGxlLmNvbSIsInJvbGVzIjpbImFkbWluIiwiZWRpdG9yIl0sImlhdCI6MTc2NjQwMDAwMCwibmJmIjoxNzY2NDAwMDAwLCJleHAiOjE4OTM0NTYwMDAsImp0aSI6ImI3ZTFjMmQ0LTVmNmEtNGI4Yy05ZDBlLTFmMmEzYjRjNWQ2ZSJ9.uynzf7DGsNZrgUzsZzNLHhSwbBXUfR6ZpPqm7ctvqAE'
const SAMPLE_SECRET = 'your-256-bit-secret'

type Tab = 'decode' | 'encode'

// ---------------------------------------------------------- token colouring

const PART_CLASSES = ['cm-jwt-header', 'cm-jwt-payload', 'cm-jwt-signature']
const partMarks = PART_CLASSES.map((cls) => Decoration.mark({ class: cls }))
const dotMark = Decoration.mark({ class: 'cm-jwt-dot' })

function buildMarks(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const text = view.state.doc.toString()
  if (text.length > 100_000) return builder.finish()
  let part = 0
  let start = 0
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || text[i] === '.') {
      if (i > start) builder.add(start, i, partMarks[Math.min(part, 2)])
      if (i < text.length) builder.add(i, i + 1, dotMark)
      part++
      start = i + 1
    }
  }
  return builder.finish()
}

const jwtColours = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = buildMarks(view)
      }
      update(u: ViewUpdate) {
        if (u.docChanged) this.decorations = buildMarks(u.view)
      }
    },
    { decorations: (v) => v.decorations },
  ),
  EditorView.theme({
    '.cm-jwt-header': { color: 'var(--syn-tag)' },
    '.cm-jwt-payload': { color: 'var(--syn-attr)' },
    '.cm-jwt-signature': { color: 'var(--syn-fn)' },
    '.cm-jwt-dot': { color: 'var(--fg-subtle)', fontWeight: '700' },
    '.cm-content': { wordBreak: 'break-all' },
  }),
]

function Legend() {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-[var(--syn-tag)]" aria-hidden /> Header
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-[var(--syn-attr)]" aria-hidden /> Payload
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-[var(--syn-fn)]" aria-hidden /> Signature
      </span>
    </span>
  )
}

/** Current time, refreshed every 15 s so relative times stay accurate. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])
  return now
}

export default function JwtDecoder() {
  const [tab, setTab] = useToolState<Tab>('tab', 'decode')
  const [token, setToken] = useToolState('token', '')
  // Secrets and keys stay in memory only — never persisted.
  const [secret, setSecret] = useState('')
  const [secretBase64, setSecretBase64] = useToolState('secretBase64', false)
  const [publicKey, setPublicKey] = useState('')
  useHandoff((t) => {
    setTab('decode')
    setToken(t.trim())
  })

  return (
    <ToolLayout>
      <Toolbar>
        <Segmented<Tab>
          label="Mode"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'decode', label: 'Decode & verify' },
            { value: 'encode', label: 'Encode / sign' },
          ]}
        />
        <span className="text-xs text-fg-subtle">Tokens, secrets and keys never leave this tab.</span>
      </Toolbar>
      {tab === 'decode' ? (
        <DecodeTab
          token={token}
          setToken={setToken}
          secret={secret}
          setSecret={setSecret}
          secretBase64={secretBase64}
          setSecretBase64={setSecretBase64}
          publicKey={publicKey}
          setPublicKey={setPublicKey}
        />
      ) : (
        <EncodeTab
          onUse={(t, s, b64) => {
            setToken(t)
            setSecret(s)
            setSecretBase64(b64)
            setTab('decode')
          }}
        />
      )}
    </ToolLayout>
  )
}

// ------------------------------------------------------------------ decode

interface DecodeProps {
  token: string
  setToken: (v: string) => void
  secret: string
  setSecret: (v: string) => void
  secretBase64: boolean
  setSecretBase64: (v: boolean) => void
  publicKey: string
  setPublicKey: (v: string) => void
}

function DecodeTab({ token, setToken, secret, setSecret, secretBase64, setSecretBase64, publicKey, setPublicKey }: DecodeProps) {
  const debounced = useDebounced(token, 60)
  const result = useMemo(() => (debounced.trim() ? decodeJwt(debounced) : null), [debounced])
  const jwt = result?.ok ? result.jwt : null
  const now = useNow()

  return (
    <>
      {result && !result.ok && (
        <Notice tone="danger" icon={<AlertCircle />} title="Not a valid JWT">
          {result.error}
        </Notice>
      )}
      <Panes>
        <Pane title="Encoded token" fill={false} bodyClassName="flex flex-col" actions={<InputActions value={token} onChange={setToken} sample={SAMPLE} />} footer={<Legend />}>
          <div className="relative h-44 shrink-0 border-b border-line">
            <div className="absolute inset-0 overflow-auto">
              <CodeEditor label="JWT" value={token} onChange={setToken} extensions={jwtColours} wrap gutters={false} placeholder="Paste a JWT (eyJhbGciOi…). A “Bearer ” prefix is fine." />
            </div>
          </div>
          <VerifyPanel jwt={jwt} secret={secret} setSecret={setSecret} secretBase64={secretBase64} setSecretBase64={setSecretBase64} publicKey={publicKey} setPublicKey={setPublicKey} onLoadSampleSecret={token === SAMPLE ? () => setSecret(SAMPLE_SECRET) : undefined} />
        </Pane>
        <Pane title="Decoded" fill={false} meta={jwt?.payload.value && <TimeBadge payload={jwt.payload.value} now={now} />}>
          {jwt ? (
            <DecodedView jwt={jwt} now={now} />
          ) : (
            <EmptyState icon={<KeyRound />} title="Paste a token to decode it">
              The header and payload are decoded locally, claims are explained, and the signature can be verified with your secret or public key.
            </EmptyState>
          )}
        </Pane>
      </Panes>
    </>
  )
}

const STATUS_TONE: Record<string, Tone> = { valid: 'success', expired: 'danger', 'not-yet-valid': 'warning', 'no-expiry': 'neutral' }
const STATUS_LABEL: Record<string, string> = { valid: 'Valid', expired: 'Expired', 'not-yet-valid': 'Not yet valid', 'no-expiry': 'No expiry' }

function TimeBadge({ payload, now }: { payload: JsonObject; now: number }) {
  const s = tokenTimeStatus(payload, now)
  return (
    <Badge tone={STATUS_TONE[s.status]}>
      <Clock className="size-3" aria-hidden /> {STATUS_LABEL[s.status]}
    </Badge>
  )
}

function JsonBlock({ value, label }: { value: JsonObject; label: string }) {
  const text = JSON.stringify(value, null, 2)
  const lines = text.split('\n').length
  return (
    <div className="mx-3.5 overflow-hidden rounded-lg border border-line bg-surface-2/50" style={{ height: Math.min(360, Math.max(64, lines * 21 + 22)) }}>
      <CodeEditor label={label} value={text} language="json" readOnly gutters={false} />
    </div>
  )
}

function DecodedView({ jwt, now }: { jwt: DecodedJwt; now: number }) {
  const header = jwt.header.value
  const payload = jwt.payload.value
  const time = payload ? tokenTimeStatus(payload, now) : null
  const claims = useMemo(() => (payload ? describeClaims(payload, now) : []), [payload, now])
  return (
    <div className="pb-4">
      {time && time.status !== 'no-expiry' && (
        <div className="px-3.5 pt-3">
          <Notice tone={time.status === 'valid' ? 'success' : time.status === 'expired' ? 'danger' : 'warning'} icon={<Clock />}>
            {time.message}
          </Notice>
        </div>
      )}
      <SectionTitle aside={header && <CopyButton text={JSON.stringify(header, null, 2)} size="xs" label="Copy header JSON" />}>
        <span className="text-[var(--syn-tag)]">Header</span>
        {typeof header?.alg === 'string' && <span className="ml-2 font-mono normal-case">{header.alg}</span>}
      </SectionTitle>
      {header ? <JsonBlock value={header} label="Decoded header" /> : <PartError message={jwt.header.error} />}
      {header && <HeaderNotes header={header} />}

      <SectionTitle aside={payload && <CopyButton text={JSON.stringify(payload, null, 2)} size="xs" label="Copy payload JSON" />}>
        <span className="text-[var(--syn-attr)]">Payload</span>
      </SectionTitle>
      {payload ? <JsonBlock value={payload} label="Decoded payload" /> : <PartError message={jwt.payload.error} />}

      {claims.length > 0 && (
        <>
          <SectionTitle>Claims</SectionTitle>
          <div className="mx-3.5 overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-[13px]">
              <tbody>
                {claims.map((c) => (
                  <tr key={c.key} className="border-b border-line align-top last:border-b-0">
                    <th scope="row" className="w-28 px-3 py-2 text-left font-mono text-xs font-medium whitespace-nowrap text-[var(--syn-property)]">
                      {c.key}
                    </th>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono break-all text-fg">{c.display.length > 300 ? c.display.slice(0, 300) + '…' : c.display}</span>
                        {c.badge && <Badge tone={c.tone}>{c.badge}</Badge>}
                      </div>
                      {c.date && (
                        <div className="mt-0.5 text-xs text-fg-muted">
                          {new Date(c.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' })} · <span className={cn(c.tone === 'danger' && 'text-danger', c.tone === 'warning' && 'text-warning')}>{c.relative}</span>
                        </div>
                      )}
                      {c.info && <div className="mt-0.5 text-xs text-fg-subtle">{c.info}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <SectionTitle>
        <span className="text-[var(--syn-fn)]">Signature</span>
      </SectionTitle>
      <p className="mx-3.5 rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs break-all text-fg-muted">{jwt.signature || <span className="font-sans">(empty — unsigned token)</span>}</p>
    </div>
  )
}

function HeaderNotes({ header }: { header: JsonObject }) {
  const keys = Object.keys(header).filter((k) => HEADER_INFO[k])
  if (!keys.length) return null
  return (
    <ul className="mx-3.5 mt-1.5 space-y-0.5 text-xs text-fg-subtle">
      {keys.map((k) => (
        <li key={k}>
          <span className="font-mono text-fg-muted">{k}</span> — {HEADER_INFO[k]}
        </li>
      ))}
    </ul>
  )
}

function PartError({ message }: { message: string | null }) {
  return (
    <div className="mx-3.5">
      <Notice tone="danger" icon={<AlertCircle />}>
        {message}
      </Notice>
    </div>
  )
}

// ------------------------------------------------------------------ verify

interface VerifyPanelProps {
  jwt: DecodedJwt | null
  secret: string
  setSecret: (v: string) => void
  secretBase64: boolean
  setSecretBase64: (v: boolean) => void
  publicKey: string
  setPublicKey: (v: string) => void
  onLoadSampleSecret?: () => void
}

function VerifyPanel({ jwt, secret, setSecret, secretBase64, setSecretBase64, publicKey, setPublicKey, onLoadSampleSecret }: VerifyPanelProps) {
  const alg = typeof jwt?.header.value?.alg === 'string' ? jwt.header.value.alg : ''
  const spec = algSpec(alg)
  const isHmac = spec?.family === 'HS'
  const debouncedKey = useDebounced(isHmac ? secret : publicKey, 150)
  const [status, setStatus] = useState<VerifyStatus | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!jwt || !jwt.header.value) {
      Promise.resolve().then(() => !cancelled && setStatus(null))
      return () => {
        cancelled = true
      }
    }
    if (algSpec(alg) && !debouncedKey.trim()) {
      Promise.resolve().then(() => !cancelled && setStatus(null))
    } else {
      verifyJwt(jwt, isHmac ? { secret: debouncedKey, secretBase64 } : { publicKey: debouncedKey })
        .then((s) => !cancelled && setStatus(s))
        .catch((e: unknown) => !cancelled && setStatus({ status: 'malformed', message: errorMessage(e) }))
    }
    return () => {
      cancelled = true
    }
  }, [jwt, debouncedKey, secretBase64, isHmac, alg])

  return (
    <div className="space-y-3 p-3.5">
      <div className="flex items-center gap-2">
        <h3 className="text-[13px] font-semibold text-fg">Verify signature</h3>
        {alg && (
          <Badge tone="neutral" className="font-mono">
            {alg}
          </Badge>
        )}
      </div>
      {!jwt ? (
        <p className="text-xs text-fg-subtle">Paste a token to verify its signature with HS256/384/512, RS, PS or ES algorithms.</p>
      ) : !spec ? null : isHmac ? (
        <Field
          label="Secret"
          aside={
            onLoadSampleSecret && (
              <button type="button" onClick={onLoadSampleSecret} className="text-xs font-medium text-accent hover:underline">
                Use sample secret
              </button>
            )
          }
        >
          {(p) => (
            <div className="space-y-2">
              <Input {...p} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={secretBase64 ? 'Base64-encoded secret' : 'Shared secret'} autoComplete="off" spellCheck={false} className="font-mono text-[13px]" />
              <Switch label="Secret is Base64-encoded" checked={secretBase64} onCheckedChange={setSecretBase64} className="justify-start gap-3 text-[13px]" />
            </div>
          )}
        </Field>
      ) : (
        <Field label="Public key" hint="PEM (-----BEGIN PUBLIC KEY-----), a JWK, or a JWK set (matched by kid).">
          {(p) => <Textarea {...p} value={publicKey} onChange={(e) => setPublicKey(e.target.value)} rows={5} placeholder={'-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA…\n-----END PUBLIC KEY-----'} className="text-xs" />}
        </Field>
      )}
      {jwt && <VerifyResult status={status} alg={alg} hasSpec={Boolean(spec)} />}
    </div>
  )
}

function VerifyResult({ status, alg, hasSpec }: { status: VerifyStatus | null; alg: string; hasSpec: boolean }) {
  if (!status) {
    if (!hasSpec && alg.toLowerCase() !== 'none') {
      return (
        <Notice tone="warning" icon={<ShieldQuestion />} title={`Unsupported algorithm${alg ? ` "${alg}"` : ''}`}>
          Verification supports HS256/384/512, RS256/384/512, PS256/384/512 and ES256/384/512.
        </Notice>
      )
    }
    return <p className="text-xs text-fg-subtle">Enter the {alg.startsWith('HS') ? 'secret' : 'public key'} to check the signature.</p>
  }
  switch (status.status) {
    case 'verified':
      return (
        <Notice tone="success" icon={<ShieldCheck />} title="Signature verified">
          The token was signed with this {status.alg.startsWith('HS') ? 'secret' : 'key'} ({status.alg}) and hasn't been modified.
        </Notice>
      )
    case 'invalid':
      return (
        <Notice tone="danger" icon={<XCircle />} title="Invalid signature">
          The signature doesn't match. Either the {status.alg.startsWith('HS') ? 'secret' : 'key'} is wrong or the token was tampered with.
        </Notice>
      )
    case 'none':
      return (
        <Notice tone="warning" icon={<ShieldAlert />} title={'alg "none" — this token is not signed'}>
          Anyone can forge it. Servers must reject unsigned tokens.
        </Notice>
      )
    case 'unsupported':
      return (
        <Notice tone="warning" icon={<ShieldQuestion />} title={`Unsupported algorithm "${status.alg}"`}>
          Verification supports HS, RS, PS and ES with SHA-256/384/512.
        </Notice>
      )
    case 'key-error':
      return (
        <Notice tone="warning" icon={<AlertTriangle />} title="Can't use this key">
          {status.message}
        </Notice>
      )
    case 'malformed':
      return (
        <Notice tone="danger" icon={<AlertCircle />} title="Can't verify">
          {status.message}
        </Notice>
      )
  }
}

// ------------------------------------------------------------------ encode

const DEFAULT_HEADER = '{\n  "alg": "HS256",\n  "typ": "JWT"\n}'
const defaultPayload = () => {
  const iat = Math.floor(Date.now() / 1000)
  return JSON.stringify({ sub: 'user_123', name: 'Ada Lovelace', admin: true, iat, exp: iat + 3600 }, null, 2)
}

function parseObject(text: string, what: string): { ok: true; value: JsonObject } | { ok: false; error: string } {
  try {
    const v: unknown = JSON.parse(text)
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: `The ${what} must be a JSON object.` }
    return { ok: true, value: v as JsonObject }
  } catch (e) {
    return { ok: false, error: `The ${what} is not valid JSON: ${errorMessage(e)}` }
  }
}

function EncodeTab({ onUse }: { onUse: (token: string, secret: string, base64: boolean) => void }) {
  const [headerText, setHeaderText] = useToolState('encHeader', DEFAULT_HEADER)
  const [initialPayload] = useState(defaultPayload)
  const [payloadText, setPayloadText] = useToolState('encPayload', initialPayload)
  const [alg, setAlg] = useToolState<HmacAlg>('encAlg', 'HS256')
  const [secret, setSecret] = useState('')
  const [b64, setB64] = useToolState('encSecretBase64', false)
  const [out, setOut] = useState<{ token: string; error: string | null }>({ token: '', error: null })

  const header = useMemo(() => parseObject(headerText, 'header'), [headerText])
  const payload = useMemo(() => parseObject(payloadText, 'payload'), [payloadText])
  const debouncedSecret = useDebounced(secret, 120)

  useEffect(() => {
    let cancelled = false
    const done = (token: string, error: string | null) => !cancelled && setOut({ token, error })
    if (!header.ok || !payload.ok) Promise.resolve().then(() => done('', header.ok ? (payload.ok ? null : payload.error) : header.error))
    else if (!debouncedSecret) Promise.resolve().then(() => done('', null))
    else
      signHmac(header.value, payload.value, alg, debouncedSecret, b64)
        .then((t) => done(t, null))
        .catch((e: unknown) => done('', errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [header, payload, alg, debouncedSecret, b64])

  const setClaimTime = (key: 'iat' | 'exp', offset: number) => {
    if (!payload.ok) return
    setPayloadText(JSON.stringify({ ...payload.value, [key]: Math.floor(Date.now() / 1000) + offset }, null, 2))
  }

  const headerAlg = header.ok ? header.value.alg : undefined

  return (
    <>
      {out.error && (
        <Notice tone="danger" icon={<AlertCircle />} title="Can't sign">
          {out.error}
        </Notice>
      )}
      <Panes>
        <Pane title="Header & payload" fill={false} bodyClassName="flex flex-col">
          <div className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
            <h3 className="text-[11px] font-semibold tracking-wide text-[var(--syn-tag)] uppercase">Header</h3>
            {typeof headerAlg === 'string' && headerAlg !== alg && <span className="text-xs text-fg-subtle">alg will be set to {alg}</span>}
          </div>
          <div className="mx-3.5 h-28 shrink-0 overflow-hidden rounded-lg border border-line">
            <CodeEditor label="Header JSON" language="json" value={headerText} onChange={setHeaderText} gutters={false} />
          </div>
          <div className="flex flex-wrap items-center gap-1 px-3.5 pt-3 pb-1.5">
            <h3 className="mr-auto text-[11px] font-semibold tracking-wide text-[var(--syn-attr)] uppercase">Payload</h3>
            <Button size="xs" variant="ghost" onClick={() => setClaimTime('iat', 0)} disabled={!payload.ok}>
              iat = now
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setClaimTime('exp', 3600)} disabled={!payload.ok}>
              exp = +1 h
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setClaimTime('exp', 86400)} disabled={!payload.ok}>
              exp = +1 day
            </Button>
          </div>
          <div className="relative mx-3.5 mb-3.5 min-h-48 flex-1 overflow-hidden rounded-lg border border-line">
            <div className="absolute inset-0">
              <CodeEditor label="Payload JSON" language="json" value={payloadText} onChange={setPayloadText} gutters={false} />
            </div>
          </div>
        </Pane>
        <Pane title="Signed token" fill={false} bodyClassName="flex flex-col" actions={<OutputActions text={out.token} fileName="token.jwt" sendTo={['base64']} />} footer={<Legend />}>
          <div className="grid gap-3 border-b border-line p-3.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <Field label="Algorithm">
              {(p) => (
                <Select {...p} value={alg} onChange={(e) => setAlg(e.target.value as HmacAlg)}>
                  <option value="HS256">HS256</option>
                  <option value="HS384">HS384</option>
                  <option value="HS512">HS512</option>
                </Select>
              )}
            </Field>
            <Field label="Secret">{(p) => <Input {...p} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Shared secret" autoComplete="off" spellCheck={false} className="font-mono text-[13px]" />}</Field>
            <Switch label="Secret is Base64-encoded" checked={b64} onCheckedChange={setB64} className="justify-start gap-3 sm:col-span-2" />
          </div>
          <div className="relative min-h-32 flex-1">
            <div className="absolute inset-0 overflow-auto">
              {out.token ? (
                <CodeEditor label="Signed JWT" value={out.token} readOnly extensions={jwtColours} wrap gutters={false} />
              ) : (
                <EmptyState icon={<Wand2 />} title={secret ? 'Fix the JSON to sign' : 'Enter a secret to sign'}>
                  The token is signed locally with Web Crypto HMAC.
                </EmptyState>
              )}
            </div>
          </div>
          {out.token && (
            <div className="flex items-center gap-2 border-t border-line px-3.5 py-2">
              <CheckCircle2 className="size-4 text-success" aria-hidden />
              <span className="text-xs text-fg-muted">Signed with {alg}</span>
              <Button size="xs" variant="secondary" className="ml-auto" onClick={() => onUse(out.token, secret, b64)}>
                Open in decoder
              </Button>
            </div>
          )}
        </Pane>
      </Panes>
    </>
  )
}
