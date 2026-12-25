/** Everyday queries for each database. Every one of these is run against the real thing before release. */
import type { Recipe } from '../daily/recipe'
import type { SqlDialect } from './rowsToSql'

interface SqlRecipe extends Omit<Recipe, 'code'> {
  code: Partial<Record<SqlDialect, string>>
}
const all = (sql: string): SqlRecipe['code'] => ({ postgresql: sql, mysql: sql, sqlite: sql, mssql: sql })

const LIST: SqlRecipe[] = [
  { id: 'dupes', group: 'Clean up data', title: 'Find duplicate values', about: 'Shows each repeated value and how often it appears.', code: all('SELECT {column}, COUNT(*) AS times\nFROM {table}\nGROUP BY {column}\nHAVING COUNT(*) > 1\nORDER BY times DESC;') },
  {
    id: 'delete-dupes', group: 'Clean up data', title: 'Delete duplicates, keep the oldest row', about: 'Keeps the row with the smallest id for each value.', careful: 'Deletes rows. Run it inside a transaction and check the count.',
    code: {
      postgresql: 'DELETE FROM {table} a\nUSING {table} b\nWHERE a.{column} = b.{column}\n  AND a.{id} > b.{id};',
      mysql: 'DELETE a\nFROM {table} a\nJOIN {table} b ON a.{column} = b.{column}\n  AND a.{id} > b.{id};',
      sqlite: 'DELETE FROM {table}\nWHERE {id} NOT IN (\n  SELECT MIN({id}) FROM {table} GROUP BY {column}\n);',
      mssql: 'WITH ranked AS (\n  SELECT *, ROW_NUMBER() OVER (PARTITION BY {column} ORDER BY {id}) AS n\n  FROM {table}\n)\nDELETE FROM ranked WHERE n > 1;',
    },
  },
  { id: 'orphans', group: 'Clean up data', title: 'Find rows whose parent is missing', about: 'Do this before you add a foreign key.', words: 'foreign key orphan', code: all('SELECT c.*\nFROM {child} c\nLEFT JOIN {table} p ON p.{id} = c.{child_column}\nWHERE p.{id} IS NULL\n  AND c.{child_column} IS NOT NULL;') },
  {
    id: 'batch-delete', group: 'Clean up data', title: 'Delete many rows in small batches', about: 'Run it again until it deletes 0 rows. Small batches keep locks short.', careful: 'Deletes rows.', words: 'large slow lock',
    code: { postgresql: 'DELETE FROM {table}\nWHERE {id} IN (\n  SELECT {id} FROM {table}\n  WHERE {date_column} < now() - interval \'90 days\'\n  LIMIT 5000\n);', mysql: 'DELETE FROM {table}\nWHERE {date_column} < NOW() - INTERVAL 90 DAY\nLIMIT 5000;', sqlite: "DELETE FROM {table}\nWHERE rowid IN (\n  SELECT rowid FROM {table}\n  WHERE {date_column} < datetime('now', '-90 days')\n  LIMIT 5000\n);", mssql: 'DELETE TOP (5000) FROM {table}\nWHERE {date_column} < DATEADD(day, -90, SYSDATETIME());' },
  },
  {
    id: 'latest', group: 'Answer questions', title: 'Newest row in each group', about: 'For example, the last order of every customer.', words: 'greatest n per group window first last',
    code: { ...all('SELECT *\nFROM (\n  SELECT t.*, ROW_NUMBER() OVER (PARTITION BY {column} ORDER BY {date_column} DESC) AS n\n  FROM {table} t\n) x\nWHERE n = 1;'), postgresql: 'SELECT DISTINCT ON ({column}) *\nFROM {table}\nORDER BY {column}, {date_column} DESC;' },
  },
  { id: 'running', group: 'Answer questions', title: 'Running total', about: 'Each row shows the total so far.', words: 'cumulative window sum', code: all('SELECT {date_column}, {number_column},\n       SUM({number_column}) OVER (ORDER BY {date_column}, {id}) AS running_total\nFROM {table}\nORDER BY {date_column}, {id};') },
  { id: 'share', group: 'Answer questions', title: 'Share of the total for each group', about: 'Shows each group as a percentage.', words: 'percent ratio', code: all('SELECT {column},\n       SUM({number_column}) AS total,\n       ROUND(100.0 * SUM({number_column}) / SUM(SUM({number_column})) OVER (), 1) AS percent\nFROM {table}\nGROUP BY {column}\nORDER BY total DESC;') },
  {
    id: 'per-month', group: 'Answer questions', title: 'Count rows per month', about: 'Months with no rows are not listed.', words: 'date group trend',
    code: { postgresql: "SELECT date_trunc('month', {date_column})::date AS month, COUNT(*) AS n\nFROM {table}\nGROUP BY 1\nORDER BY 1;", mysql: "SELECT DATE_FORMAT({date_column}, '%Y-%m-01') AS month, COUNT(*) AS n\nFROM {table}\nGROUP BY 1\nORDER BY 1;", sqlite: "SELECT strftime('%Y-%m-01', {date_column}) AS month, COUNT(*) AS n\nFROM {table}\nGROUP BY 1\nORDER BY 1;", mssql: 'SELECT DATEFROMPARTS(YEAR({date_column}), MONTH({date_column}), 1) AS month, COUNT(*) AS n\nFROM {table}\nGROUP BY YEAR({date_column}), MONTH({date_column})\nORDER BY month;' },
  },
  {
    id: 'per-day-gaps', group: 'Answer questions', title: 'Count per day, with zeros for empty days', about: 'Covers the last 30 days.', words: 'calendar series missing dates',
    code: {
      postgresql: "SELECT d::date AS day, COUNT(t.{id}) AS n\nFROM generate_series(current_date - 29, current_date, interval '1 day') d\nLEFT JOIN {table} t ON t.{date_column} >= d AND t.{date_column} < d + interval '1 day'\nGROUP BY 1\nORDER BY 1;",
      mysql: 'WITH RECURSIVE days AS (\n  SELECT CURDATE() - INTERVAL 29 DAY AS d\n  UNION ALL\n  SELECT d + INTERVAL 1 DAY FROM days WHERE d < CURDATE()\n)\nSELECT d AS day, COUNT(t.{id}) AS n\nFROM days\nLEFT JOIN {table} t ON t.{date_column} >= d AND t.{date_column} < d + INTERVAL 1 DAY\nGROUP BY d\nORDER BY d;',
      sqlite: "WITH RECURSIVE days(d) AS (\n  SELECT date('now', '-29 days')\n  UNION ALL\n  SELECT date(d, '+1 day') FROM days WHERE d < date('now')\n)\nSELECT d AS day, COUNT(t.{id}) AS n\nFROM days\nLEFT JOIN {table} t ON date(t.{date_column}) = d\nGROUP BY d\nORDER BY d;",
      mssql: 'WITH days AS (\n  SELECT CAST(DATEADD(day, -29, GETDATE()) AS date) AS d\n  UNION ALL\n  SELECT DATEADD(day, 1, d) FROM days WHERE d < CAST(GETDATE() AS date)\n)\nSELECT d AS day, COUNT(t.{id}) AS n\nFROM days\nLEFT JOIN {table} t ON t.{date_column} >= d AND t.{date_column} < DATEADD(day, 1, d)\nGROUP BY d\nORDER BY d;',
    },
  },
  {
    id: 'median', group: 'Answer questions', title: 'Median and 95th percentile', about: 'Less affected by a few extreme values than an average.', words: 'p95 percentile average',
    code: {
      postgresql: 'SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY {number_column}) AS median,\n       percentile_cont(0.95) WITHIN GROUP (ORDER BY {number_column}) AS p95\nFROM {table};',
      ...Object.fromEntries((['mysql', 'sqlite'] as const).map((d) => [d, 'SELECT MIN(CASE WHEN share >= 0.5 THEN v END) AS median,\n       MIN(CASE WHEN share >= 0.95 THEN v END) AS p95\nFROM (\n  SELECT {number_column} AS v, CUME_DIST() OVER (ORDER BY {number_column}) AS share\n  FROM {table}\n  WHERE {number_column} IS NOT NULL\n) x;'])),
      mssql: 'SELECT DISTINCT\n       PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY {number_column}) OVER () AS median,\n       PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY {number_column}) OVER () AS p95\nFROM {table};',
    },
  },
  { id: 'gaps', group: 'Answer questions', title: 'Find gaps in a number sequence', about: 'For example, missing invoice numbers.', words: 'missing ids', code: all('SELECT previous + 1 AS gap_starts, {id} - 1 AS gap_ends\nFROM (\n  SELECT {id}, LAG({id}) OVER (ORDER BY {id}) AS previous\n  FROM {table}\n) x\nWHERE {id} - previous > 1\nORDER BY gap_starts;') },

  {
    id: 'table-size', group: 'Look after the database', title: 'Biggest tables', about: 'Sizes include indexes. Row counts are estimates, except in SQLite.', words: 'disk space size rows',
    code: {
      postgresql: "SELECT relid::regclass AS table_name,\n       pg_size_pretty(pg_total_relation_size(relid)) AS total_size,\n       n_live_tup AS rows\nFROM pg_stat_user_tables\nORDER BY pg_total_relation_size(relid) DESC\nLIMIT 20;",
      mysql: 'SELECT table_name, ROUND((data_length + index_length) / 1024 / 1024, 1) AS size_mb, table_rows\nFROM information_schema.tables\nWHERE table_schema = DATABASE()\nORDER BY data_length + index_length DESC\nLIMIT 20;',
      mssql: 'SELECT TOP 20 t.name AS table_name,\n       SUM(a.total_pages) * 8 / 1024 AS size_mb,\n       MAX(p.rows) AS row_count\nFROM sys.tables t\nJOIN sys.partitions p ON p.object_id = t.object_id\nJOIN sys.allocation_units a ON a.container_id = p.partition_id\nGROUP BY t.name\nORDER BY size_mb DESC;',
    },
  },
  { id: 'columns', group: 'Look after the database', title: 'List the columns of a table', about: 'Shows names, types and whether each can be empty.', words: 'describe structure schema', code: { postgresql: "SELECT column_name, data_type, is_nullable, column_default\nFROM information_schema.columns\nWHERE table_name = '{table}'\nORDER BY ordinal_position;", mysql: 'DESCRIBE {table};', sqlite: "PRAGMA table_info('{table}');", mssql: "SELECT column_name, data_type, is_nullable, column_default\nFROM information_schema.columns\nWHERE table_name = '{table}'\nORDER BY ordinal_position;" } },
  { id: 'find-column', group: 'Look after the database', title: 'Find which tables have a column', about: 'Searches by part of the name.', words: 'search schema', code: { ...Object.fromEntries((['postgresql', 'mssql', 'mysql'] as const).map((d) => [d, `SELECT table_name, column_name\nFROM information_schema.columns\nWHERE column_name LIKE '%{column}%'${d === 'mysql' ? '\n  AND table_schema = DATABASE()' : ''}\nORDER BY table_name;`])), sqlite: "SELECT m.name AS table_name, c.name AS column_name\nFROM sqlite_master m, pragma_table_info(m.name) c\nWHERE m.type = 'table' AND c.name LIKE '%{column}%';" } },
  {
    id: 'running-queries', group: 'Look after the database', title: 'See what is running now', about: 'The longest-running queries come first.', words: 'slow active processlist',
    code: { postgresql: "SELECT pid, now() - query_start AS running_for, state, wait_event_type, left(query, 200) AS query\nFROM pg_stat_activity\nWHERE state <> 'idle' AND pid <> pg_backend_pid()\nORDER BY query_start;", mysql: "SELECT id, user, time AS seconds, state, LEFT(info, 200) AS query\nFROM information_schema.processlist\nWHERE command <> 'Sleep' AND id <> CONNECTION_ID()\nORDER BY time DESC;", mssql: 'SELECT r.session_id, r.total_elapsed_time / 1000 AS seconds, r.status, r.blocking_session_id, t.text AS query\nFROM sys.dm_exec_requests r\nCROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t\nWHERE r.session_id <> @@SPID\nORDER BY r.total_elapsed_time DESC;' },
  },
  { id: 'kill', group: 'Look after the database', title: 'Stop a query', about: 'Get the number from “See what is running now”.', careful: 'The query fails for whoever is running it.', words: 'cancel terminate', code: { postgresql: '-- Stop the query, keep the connection\nSELECT pg_cancel_backend({process});\n-- If that does not work, close the connection\nSELECT pg_terminate_backend({process});', mysql: 'KILL QUERY {process};', mssql: 'KILL {process};' } },
  {
    id: 'locks', group: 'Look after the database', title: 'See which query blocks another', about: 'Helps when an update or migration seems stuck.', words: 'lock wait deadlock',
    code: { postgresql: 'SELECT waiting.pid AS waiting_pid, left(waiting.query, 100) AS waiting_query,\n       blocker.pid AS blocking_pid, left(blocker.query, 100) AS blocking_query\nFROM pg_stat_activity waiting\nJOIN pg_stat_activity blocker ON blocker.pid = ANY (pg_blocking_pids(waiting.pid));', mysql: 'SELECT waiting_pid, waiting_query, blocking_pid, blocking_query, wait_age\nFROM sys.innodb_lock_waits;', mssql: 'SELECT session_id AS waiting_session, blocking_session_id, wait_type, wait_time\nFROM sys.dm_exec_requests\nWHERE blocking_session_id <> 0;' },
  },

  {
    id: 'unused-index', group: 'Make it faster', title: 'Find indexes nobody uses', about: 'Counts start from the last restart or reset, so check that the server has been up for a while. Unique indexes are left out.', words: 'performance drop index',
    code: { postgresql: 'SELECT s.relname AS table_name, s.indexrelname AS index_name,\n       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size\nFROM pg_stat_user_indexes s\nJOIN pg_index i ON i.indexrelid = s.indexrelid\nWHERE s.idx_scan = 0 AND NOT i.indisunique\nORDER BY pg_relation_size(s.indexrelid) DESC;', mysql: 'SELECT object_name AS table_name, index_name\nFROM sys.schema_unused_indexes\nWHERE object_schema = DATABASE();', mssql: "SELECT OBJECT_NAME(i.object_id) AS table_name, i.name AS index_name, s.user_updates\nFROM sys.indexes i\nLEFT JOIN sys.dm_db_index_usage_stats s\n  ON s.object_id = i.object_id AND s.index_id = i.index_id AND s.database_id = DB_ID()\nWHERE OBJECTPROPERTY(i.object_id, 'IsUserTable') = 1\n  AND i.type_desc = 'NONCLUSTERED' AND i.is_unique = 0\n  AND COALESCE(s.user_seeks + s.user_scans + s.user_lookups, 0) = 0;" },
  },
  {
    id: 'missing-fk-index', group: 'Make it faster', title: 'Find foreign keys without an index', about: 'Deleting a parent row, and joining, are slow without one. MySQL always makes one.', words: 'performance join',
    code: { postgresql: "SELECT c.conrelid::regclass AS table_name, c.conname AS foreign_key,\n       string_agg(a.attname, ', ') AS columns\nFROM pg_constraint c\nJOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)\nWHERE c.contype = 'f'\n  AND NOT EXISTS (\n    SELECT 1 FROM pg_index i\n    WHERE i.indrelid = c.conrelid AND i.indkey[0] = ANY (c.conkey)\n  )\nGROUP BY 1, 2;" },
  },
  { id: 'add-index', group: 'Make it faster', title: 'Add an index without blocking writes', about: 'PostgreSQL can’t run this inside a transaction. In SQL Server it needs the Enterprise edition or Azure.', words: 'create concurrently online', code: { postgresql: 'CREATE INDEX CONCURRENTLY {table}_{column}_idx ON {table} ({column});', mysql: 'ALTER TABLE {table}\n  ADD INDEX {table}_{column}_idx ({column}),\n  ALGORITHM = INPLACE, LOCK = NONE;', sqlite: 'CREATE INDEX {table}_{column}_idx ON {table} ({column});', mssql: 'CREATE INDEX {table}_{column}_idx ON {table} ({column}) WITH (ONLINE = ON);' } },
  { id: 'explain', group: 'Make it faster', title: 'See why a query is slow', about: 'PostgreSQL output can be pasted into the Query plan viewer.', words: 'explain analyze plan', code: { postgresql: 'EXPLAIN (ANALYZE, BUFFERS)\nSELECT * FROM {table} WHERE {column} IS NOT NULL;', mysql: 'EXPLAIN ANALYZE\nSELECT * FROM {table} WHERE {column} IS NOT NULL;', sqlite: 'EXPLAIN QUERY PLAN\nSELECT * FROM {table} WHERE {column} IS NOT NULL;', mssql: 'SET STATISTICS IO, TIME ON;\nSELECT * FROM {table} WHERE {column} IS NOT NULL;' } },
  { id: 'stats', group: 'Make it faster', title: 'Refresh the statistics of a table', about: 'Try this first when a query suddenly becomes slow.', words: 'analyze vacuum planner', code: { postgresql: 'VACUUM (ANALYZE) {table};', mysql: 'ANALYZE TABLE {table};', sqlite: 'ANALYZE {table};', mssql: 'UPDATE STATISTICS {table};' } },

  { id: 'safe-change', group: 'Change data safely', title: 'Try a change before keeping it', about: 'Check the result, then finish with COMMIT instead of ROLLBACK.', words: 'transaction undo update', code: { ...all('BEGIN;\nUPDATE {table} SET {column} = NULL WHERE {id} = 0;\nSELECT COUNT(*) FROM {table} WHERE {column} IS NULL;\nROLLBACK;'), mssql: 'BEGIN TRANSACTION;\nUPDATE {table} SET {column} = NULL WHERE {id} = 0;\nSELECT COUNT(*) FROM {table} WHERE {column} IS NULL;\nROLLBACK;' } },
  { id: 'copy-table', group: 'Change data safely', title: 'Copy a table before changing it', about: 'Copies the rows, but not indexes or keys.', words: 'backup duplicate', code: { ...all('CREATE TABLE {table}_backup AS SELECT * FROM {table};'), mssql: 'SELECT * INTO {table}_backup FROM {table};' } },
  {
    id: 'reset-id', group: 'Change data safely', title: 'Fix “duplicate key” after an import', about: 'Moves the id counter past the highest id in the table.', words: 'sequence auto increment identity setval',
    code: { postgresql: "SELECT setval(pg_get_serial_sequence('{table}', '{id}'), COALESCE(MAX({id}), 0) + 1, false)\nFROM {table};", mysql: 'ALTER TABLE {table} AUTO_INCREMENT = 1;\n-- MySQL raises this to the next free id by itself', mssql: "DBCC CHECKIDENT ('{table}', RESEED);" },
  },
  {
    id: 'read-only', group: 'Change data safely', title: 'Make a read-only user', about: 'For reports and dashboards.', words: 'grant permission role select',
    code: { postgresql: "CREATE ROLE {user} LOGIN PASSWORD 'change-this-password';\nGRANT USAGE ON SCHEMA public TO {user};\nGRANT SELECT ON ALL TABLES IN SCHEMA public TO {user};\nALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {user};", mysql: "CREATE USER '{user}'@'%' IDENTIFIED BY 'change-this-password';\nGRANT SELECT ON {database}.* TO '{user}'@'%';", mssql: "CREATE LOGIN {user} WITH PASSWORD = 'change-this-password';\nCREATE USER {user} FOR LOGIN {user};\nALTER ROLE db_datareader ADD MEMBER {user};" },
  },
]

export const sqlRecipes = (d: SqlDialect): Recipe[] => LIST.flatMap((r) => (r.code[d] ? [{ ...r, code: r.code[d] }] : []))
