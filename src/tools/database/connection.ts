/** Read and write database connection strings. Pure. */
export type Engine = 'postgresql' | 'mysql' | 'sqlserver' | 'mongodb' | 'redis'
export interface Connection {
  engine: Engine
  host: string
  port: string
  user: string
  password: string
  database: string
  /** Extra settings, such as sslmode=require. */
  options: Record<string, string>
  /** mongodb+srv or rediss */
  variant: '' | 'srv' | 'tls'
}
export const ENGINES: { value: Engine; label: string; port: string }[] = [
  { value: 'postgresql', label: 'PostgreSQL', port: '5432' },
  { value: 'mysql', label: 'MySQL', port: '3306' },
  { value: 'sqlserver', label: 'SQL Server', port: '1433' },
  { value: 'mongodb', label: 'MongoDB', port: '27017' },
  { value: 'redis', label: 'Redis', port: '6379' },
]
export const emptyConnection = (engine: Engine = 'postgresql'): Connection => ({ engine, host: 'localhost', port: '', user: '', password: '', database: '', options: {}, variant: '' })

const SCHEMES: Record<string, Engine> = { postgres: 'postgresql', postgresql: 'postgresql', mysql: 'mysql', mariadb: 'mysql', sqlserver: 'sqlserver', mssql: 'sqlserver', mongodb: 'mongodb', redis: 'redis', rediss: 'redis' }
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function parseConnection(input: string): { connection: Connection; notes: string[] } {
  // Accept DATABASE_URL="…" straight from a .env file.
  const text = input.trim().replace(/^(export\s+)?[A-Z_][A-Z\d_]*\s*=\s*(?=["']?(jdbc:|\w+(\+\w+)?:\/\/))/i, '').replace(/^(["'])([\s\S]*)\1;?$/, '$2')
  const notes: string[] = []
  const pairs = (s: string, sep: RegExp) => Object.fromEntries(s.split(sep).filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')).trim(), x.slice(x.indexOf('=') + 1).trim()]))

  if (/^jdbc:sqlserver:/i.test(text)) {
    const m = /^jdbc:sqlserver:\/\/([^:;\\]+)?(?:\\[^:;]+)?(?::(\d+))?;?(.*)$/i.exec(text)!
    const { user = '', username = '', password = '', databaseName = '', database = '', ...options } = pairs(m[3], /;/) as Record<string, string>
    return { connection: { ...emptyConnection('sqlserver'), host: m[1] ?? 'localhost', port: m[2] ?? '', user: user || username, password, database: databaseName || database, options }, notes }
  }
  const url = /^(?:jdbc:)?([a-z]+)(?:\+(\w+))?:\/\/(.*)$/is.exec(text)
  if (url) {
    const engine = SCHEMES[url[1].toLowerCase()]
    if (!engine) throw new Error(`“${url[1]}” is not a database Toolsmith knows. It reads PostgreSQL, MySQL, SQL Server, MongoDB and Redis.`)
    let rest = url[3]
    const options: Record<string, string> = {}
    const query = rest.indexOf('?')
    // A ? inside an unescaped password comes before the @.
    const at0 = rest.lastIndexOf('@')
    if (query > at0) {
      for (const [k, v] of new URLSearchParams(rest.slice(query + 1))) options[k] = v
      rest = rest.slice(0, query)
    }
    // The last @ splits the login from the host, even if the password has one too.
    const at = rest.lastIndexOf('@')
    const login = at >= 0 ? rest.slice(0, at) : ''
    const [hostPart, ...db] = rest.slice(at + 1).split('/')
    const colon = login.indexOf(':')
    let user = decode(colon >= 0 ? login.slice(0, colon) : login)
    const rawPassword = colon >= 0 ? login.slice(colon + 1) : ''
    let password = decode(rawPassword)
    if (/[@/?#[\]\s:]/.test(rawPassword) || /%(?![\da-f]{2})/i.test(rawPassword)) notes.push('The password has special characters that are not escaped, so many programs will misread this address. The versions below are safe to use.')
    if (/^jdbc:/i.test(text)) {
      user ||= options.user ?? ''
      password ||= options.password ?? ''
      delete options.user
      delete options.password
    }
    const port = /:(\d+)$/.exec(hostPart)
    const host = port && !hostPart.includes(',') ? hostPart.slice(0, -port[0].length) : hostPart
    return { connection: { engine, host: host || 'localhost', port: port && !hostPart.includes(',') ? port[1] : '', user, password, database: decode(db.join('/')), options, variant: url[2]?.toLowerCase() === 'srv' ? 'srv' : url[1].toLowerCase() === 'rediss' ? 'tls' : '' }, notes }
  }
  if (/\b(server|data source|host)\s*=/i.test(text)) {
    const semi = /;\s*[\w ]+=/.test(text)
    const raw = semi ? Object.fromEntries([...text.matchAll(/([\w ]+?)\s*=\s*("(?:[^"]|"")*"|'(?:[^']|'')*'|[^;]*)/g)].map((m) => [m[1].trim(), /^"/.test(m[2]) ? m[2].slice(1, -1).replace(/""/g, '"') : /^'/.test(m[2]) ? m[2].slice(1, -1).replace(/''/g, "'") : m[2].trim()])) : Object.fromEntries([...text.matchAll(/(\w+)\s*=\s*('(?:[^'\\]|\\.)*'|\S*)/g)].map((m) => [m[1], m[2].replace(/^'(.*)'$/, '$1').replace(/\\(['\\])/g, '$1')]))
    const lower = new Map(Object.entries(raw as Record<string, string>).map(([k, v]) => [k.toLowerCase().replace(/\s+/g, ' '), v]))
    const take = (...keys: string[]) => {
      for (const k of keys) {
        const v = lower.get(k)
        if (v !== undefined) {
          lower.delete(k)
          return v
        }
      }
      return ''
    }
    const server = take('server', 'data source', 'host', 'address').replace(/^tcp:/i, '')
    const [host, commaPort] = server.split(',')
    const explicitPort = take('port')
    const mssql = semi && (/data source|initial catalog|trustservercertificate|integrated security|encrypt/i.test(text) || commaPort !== undefined)
    const engine: Engine = mssql ? 'sqlserver' : explicitPort === '3306' || lower.has('uid') ? 'mysql' : 'postgresql'
    const user = take('user id', 'uid', 'username', 'user')
    const password = take('password', 'pwd')
    const database = take('initial catalog', 'database', 'dbname')
    return { connection: { engine, host: host.trim() || 'localhost', port: (commaPort ?? explicitPort).trim(), user, password, database, options: Object.fromEntries(lower), variant: '' }, notes }
  }
  throw new Error('This is not a connection string. It should look like postgresql://user:password@host:5432/database.')
}

export interface Output {
  label: string
  text: string
}

export function connectionOutputs(c: Connection): Output[] {
  const e = encodeURIComponent
  const std = ENGINES.find((x) => x.value === c.engine)!
  const port = c.port || std.port
  const login = c.user || c.password ? `${e(c.user)}${c.password ? `:${e(c.password)}` : ''}@` : ''
  const qs = new URLSearchParams(c.options).toString()
  const query = qs ? `?${qs}` : ''
  const portPart = c.host.includes(',') || c.variant === 'srv' ? '' : `:${port}`
  const shell = (s: string) => (/^[\w.@%+=:,/-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)
  const js = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  const env = (s: string) => (/[\s#"'$`\\]/.test(s) ? `'${s.replace(/'/g, "\\'")}'` : s)
  const node = (extra = '') => `{\n  host: ${js(c.host)},\n  port: ${port},\n  user: ${js(c.user)},\n  password: ${js(c.password)},\n  database: ${js(c.database)},${extra}\n}`
  switch (c.engine) {
    case 'postgresql': {
      const u = `postgresql://${login}${c.host}${portPart}/${e(c.database)}${query}`
      const kv = (k: string, v: string) => (v ? `${k}=${/[\s'\\]/.test(v) ? `'${v.replace(/(['\\])/g, '\\$1')}'` : v}` : '')
      return [
        { label: 'URL', text: u },
        { label: '.env', text: `DATABASE_URL="${u}"` },
        { label: 'Separate variables', text: `PGHOST=${env(c.host)}\nPGPORT=${port}\nPGUSER=${env(c.user)}\nPGPASSWORD=${env(c.password)}\nPGDATABASE=${env(c.database)}` },
        { label: 'psql', text: `psql ${shell(u)}` },
        { label: 'Key and value (libpq)', text: [kv('host', c.host), kv('port', port), kv('user', c.user), kv('password', c.password), kv('dbname', c.database), ...Object.entries(c.options).map(([k, v]) => kv(k, v))].filter(Boolean).join(' ') },
        { label: 'JDBC', text: `jdbc:postgresql://${c.host}${portPart}/${e(c.database)}?${new URLSearchParams({ user: c.user, password: c.password, ...c.options })}` },
        { label: 'Node.js (pg)', text: `new Pool(${node(c.options.sslmode && c.options.sslmode !== 'disable' ? '\n  ssl: true,' : '')})` },
        { label: 'Python (SQLAlchemy)', text: `postgresql+psycopg://${login}${c.host}${portPart}/${e(c.database)}${query}` },
        { label: '.NET (Npgsql)', text: `Host=${c.host};Port=${port};Username=${ado(c.user)};Password=${ado(c.password)};Database=${ado(c.database)}` },
      ]
    }
    case 'mysql': {
      const u = `mysql://${login}${c.host}${portPart}/${e(c.database)}${query}`
      return [
        { label: 'URL', text: u },
        { label: '.env', text: `DATABASE_URL="${u}"` },
        { label: 'mysql command (asks for the password)', text: `mysql -h ${shell(c.host)} -P ${port} -u ${shell(c.user || 'root')} -p${c.database ? ` ${shell(c.database)}` : ''}` },
        { label: 'JDBC', text: `jdbc:mysql://${c.host}${portPart}/${e(c.database)}?${new URLSearchParams({ user: c.user, password: c.password, ...c.options })}` },
        { label: 'Node.js (mysql2)', text: `mysql.createPool(${node()})` },
        { label: 'Python (SQLAlchemy)', text: `mysql+pymysql://${login}${c.host}${portPart}/${e(c.database)}${query}` },
        { label: 'Go', text: `${c.user}:${c.password}@tcp(${c.host}${portPart})/${c.database}?parseTime=true` },
        { label: '.NET', text: `Server=${c.host};Port=${port};Uid=${ado(c.user)};Pwd=${ado(c.password)};Database=${ado(c.database)}` },
      ]
    }
    case 'sqlserver': {
      const opts = Object.entries(c.options).map(([k, v]) => `;${k}=${v}`).join('')
      const jdbc = (v: string) => (/[;{}\s]/.test(v) ? `{${v.replace(/}/g, '}}')}}` : v)
      return [
        { label: '.NET', text: `Server=${c.host},${port};Database=${ado(c.database)};User Id=${ado(c.user)};Password=${ado(c.password)}${opts}` },
        { label: 'JDBC', text: `jdbc:sqlserver://${c.host}:${port};databaseName=${jdbc(c.database)};user=${jdbc(c.user)};password=${jdbc(c.password)}${opts}` },
        { label: 'sqlcmd (asks for the password)', text: `sqlcmd -S ${shell(`${c.host},${port}`)} -U ${shell(c.user)}${c.database ? ` -d ${shell(c.database)}` : ''}` },
        { label: 'Node.js (mssql)', text: `sql.connect(${node().replace('host:', 'server:')})` },
        { label: 'Python (SQLAlchemy)', text: `mssql+pyodbc://${login}${c.host}:${port}/${e(c.database)}?driver=ODBC+Driver+18+for+SQL+Server` },
      ]
    }
    case 'mongodb': {
      const u = `mongodb${c.variant === 'srv' ? '+srv' : ''}://${login}${c.host}${portPart}/${e(c.database)}${query}`
      return [{ label: 'URL', text: u }, { label: '.env', text: `MONGODB_URI="${u}"` }, { label: 'mongosh', text: `mongosh ${shell(u)}` }, { label: 'Node.js', text: `new MongoClient(${js(u)})` }]
    }
    case 'redis': {
      const u = `redis${c.variant === 'tls' ? 's' : ''}://${login}${c.host}${portPart}/${e(c.database)}${query}`
      return [
        { label: 'URL', text: u },
        { label: '.env', text: `REDIS_URL="${u}"` },
        { label: 'redis-cli', text: `redis-cli${c.variant === 'tls' ? ' --tls' : ''} -h ${shell(c.host)} -p ${port}${c.database ? ` -n ${shell(c.database)}` : ''}${c.user ? ` --user ${shell(c.user)}` : ''}${c.password ? ' --askpass' : ''}` },
      ]
    }
  }
}
const ado = (v: string) => (/[;'"=\s]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
