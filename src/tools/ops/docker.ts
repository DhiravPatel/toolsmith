/** docker run → compose.yaml. Pure. */
import { stringify } from 'yaml'
import { shellWords } from '@/lib/shell'

const SHORT: Record<string, string> = { p: 'publish', v: 'volume', e: 'env', w: 'workdir', u: 'user', l: 'label', m: 'memory', h: 'hostname', c: 'cpu-shares' }
const SHORT_BOOL: Record<string, string> = { d: 'detach', i: 'interactive', t: 'tty', P: 'publish-all' }
const BOOL = new Set(['detach', 'interactive', 'tty', 'publish-all', 'rm', 'privileged', 'init', 'read-only', 'no-healthcheck', 'oom-kill-disable', 'sig-proxy', 'quiet'])
const LISTS: Record<string, string> = {
  publish: 'ports', volume: 'volumes', env: 'environment', 'env-file': 'env_file', label: 'labels', 'cap-add': 'cap_add', 'cap-drop': 'cap_drop',
  'add-host': 'extra_hosts', device: 'devices', dns: 'dns', 'dns-search': 'dns_search', 'security-opt': 'security_opt', tmpfs: 'tmpfs', expose: 'expose', 'volumes-from': 'volumes_from', 'group-add': 'group_add',
}
const SCALARS: Record<string, string> = {
  name: 'container_name', restart: 'restart', workdir: 'working_dir', user: 'user', hostname: 'hostname', entrypoint: 'entrypoint', memory: 'mem_limit', 'memory-swap': 'memswap_limit', 'memory-reservation': 'mem_reservation',
  cpus: 'cpus', 'cpu-shares': 'cpu_shares', cpuset: 'cpuset', 'cpuset-cpus': 'cpuset', 'shm-size': 'shm_size', platform: 'platform', pull: 'pull_policy', pid: 'pid', ipc: 'ipc', userns: 'userns_mode', runtime: 'runtime', 'stop-signal': 'stop_signal', 'mac-address': 'mac_address', 'pids-limit': 'pids_limit',
}
const HEALTH: Record<string, string> = { 'health-cmd': 'test', 'health-interval': 'interval', 'health-timeout': 'timeout', 'health-retries': 'retries', 'health-start-period': 'start_period' }
const VALUE_FLAGS = new Set([...Object.keys(LISTS), ...Object.keys(SCALARS), ...Object.keys(HEALTH), 'network', 'net', 'network-alias', 'ip', 'mount', 'ulimit', 'sysctl', 'log-driver', 'log-opt', 'gpus', 'stop-timeout', 'link', 'cidfile', 'cgroupns', 'annotation'])

export function dockerRunToCompose(input: string): { yaml: string; warnings: string[] } {
  const words = shellWords(input.trim().replace(/^\$\s+/, ''))
  if (words[0] === 'sudo') words.shift()
  if (!/^(docker|podman|nerdctl)$/.test(words[0] ?? '')) throw new Error('The command should start with "docker run".')
  let i = 1
  if (words[i] === 'container') i++
  if (words[i] !== 'run' && words[i] !== 'create') throw new Error('Only "docker run" commands can be converted.')
  i++

  const svc: Record<string, unknown> = {}
  const lists: Record<string, string[]> = {}
  const networks: string[] = []
  const aliases: string[] = []
  const health: Record<string, unknown> = {}
  const logging: { driver?: string; options?: Record<string, string> } = {}
  const mounts: Record<string, unknown>[] = []
  const warnings: string[] = []
  let ip = ''
  const kv = (v: string): [string, string] => {
    const at = v.indexOf('=')
    return at < 0 ? [v, ''] : [v.slice(0, at), v.slice(at + 1)]
  }
  const num = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? Number(v) : v)

  const apply = (name: string, v: string) => {
    if (LISTS[name]) (lists[LISTS[name]] ??= []).push(v)
    else if (name === 'pull') svc.pull_policy = v
    else if (SCALARS[name]) svc[SCALARS[name]] = ['cpus', 'cpu-shares', 'pids-limit'].includes(name) ? num(v) : v
    else if (name === 'network' || name === 'net') networks.push(v)
    else if (name === 'network-alias') aliases.push(v)
    else if (name === 'ip') ip = v
    else if (HEALTH[name]) health[HEALTH[name]] = name === 'health-cmd' ? ['CMD-SHELL', v] : num(v)
    else if (name === 'log-driver') logging.driver = v
    else if (name === 'log-opt') {
      const [k, x] = kv(v)
      ;(logging.options ??= {})[k] = x
    } else if (name === 'ulimit') {
      const [k, x] = kv(v)
      const [soft, hard] = x.split(':')
      ;((svc.ulimits ??= {}) as Record<string, unknown>)[k] = hard ? { soft: num(soft), hard: num(hard) } : num(soft)
    } else if (name === 'sysctl') {
      const [k, x] = kv(v)
      ;((svc.sysctls ??= {}) as Record<string, unknown>)[k] = num(x)
    } else if (name === 'stop-timeout') svc.stop_grace_period = `${v}s`
    else if (name === 'gpus') svc.deploy = { resources: { reservations: { devices: [{ driver: 'nvidia', count: v === 'all' ? 'all' : num(v), capabilities: ['gpu'] }] } } }
    else if (name === 'mount') {
      const o = Object.fromEntries(v.split(',').map(kv))
      const source = o.source ?? o.src
      mounts.push({ type: o.type || 'volume', ...(source && { source }), target: o.target ?? o.destination ?? o.dst, ...(('readonly' in o || 'ro' in o) && o.readonly !== 'false' && { read_only: true }) })
    } else if (name === 'privileged') svc.privileged = true
    else if (name === 'init') svc.init = true
    else if (name === 'read-only') svc.read_only = true
    else if (name === 'interactive') svc.stdin_open = true
    else if (name === 'tty') svc.tty = true
    else if (name === 'no-healthcheck') health.disable = true
    else if (name === 'rm') warnings.push('--rm has no Compose equivalent. Use "docker compose down" or "docker compose run --rm".')
    else if (name === 'publish-all') warnings.push('-P (publish every port) has no Compose equivalent. List the ports you need.')
    else if (name !== 'detach' && name !== 'quiet') warnings.push(`--${name} was not converted.`)
  }

  for (; i < words.length && words[i].startsWith('-') && words[i] !== '-'; i++) {
    const w = words[i]
    const next = () => {
      if (i + 1 >= words.length) throw new Error(`${w} needs a value after it.`)
      return words[++i]
    }
    if (w === '--') {
      i++
      break
    }
    if (w.startsWith('--')) {
      const eq = w.indexOf('=')
      const name = eq < 0 ? w.slice(2) : w.slice(2, eq)
      if (BOOL.has(name)) {
        if (eq < 0 || w.slice(eq + 1) !== 'false') apply(name, '')
      } else if (eq >= 0) apply(name, w.slice(eq + 1))
      else if (VALUE_FLAGS.has(name)) apply(name, next())
      else throw new Error(`I don't recognise ${w}, so I can't tell whether the next word belongs to it. Write it as ${w}=value or remove it.`)
    } else
      for (let j = 1; j < w.length; j++) {
        if (SHORT_BOOL[w[j]]) apply(SHORT_BOOL[w[j]], '')
        else if (SHORT[w[j]]) {
          apply(SHORT[w[j]], j + 1 < w.length ? w.slice(j + 1).replace(/^=/, '') : next())
          break
        } else throw new Error(`I don't recognise -${w[j]}.`)
      }
  }

  const image = words[i]
  if (!image) throw new Error('There is no image name in this command.')
  const command = words.slice(i + 1)
  const service: Record<string, unknown> = { image, ...svc, ...lists }
  if (mounts.length) service.volumes = [...(lists.volumes ?? []), ...mounts]
  if (command.length) service.command = command
  if (Object.keys(health).length) service.healthcheck = health
  if (logging.driver || logging.options) service.logging = logging

  const doc: Record<string, unknown> = {}
  const mode = networks.find((n) => /^(host|none|bridge|container:.+)$/.test(n))
  const custom = networks.filter((n) => n !== mode)
  if (mode && mode !== 'bridge') service.network_mode = mode
  if (custom.length) {
    service.networks = aliases.length || ip ? Object.fromEntries(custom.map((n, k) => [n, k ? {} : { ...(aliases.length && { aliases }), ...(ip && { ipv4_address: ip }) }])) : custom
    doc.networks = Object.fromEntries(custom.map((n) => [n, { external: true }]))
    warnings.push(`The network ${custom.join(', ')} must already exist. Remove "external: true" to let Compose create it.`)
  }
  const named = new Set<string>()
  for (const v of lists.volumes ?? []) {
    const src = v.includes(':') ? v.split(':')[0] : ''
    if (/^[A-Za-z\d][\w.-]+$/.test(src)) named.add(src)
  }
  for (const m of mounts) if (m.type === 'volume' && m.source) named.add(String(m.source))
  if (named.size) {
    doc.volumes = Object.fromEntries([...named].map((n) => [n, { external: true, name: n }]))
    warnings.push(`The volume ${[...named].join(', ')} is marked external so your existing data is used. Remove that to start with an empty one.`)
  }

  const base = String(svc.container_name ?? image.split('/').pop()!.split(/[:@]/)[0])
  const name = base.toLowerCase().replace(/[^a-z\d_-]/g, '-') || 'app'
  return { yaml: stringify({ services: { [name]: service }, ...doc }, { lineWidth: 0, version: '1.1' }), warnings }
}
