import { ShieldCheck } from 'lucide-react'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

const sections = [
  {
    title: 'Your data never leaves your device',
    body: 'Toolsmith is a static web application. When you paste text or open a file, it is processed by JavaScript and WebAssembly running inside your browser tab. There is no backend that receives, logs or stores your input. You can confirm this in your browser’s developer tools: using a tool makes no network requests with your data.',
  },
  {
    title: 'What is stored, and where',
    body: 'Your preferences (theme, editor settings, favourites and recently used tools) are saved in your browser’s local storage. If “Remember tool inputs” is on, the last input of each tool is also kept there so you can pick up where you left off. Large inputs (over about 250 KB) are never persisted. You can turn this off or clear everything in Settings at any time.',
  },
  {
    title: 'Network requests',
    body: 'The app downloads its own code and fonts. The SQL engine (DuckDB-WASM) is downloaded from the jsDelivr CDN the first time you use SQL tools and then cached. These downloads contain code only; your files and queries are never sent anywhere.',
  },
  {
    title: 'No accounts, no tracking',
    body: 'There are no accounts, cookies for advertising, or third-party trackers. Because nothing is collected, there is nothing to sell, leak or hand over.',
  },
  {
    title: 'Security notes',
    body: 'Random values (UUIDs, passwords, secrets) use the Web Crypto API’s cryptographically secure generator. JWT signatures are verified locally with Web Crypto. Rendered Markdown is sanitised with DOMPurify before display.',
  },
]

export default function PrivacyPage() {
  useDocumentTitle('Privacy')
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-14">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success ring-1 ring-success/20">
        <ShieldCheck className="size-6" aria-hidden />
      </span>
      <h1 className="mt-5 text-3xl font-semibold tracking-tight text-fg">Privacy</h1>
      <p className="mt-3 text-lg text-fg-muted">The short version: everything runs in your browser, and nothing you enter is uploaded.</p>
      <div className="mt-10 space-y-8">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-lg font-semibold text-fg">{s.title}</h2>
            <p className="mt-2 leading-relaxed text-fg-muted">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  )
}
