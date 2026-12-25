# Toolsmith

**Developer and data tools that never leave your browser.**

Toolsmith is a free, private workbench for developers and analysts: 55+ tools to format JSON, decode tokens,
test regex, convert files and query CSV and Excel files with SQL, all running entirely in the browser.
No sign-up, no uploads, no limits.

## Tools

| Group | Tools |
| --- | --- |
| JSON & data formats | JSON formatter (code + tree, repair), JSON diff, JSON ↔ YAML, JSON ↔ XML, JSON ↔ CSV, JSON to types (TS, Zod, JSON Schema, Go, Python, Rust), JSON query (JSONPath), JSON Schema validator |
| Encode & decode | Base64 (text & files), URL encode, JWT decoder/verifier/signer, HTML entities, URL parser, number base converter, string escape |
| Generators | UUID v4/v7, ULID & Nano ID, hashes & HMAC, passwords & passphrases, QR codes, lorem ipsum, mock data, chmod calculator, key pairs (PEM, JWK, SSH) |
| Text & code | Regex tester, text diff, SQL formatter, Markdown preview, case converter, word counter, line tools, code formatter (Prettier), hidden character finder |
| API & front end | cURL converter (fetch, Axios, Python, Go, PHP), HTTP codes & MIME types, HTML to JSX, SVG optimiser, image converter, OpenAPI viewer, network capture (HAR) viewer, stack trace decoder (source maps) |
| Config & servers | Config converter (JSON, YAML, TOML, .env, .properties), .env compare, docker run to Compose, subnet calculator, certificate decoder, semver checker, log viewer, Git command finder, secret remover, Kubernetes Secrets |
| Time & colour | Timestamp converter, cron explainer, time-zone converter, colour converter, contrast checker |
| Spreadsheet studio | Viewer & cleaner (filter, sort, dedupe, find/replace, split columns, fix dates, undo), merge/join, split, converter, compare two files (with SQL to sync a table), data quality checks, personal data masking, near-duplicate finder, reshape (unpivot, pivot, flip), JSON to tables |
| SQL & analysis | SQL on files (DuckDB-WASM), with saved queries, Parquet export, placeholders and a query builder, pivot tables, chart builder, data profiler, trends & forecast, what changed (drivers of a rise or fall), relationships (correlation), unusual values, A/B tests & group comparison, customer retention, funnel, customer groups (RFM), 80/20 analysis, bought together |
| Databases | Data to SQL (PostgreSQL, MySQL, SQLite, SQL Server), schema diagram & types, schema compare & migration, query plan viewer (PostgreSQL), list to SQL IN, SQLite viewer (sql.js), SQL checker, schema converter, test data for a schema, connection string builder, SQL recipes, queries for a table (CRUD), backup & restore commands |

Data tools share one in-memory workspace: open a file once and query, pivot, chart or profile it anywhere.
Text tools connect with **Send to…** so you can pipe one tool's output into another.
Most tools have **Copy a link to this**: the input is compressed into the URL fragment, which browsers never send to a
server. Fields that hold secrets are left out.

## Stack

- Vite 8, React 19, TypeScript (strict), Tailwind CSS v4, React Router 7, zustand
- CodeMirror 6 editors, cmdk command palette (⌘K), Radix primitives, sonner toasts
- DuckDB-WASM for SQL, SheetJS for Excel, Papa Parse (in a worker) for CSV, TanStack Virtual for million-row grids
- PWA (vite-plugin-pwa): installable and works offline after the first load
- Light (default), dark and system themes via semantic CSS variables

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # typecheck + lint + unit tests
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Requires Node 20+.

## Project layout

```
src/
  components/
    layout/     App shell, top bar, sidebar, command palette, settings
    tool/       Shared tool kit: Pane, Toolbar, CodeEditor, input/output actions
    data/       DataGrid (virtualised), DatasetPicker, ExportMenu
    ui/         Buttons, fields, dialogs, menus, badges…
  hooks/        useToolState (persisted inputs), useHandoff (Send to…), useHotkey…
  lib/          Formatting, downloads, clipboard, data parsing/export
  store/        Preferences, UI, datasets, handoff
  tools/
    registry.ts Every tool: id, name, category, keywords, lazy component
    <group>/    One folder per category; pure logic in lib files with *.test.ts
  pages/        Home, all tools, tool page, privacy, 404
```

### Adding a tool

1. Create `src/tools/<group>/MyTool.tsx` with a default-exported component (see `json/JsonFormatter.tsx`).
2. Add an entry to `TOOLS` in `src/tools/registry.ts`.
3. Put pure logic in a `lib.ts` next to it and cover it with a `*.test.ts`.

Each tool is code-split, so adding tools does not slow down the first load.

## Deploy

It is a static site: deploy `dist/` anywhere. SPA fallbacks are included for Vercel (`vercel.json`) and
Netlify / Cloudflare Pages (`public/_redirects`). Security headers are set in `vercel.json`.

## Privacy

All processing happens client-side. Preferences and (optionally) the last input of each tool are kept in
`localStorage`; datasets live only in memory. The DuckDB engine is fetched from jsDelivr on first SQL use
and cached; it receives no user data. See `/privacy` in the app.
