import { useMemo } from 'react'
import { Pane, Panes, ToolLayout } from '@/components/tool/Pane'
import { CopyButton } from '@/components/tool/actions'
import { Field, Input, Select } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { KeyValue } from '../encode/shared'
import { useToolState } from '@/hooks/useToolState'
import { useHandoff } from '@/hooks/useHandoff'
import { errorMessage } from '@/lib/format'
import { contains, parseSubnet, splitSubnet, type Subnet } from './cidr'

const count = (n: bigint) => (n > 10n ** 15n ? `about ${Number(n).toExponential(2).replace('e+', ' × 10^')}` : n.toLocaleString('en-US'))

export default function SubnetCalculator() {
  const [input, setInput] = useToolState('input', '10.20.0.0/22')
  const [ip, setIp] = useToolState('ip', '')
  const [split, setSplit] = useToolState('split', '24')
  useHandoff((t) => setInput(t.trim()))

  const parsed = useMemo<{ net: Subnet } | { error: string } | null>(() => {
    if (!input.trim()) return null
    try {
      return { net: parseSubnet(input) }
    } catch (e) {
      return { error: errorMessage(e) }
    }
  }, [input])
  const net = parsed && 'net' in parsed ? parsed.net : null
  const bits = net?.version === 6 ? 128 : 32
  const prefixes = net ? Array.from({ length: Math.min(bits - net.prefix, 16) }, (_, i) => net.prefix + i + 1) : []
  const target = prefixes.includes(Number(split)) ? Number(split) : (prefixes[0] ?? 0)
  const parts = useMemo(() => (net && target ? splitSubnet(net, target) : null), [net, target])

  let member: { text: string; error: boolean } | null = null
  if (net && ip.trim()) {
    try {
      const inside = contains(net, ip)
      member = { text: inside ? `Yes, ${ip.trim()} is inside ${net.network}/${net.prefix}.` : `No, ${ip.trim()} is outside ${net.network}/${net.prefix}.`, error: false }
    } catch (e) {
      member = { text: errorMessage(e), error: true }
    }
  }
  const row = (label: string, value: string | null, hint?: string) =>
    value !== null && (
      <KeyValue label={label} hint={hint}>
        <span className="flex items-center justify-between gap-2">
          {value}
          <CopyButton text={value} size="xs" label={`Copy ${label.toLowerCase()}`} />
        </span>
      </KeyValue>
    )

  return (
    <ToolLayout>
      <div className="grid gap-4 sm:max-w-3xl sm:grid-cols-2">
        <Field label="Network" hint="IPv4 or IPv6, like 10.20.0.0/22 or 10.20.0.0 255.255.252.0" error={parsed && 'error' in parsed ? parsed.error : null}>
          {(p) => <Input {...p} value={input} onChange={(e) => setInput(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="off" />}
        </Field>
        <Field label="Is this address inside it?" hint={member && !member.error ? <span className="font-medium text-fg">{member.text}</span> : 'Optional'} error={member?.error ? member.text : null}>
          {(p) => <Input {...p} value={ip} onChange={(e) => setIp(e.target.value)} className="font-mono" placeholder="10.20.1.7" spellCheck={false} />}
        </Field>
      </div>
      <Panes>
        <Pane title="Details" meta={net?.kind} fill={false}>
          {net ? (
            <dl>
              {row('Range', `${net.network} – ${net.last}`)}
              {row('Usable hosts', `${net.firstHost} – ${net.lastHost}`, `${count(net.usable)} address${net.usable === 1n ? '' : 'es'}`)}
              {row('Network', `${net.network}/${net.prefix}`)}
              {row('Broadcast', net.broadcast)}
              {row('Subnet mask', net.mask)}
              {row('Wildcard mask', net.wildcard, 'Used in Cisco access lists')}
              <KeyValue label="Total addresses">{count(net.total)}</KeyValue>
            </dl>
          ) : (
            <EmptyState title="Enter a network above">You’ll see its range, mask and usable addresses.</EmptyState>
          )}
        </Pane>
        <Pane
          title="Split it"
          fill={false}
          actions={
            parts &&
            parts.total > 0n && (
              <>
                <Select aria-label="Size of each part" value={String(target)} onChange={(e) => setSplit(e.target.value)} className="h-7 w-auto py-0 text-xs">
                  {prefixes.map((p) => (
                    <option key={p} value={p}>
                      into /{p}s
                    </option>
                  ))}
                </Select>
                <CopyButton label="Copy the list" text={() => parts.subnets.map((s) => `${s.network}/${s.prefix}`).join('\n')} />
              </>
            )
          }
        >
          {parts && parts.total > 0n ? (
            <>
              <p className="border-b border-line px-3.5 py-2 text-[13px] text-fg-muted">
                {count(parts.total)} networks{parts.total > BigInt(parts.subnets.length) && `. The first ${parts.subnets.length} are listed`}.
              </p>
              <ul className="font-mono text-[13px]">
                {parts.subnets.map((s) => (
                  <li key={s.network} className="flex flex-wrap justify-between gap-x-4 border-b border-line px-3.5 py-1.5 last:border-b-0">
                    <span className="text-fg">
                      {s.network}/{s.prefix}
                    </span>
                    <span className="text-fg-subtle">
                      {s.firstHost} – {s.lastHost}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState title={net ? 'A single address can’t be split' : 'Nothing to split yet'} />
          )}
        </Pane>
      </Panes>
    </ToolLayout>
  )
}
