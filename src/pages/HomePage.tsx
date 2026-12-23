import { Link } from 'react-router-dom'
import { ArrowRight, Command, Database, FileSpreadsheet, Gauge, Infinity as InfinityIcon, Lock, Search, ShieldCheck, Sparkles, WifiOff, Workflow } from 'lucide-react'
import { CATEGORIES, TOOLS, toolById, type ToolDef } from '@/tools/registry'
import { ToolCard } from '@/components/ToolCard'
import { Kbd, MOD_KEY } from '@/components/ui/misc'
import { useUi } from '@/store/ui'
import { usePrefs } from '@/store/prefs'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

const pillars = [
  { icon: Lock, title: 'Private by design', text: 'Everything runs in your browser. Nothing is uploaded, logged or stored on a server, because there isn’t one.' },
  { icon: InfinityIcon, title: 'Free, no account', text: 'Every tool is available to everyone, with no sign-up, usage caps or paywall.' },
  { icon: Gauge, title: 'Built for real data', text: 'Open CSV and Excel files with millions of rows. An in-browser DuckDB engine does the heavy lifting.' },
  { icon: Command, title: 'Keyboard-first', text: `Press ${MOD_KEY} K to jump to any tool. Paste and go: most tools work as you type.` },
  { icon: Workflow, title: 'One workbench', text: 'Tools connect. Query a CSV, convert the result to JSON, then diff it, without switching sites.' },
  { icon: WifiOff, title: 'Works offline', text: 'Install it as an app. Once loaded, Toolsmith keeps working without a connection.' },
]

const faqs = [
  { q: 'Is my data really not uploaded?', a: 'Yes. Toolsmith is a static web app. Files and text are processed by JavaScript and WebAssembly running in your browser tab. You can disconnect from the internet after loading and every tool still works.' },
  { q: 'How large a file can I open?', a: 'It depends on your device’s memory. Files of a few hundred megabytes and millions of rows work on a typical laptop. SQL queries run in DuckDB, which handles large files efficiently.' },
  { q: 'Is it really free?', a: 'Yes. There are no accounts, limits or premium tiers. It costs almost nothing to run, because your browser does the work.' },
  { q: 'Does it store anything?', a: 'Only your preferences and, if you leave the option on, your last inputs per tool, in your browser’s local storage. You can turn that off or clear it in Settings.' },
]

export default function HomePage() {
  useDocumentTitle()
  const setPalette = useUi((s) => s.setPalette)
  const recent = usePrefs((s) => s.recent)
  const recentTools = recent.map(toolById).filter((t): t is ToolDef => Boolean(t)).slice(0, 4)
  const popular = TOOLS.filter((t) => t.popular)

  return (
    <div className="overflow-x-clip">
      {/* Hero */}
      <section className="relative">
        <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)] opacity-60" aria-hidden />
        <div className="pointer-events-none absolute top-[-10rem] left-1/2 h-[28rem] w-[60rem] -translate-x-1/2 rounded-full bg-accent/15 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 pt-16 pb-20 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <Link
              to="/tools/sql"
              className="inline-flex animate-[rise-in_400ms_ease-out] items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-medium text-fg-muted shadow-sm backdrop-blur hover:text-fg"
            >
              <Sparkles className="size-3.5 text-accent" aria-hidden />
              New: query CSV and Excel with SQL in your browser
              <ArrowRight className="size-3" aria-hidden />
            </Link>
            <h1 className="mt-6 animate-[rise-in_500ms_ease-out] text-4xl font-semibold tracking-tight text-balance text-fg sm:text-6xl">
              Developer and data tools that <span className="bg-gradient-to-r from-orange-500 via-amber-500 to-rose-500 bg-clip-text text-transparent">never leave your browser</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl animate-[rise-in_600ms_ease-out] text-base leading-relaxed text-pretty text-fg-muted sm:text-lg">
              40+ tools to format JSON, decode tokens, test regex, convert files and query spreadsheets with SQL. No sign-up, no uploads, no limits.
            </p>
            <div className="mt-8 flex animate-[rise-in_700ms_ease-out] flex-wrap items-center justify-center gap-3">
              <Link to="/tools" className="inline-flex h-11 items-center gap-2 rounded-xl bg-inverse px-5 text-[15px] font-medium text-inverse-fg shadow-sm hover:opacity-90">
                Browse all tools <ArrowRight className="size-4" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => setPalette(true)}
                className="inline-flex h-11 items-center gap-3 rounded-xl border border-line-strong bg-surface px-4 text-[15px] text-fg-muted shadow-sm hover:text-fg"
              >
                <Search className="size-4" aria-hidden />
                Find a tool
                <span className="hidden gap-0.5 sm:flex">
                  <Kbd>{MOD_KEY}</Kbd>
                  <Kbd>K</Kbd>
                </span>
              </button>
            </div>
            <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-fg-subtle">
              <ShieldCheck className="size-3.5 text-success" aria-hidden /> 100% client-side. Your tokens, credentials and customer data stay on your device.
            </p>
          </div>

          <HeroPreview />
        </div>
      </section>

      {recentTools.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 pb-12">
          <h2 className="mb-4 text-sm font-semibold text-fg-muted">Jump back in</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentTools.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </div>
        </section>
      )}

      {/* Popular */}
      <section className="mx-auto max-w-6xl px-5 py-12">
        <SectionHeading eyebrow="Most used" title="Popular tools" action={<Link to="/tools" className="text-sm font-medium text-accent hover:underline">See all {TOOLS.length} tools →</Link>} />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {popular.map((t) => (
            <ToolCard key={t.id} tool={t} />
          ))}
        </div>
      </section>

      {/* Pillars */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <SectionHeading eyebrow="Why Toolsmith" title="Stop pasting secrets into random websites" text="Every developer has pasted an API response, a JWT or a customer export into a site and hoped for the best. Toolsmith removes that risk." />
          <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {pillars.map((p) => (
              <div key={p.title}>
                <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <p.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-fg">{p.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-fg-muted">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <SectionHeading eyebrow="Everything in one place" title="Seven toolboxes, one workbench" />
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((c) => {
            const tools = TOOLS.filter((t) => t.category === c.id)
            return (
              <div key={c.id} className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-card">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-fg ring-1 ring-line">
                    <c.icon className="size-[18px]" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-semibold text-fg">{c.label}</h3>
                    <p className="text-xs text-fg-subtle">{tools.length} tools</p>
                  </div>
                </div>
                <p className="mt-3 text-[13px] text-fg-muted">{c.description}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {tools.map((t) => (
                    <li key={t.id}>
                      <Link to={`/tools/${t.id}`} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-xs text-fg-muted transition-colors hover:border-line-strong hover:text-fg">
                        <t.icon className="size-3" aria-hidden />
                        {t.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </section>

      {/* Data callout */}
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="relative overflow-hidden rounded-3xl bg-inverse px-6 py-12 text-inverse-fg sm:px-12">
          <div className="pointer-events-none absolute -right-20 -bottom-24 size-80 rounded-full bg-orange-500/30 blur-3xl" aria-hidden />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="text-xs font-semibold tracking-widest text-orange-400 uppercase">Spreadsheet studio + SQL</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance">A million-row CSV? Open it, clean it, query it.</h2>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed opacity-75">
                Filter, sort, remove duplicates, split columns and fix messy dates. Merge files, build pivot tables and charts, and run real SQL with DuckDB, all without uploading a single row.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/tools/spreadsheet" className="inline-flex h-10 items-center gap-2 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-black hover:bg-orange-400">
                  <FileSpreadsheet className="size-4" aria-hidden /> Open a spreadsheet
                </Link>
                <Link to="/tools/sql" className="inline-flex h-10 items-center gap-2 rounded-xl border border-current/20 px-4 text-sm font-medium hover:bg-white/10">
                  <Database className="size-4" aria-hidden /> Try SQL on files
                </Link>
              </div>
            </div>
            <div className="rounded-2xl border border-current/10 bg-black/30 p-4 font-mono text-[12px] leading-6 text-zinc-200">
              <p>
                <span className="text-fuchsia-300">SELECT</span> country, <span className="text-cyan-300">count</span>(*) <span className="text-fuchsia-300">AS</span> orders,
              </p>
              <p className="pl-4">
                <span className="text-cyan-300">round</span>(<span className="text-cyan-300">sum</span>(total), <span className="text-amber-300">2</span>) <span className="text-fuchsia-300">AS</span> revenue
              </p>
              <p>
                <span className="text-fuchsia-300">FROM</span> <span className="text-emerald-300">'orders.csv'</span>
              </p>
              <p>
                <span className="text-fuchsia-300">GROUP BY</span> country <span className="text-fuchsia-300">ORDER BY</span> revenue <span className="text-fuchsia-300">DESC</span>;
              </p>
              <p className="mt-2 text-zinc-500">-- 1,204,881 rows scanned in 184 ms</p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 pb-20">
        <SectionHeading eyebrow="FAQ" title="Questions, answered" center />
        <div className="mt-8 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface">
          {faqs.map((f) => (
            <details key={f.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium text-fg">
                {f.q}
                <span className="text-fg-subtle transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}

function SectionHeading({ eyebrow, title, text, action, center }: { eyebrow: string; title: string; text?: string; action?: React.ReactNode; center?: boolean }) {
  return (
    <div className={center ? 'text-center' : 'flex flex-wrap items-end justify-between gap-4'}>
      <div className={center ? '' : 'max-w-2xl'}>
        <p className="text-xs font-semibold tracking-widest text-accent uppercase">{eyebrow}</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{title}</h2>
        {text && <p className="mt-3 text-[15px] leading-relaxed text-fg-muted">{text}</p>}
      </div>
      {action}
    </div>
  )
}

/** Decorative app-window mock showing a JSON tool. */
function HeroPreview() {
  return (
    <div className="relative mx-auto mt-14 max-w-5xl animate-[rise-in_800ms_ease-out]" aria-hidden>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-red-400/80" />
          <span className="size-2.5 rounded-full bg-amber-400/80" />
          <span className="size-2.5 rounded-full bg-emerald-400/80" />
          <span className="ml-3 rounded-md bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] text-fg-subtle">toolsmith.dev/tools/jwt</span>
        </div>
        <div className="grid text-left md:grid-cols-[200px_1fr_1fr]">
          <div className="hidden space-y-1 border-r border-line p-3 md:block">
            {['json-formatter', 'json-diff', 'jwt', 'base64', 'regex', 'sql', 'spreadsheet'].map((id) => {
              const t = toolById(id)!
              return (
                <div key={id} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] ${id === 'jwt' ? 'bg-surface-2 font-medium text-fg' : 'text-fg-subtle'}`}>
                  <t.icon className={`size-3.5 ${id === 'jwt' ? 'text-accent' : ''}`} />
                  {t.name}
                </div>
              )
            })}
          </div>
          <div className="border-r border-line p-4 font-mono text-[12px] leading-6 break-all">
            <p className="mb-2 font-sans text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">Encoded token</p>
            <span className="text-rose-500">eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9</span>.<span className="text-violet-500">eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImFkbWluIjp0cnVlLCJpYXQiOjE3MzUwMDAwMDB9</span>.
            <span className="text-sky-500">5mhBHqs5_DTLdINd9p5m7ZJ6XD0Xc55kIaCRY5r6HRA</span>
          </div>
          <div className="p-4 font-mono text-[12px] leading-6">
            <p className="mb-2 font-sans text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">Payload</p>
            <p>{'{'}</p>
            <p className="pl-4">
              <span className="text-[var(--syn-property)]">"sub"</span>: <span className="text-[var(--syn-string)]">"1234567890"</span>,
            </p>
            <p className="pl-4">
              <span className="text-[var(--syn-property)]">"name"</span>: <span className="text-[var(--syn-string)]">"Ada Lovelace"</span>,
            </p>
            <p className="pl-4">
              <span className="text-[var(--syn-property)]">"admin"</span>: <span className="text-[var(--syn-bool)]">true</span>,
            </p>
            <p className="pl-4">
              <span className="text-[var(--syn-property)]">"iat"</span>: <span className="text-[var(--syn-number)]">1735000000</span>
            </p>
            <p>{'}'}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-0.5 font-sans text-[11px] font-medium text-success">
              <ShieldCheck className="size-3" /> Signature verified
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
