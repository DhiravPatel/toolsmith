/** Backup and restore commands. Pure. */
import { shellQuote as sh } from '@/lib/shell'

export type BackupEngine = 'postgresql' | 'mysql' | 'mongodb' | 'sqlite'
export type What = 'all' | 'schema' | 'data'
export interface BackupOptions {
  engine: BackupEngine
  host: string
  port: string
  user: string
  database: string
  /** Only this table, if set. */
  table: string
  what: What
  /** Smaller, faster file that only the database's own tool can read. */
  compressed: boolean
  /** Name of a Docker container to run inside, if set. */
  container: string
  /** Database to restore into. */
  target: string
}
export interface Command {
  title: string
  code: string
  about: string
  careful?: string
}

export function backupCommands(o: BackupOptions): Command[] {
  const db = o.database.trim() || 'my_database'
  const target = o.target.trim() || `${db}_restored`
  const table = o.table.trim()
  const base = `${db.split('/').pop()!.replace(/\.\w+$/, '')}${table ? `-${table}` : ''}${o.what === 'all' ? '' : `-${o.what}`}`.replace(/[^\w.-]+/g, '_')
  const inside = o.container.trim()
  // -i passes the file through. -t would change the bytes and break the backup.
  const run = (cmd: string, env = '') => (inside ? `docker exec -i ${env}${sh(inside)} ${cmd}` : cmd)
  const lineUp = (parts: (string | false)[]) => parts.filter(Boolean).join(' ')
  const host = o.host.trim() || 'localhost'
  const remote = !inside
  const user = o.user.trim()

  if (o.engine === 'postgresql') {
    const conn = lineUp([remote && `-h ${sh(host)}`, remote && `-p ${sh(o.port || '5432')}`, `-U ${sh(user || 'postgres')}`])
    const file = `${base}.${o.compressed ? 'dump' : 'sql'}`
    const restore = o.compressed ? `pg_restore ${conn} -d ${sh(target)} --no-owner --exit-on-error < ${sh(file)}` : `psql ${conn} -d ${sh(target)} -v ON_ERROR_STOP=1 < ${sh(file)}`
    return [
      { title: 'Back up', code: run(lineUp(['pg_dump', conn, o.compressed && '-Fc', o.what === 'schema' && '--schema-only', o.what === 'data' && '--data-only', !o.compressed && '--no-owner', table && `-t ${sh(table)}`, sh(db), `> ${sh(file)}`])), about: `${inside ? 'The official image needs no password from inside the container.' : 'It asks for the password.'} The database stays usable while this runs.` },
      ...(o.what === 'data' ? [] : [{ title: 'Make an empty database', code: run(`createdb ${conn} ${sh(target)}`), about: 'Restoring into a new database means nothing existing is overwritten.' }]),
      { title: 'Restore', code: run(restore), about: o.what === 'data' ? 'The tables must already be there, and empty.' : 'Stops at the first error instead of leaving a half-finished copy unnoticed.' },
      ...(o.compressed ? [{ title: 'See what is in the backup', code: run(`pg_restore --list < ${sh(file)}`), about: 'A quick check that the file is complete and readable.' }] : []),
      ...(table ? [] : [{ title: 'Copy straight to another database', code: run(inside ? `sh -c ${sh(`pg_dump ${conn} --no-owner ${sh(db)} | psql ${conn} -d ${sh(target)} -v ON_ERROR_STOP=1`)}` : `pg_dump ${conn} --no-owner ${sh(db)} | psql ${conn} -d ${sh(target)} -v ON_ERROR_STOP=1`), about: 'No file in between. Make the empty database first. Set PGPASSWORD or use a .pgpass file, because both sides need the password.' }]),
      { title: 'Back up users and roles too', code: run(`pg_dumpall ${conn} --globals-only > roles.sql`), about: 'A database backup does not include them.' },
    ]
  }
  if (o.engine === 'mysql') {
    const conn = lineUp([remote && `-h ${sh(host)}`, remote && `-P ${sh(o.port || '3306')}`, `-u ${sh(user || 'root')}`, remote && '-p'])
    // Docker can't ask for a password here, so it is taken from your shell.
    const my = (cmd: string) => run(cmd, '-e MYSQL_PWD ')
    const file = `${base}.sql${o.compressed ? '.gz' : ''}`
    const ask = inside ? 'Set the password first with: export MYSQL_PWD=…' : 'It asks for the password.'
    return [
      { title: 'Back up', code: `${my(lineUp(['mysqldump', conn, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', o.what !== 'data' && !table && '--routines --triggers', o.what === 'schema' && '--no-data', o.what === 'data' && '--no-create-info --skip-triggers', sh(db), table && sh(table)]))}${o.compressed ? ' | gzip' : ''} > ${sh(file)}`, about: `${ask} --single-transaction gives a consistent copy of InnoDB tables without locking them. On MariaDB, leave out --set-gtid-purged=OFF.` },
      ...(o.what === 'data' ? [] : [{ title: 'Make an empty database', code: my(`mysqladmin ${conn} create ${sh(target)}`), about: 'Restoring into a new database means nothing existing is overwritten.' }]),
      { title: 'Restore', code: o.compressed ? `gunzip < ${sh(file)} | ${my(`mysql ${conn} ${sh(target)}`)}` : `${my(`mysql ${conn} ${sh(target)}`)} < ${sh(file)}`, about: o.what === 'data' ? 'The tables must already be there, and empty.' : 'Tables with the same names in the target are replaced.', careful: o.what === 'data' ? undefined : 'Tables with the same names in the target database are dropped first.' },
    ]
  }
  if (o.engine === 'mongodb') {
    const conn = lineUp([remote && `--host=${sh(host)}`, remote && `--port=${sh(o.port || '27017')}`, user && `--username=${sh(user)}`, user && '--authenticationDatabase=admin'])
    const file = `${base}.archive${o.compressed ? '.gz' : ''}`
    const gz = o.compressed && '--gzip'
    return [
      { title: 'Back up', code: run(lineUp(['mongodump', conn, `--db=${sh(db)}`, table && `--collection=${sh(table)}`, '--archive', gz, `> ${sh(file)}`])), about: !user ? 'Add a user name if the server needs one.' : inside ? 'Add --password=… because Docker can’t ask for it here.' : 'It asks for the password.' },
      { title: 'Restore', code: run(lineUp(['mongorestore', conn, '--archive', gz, `--nsFrom=${sh(`${db}.*`)}`, `--nsTo=${sh(`${target}.*`)}`, `< ${sh(file)}`])), about: 'Goes into a new database name, so the original is not touched.' },
      { title: 'Check the backup', code: run(lineUp(['mongorestore', conn, '--archive', gz, '--dryRun', '--verbose', `< ${sh(file)}`])), about: 'Reads the file without writing anything.' },
    ]
  }
  const src = o.database.trim() || 'app.sqlite'
  const copy = `${base}-backup.sqlite`
  return [
    { title: 'Back up', code: table ? `sqlite3 ${sh(src)} ".dump ${table}" > ${sh(`${base}.sql`)}` : o.what === 'schema' ? `sqlite3 ${sh(src)} .schema > ${sh(`${base}.sql`)}` : `sqlite3 ${sh(src)} ".backup ${sh(copy)}"`, about: table || o.what === 'schema' ? 'Writes a plain SQL file.' : 'Safe while an app is using the file. Copying it by hand is not.' },
    { title: 'Restore', code: table || o.what === 'schema' ? `sqlite3 ${sh(o.target.trim() || 'restored.sqlite')} < ${sh(`${base}.sql`)}` : `sqlite3 ${sh(o.target.trim() || 'restored.sqlite')} ".restore ${sh(copy)}"`, about: 'Makes the file if it does not exist.', careful: table || o.what === 'schema' ? undefined : 'If the target file already exists, its contents are replaced.' },
    { title: 'Check a database for damage', code: `sqlite3 ${sh(src)} "PRAGMA integrity_check;"`, about: 'It prints “ok” when nothing is wrong.' },
  ]
}
