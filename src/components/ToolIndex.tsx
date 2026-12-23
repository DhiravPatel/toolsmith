import { Link } from 'react-router-dom'
import { CATEGORIES, TOOLS, type Category, type ToolDef } from '@/tools/registry'

export function ToolRow({ tool }: { tool: ToolDef }) {
  return (
    <Link to={`/tools/${tool.id}`} className="group block py-2.5">
      <span className="text-[15px] font-medium text-fg underline-offset-4 group-hover:text-accent group-hover:underline">{tool.name}</span>
      <span className="mt-0.5 block text-[13px] leading-snug text-fg-muted">{tool.description}</span>
    </Link>
  )
}

/** The catalogue: one ruled row per group, tools set in columns beside its name. */
export function ToolIndex({ categories = CATEGORIES }: { categories?: Category[] }) {
  return (
    <div className="border-b border-line">
      {categories.map((c) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`} className="grid gap-x-10 gap-y-2 border-t border-line py-6 lg:grid-cols-[13rem_1fr]">
          <h2 id={`cat-${c.id}`} className="pt-2.5 text-[15px] leading-6 font-semibold text-fg">
            {c.label}
          </h2>
          <ul className="grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
            {TOOLS.filter((t) => t.category === c.id).map((t) => (
              <li key={t.id}>
                <ToolRow tool={t} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
