import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, FileBadge } from 'lucide-react'
import { CodeEditor } from '@/components/tool/CodeEditor'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton, InputActions } from '@/components/tool/actions'
import { Badge, EmptyState, Notice } from '@/components/ui/misc'
import { KeyValue, SectionTitle } from '../encode/shared'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage, pluralize } from '@/lib/format'
import { decodePem, fingerprint, type CertInfo } from './cert'
import { SAMPLE_CERT } from './certSample'

const DAY = 86_400_000
const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function validity(c: CertInfo, now: number): { tone: 'success' | 'warning' | 'danger'; text: string } | null {
  if (!c.notBefore || !c.notAfter) return null
  const left = Math.floor((c.notAfter.getTime() - now) / DAY)
  if (now < c.notBefore.getTime()) return { tone: 'warning', text: `Not valid until ${fmt.format(c.notBefore)}` }
  if (left < 0) return { tone: 'danger', text: `Expired ${pluralize(-left, 'day')} ago` }
  return { tone: left < 30 ? 'warning' : 'success', text: `Expires in ${pluralize(left, 'day')}` }
}

export default function CertificateDecoder() {
  const [input, setInput] = useToolState('input', '')
  const [now] = useState(Date.now)
  useHandoff(setInput)
  const result = useMemo<{ certs: CertInfo[] } | { error: string } | null>(() => {
    if (!input.trim()) return null
    try {
      return { certs: decodePem(input) }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [input])
  const certs = result && 'certs' in result ? result.certs : []
  return (
    <ToolLayout>
      {result && 'error' in result && (
        <Notice tone="danger" icon={<AlertCircle />}>
          {result.error}
        </Notice>
      )}
      <Panes>
        <Pane title="Certificate" actions={<InputActions value={input} onChange={setInput} sample={SAMPLE_CERT} accept=".pem,.crt,.cer,.csr" />}>
          <CodeEditor label="PEM certificate" value={input} onChange={setInput} placeholder={'-----BEGIN CERTIFICATE-----\nPaste a certificate, chain or signing request…'} />
        </Pane>
        <Pane title="Decoded" meta={certs.length > 1 && pluralize(certs.length, 'certificate')} fill={false} footer={certs.length > 0 && 'This reads what the certificate says. It does not check who signed it or whether it was revoked.'}>
          {certs.length ? (
            certs.map((c, i) => <Details key={i} cert={c} now={now} />)
          ) : (
            <EmptyState icon={<FileBadge />} title="See what is inside a certificate">
              Check when it expires, which domains it covers and who issued it.
            </EmptyState>
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}

function Details({ cert, now }: { cert: CertInfo; now: number }) {
  const [prints, setPrints] = useState<string[]>([])
  useEffect(() => {
    let stale = false
    void Promise.all([fingerprint(cert.der, 'SHA-256'), fingerprint(cert.der, 'SHA-1')]).then((p) => !stale && setPrints(p))
    return () => {
      stale = true
    }
  }, [cert])
  const v = validity(cert, now)
  const cn = cert.subject.find(([k]) => k === 'Common name')?.[1]
  const dn = (rows: [string, string][]) => rows.map(([k, x]) => <div key={k + x}>{`${k}: ${x}`}</div>)
  return (
    <section className="border-b-8 border-surface-2 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2 px-3.5 pt-4 pb-2">
        <h3 className="text-base font-semibold break-all text-fg">{cn ?? cert.names[0] ?? cert.type}</h3>
        {v && (
          <Badge tone={v.tone}>
            {v.tone === 'success' ? <CheckCircle2 className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
            {v.text}
          </Badge>
        )}
        {cert.selfIssued && <Badge tone="warning">Self-signed</Badge>}
        {cert.isCa && <Badge>Certificate authority</Badge>}
      </div>
      <dl>
        {cert.names.length > 0 && (
          <KeyValue label="Covers">
            {cert.names.map((n) => (
              <div key={n}>{n}</div>
            ))}
          </KeyValue>
        )}
        {cert.notBefore && <KeyValue label="Valid from" mono={false}>{fmt.format(cert.notBefore)}</KeyValue>}
        {cert.notAfter && <KeyValue label="Valid until" mono={false}>{fmt.format(cert.notAfter)}</KeyValue>}
        <KeyValue label="Issued to" mono={false}>{cert.subject.length ? dn(cert.subject) : 'Not given'}</KeyValue>
        {cert.issuer.length > 0 && <KeyValue label="Issued by" mono={false}>{cert.selfIssued ? 'Itself' : dn(cert.issuer)}</KeyValue>}
        <KeyValue label="Public key" mono={false}>{cert.key}</KeyValue>
        <KeyValue label="Signature" mono={false}>{cert.signature}</KeyValue>
        {cert.usages.length > 0 && <KeyValue label="Allowed uses" mono={false}>{cert.usages.join(', ')}</KeyValue>}
        {cert.serial && <KeyValue label="Serial number">{cert.serial}</KeyValue>}
      </dl>
      {cert.type === 'Certificate' && prints.length > 0 && (
        <>
          <SectionTitle aside={<CopyButton size="xs" text={prints[0]} label="Copy SHA-256 fingerprint" />}>Fingerprints</SectionTitle>
          <dl>
            <KeyValue label="SHA-256">{prints[0]}</KeyValue>
            <KeyValue label="SHA-1">{prints[1]}</KeyValue>
          </dl>
        </>
      )}
    </section>
  )
}
