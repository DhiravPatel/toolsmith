import { describe, expect, it } from 'vitest'
import { parseSchema, typeInfo } from './ddl'
import { schemaCode } from './schemaCode'
import { migrate, migrationSql, normalizeType } from './migrate'
import { planColumns, sqlParts, type DataToSqlOptions } from './rowsToSql'
import { buildList, splitList } from './listToSql'
import { parsePlan, walk } from './plan'
import type { Cell, Table } from '@/lib/data/types'

const PG = `
-- shop
CREATE TYPE order_status AS ENUM ('paid', 'pending');
CREATE TABLE public.customers (
  id bigserial PRIMARY KEY,
  email varchar(255) NOT NULL UNIQUE,
  "full name" text DEFAULT 'it''s, ok',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  price numeric(10, 2) CHECK (price > 0),
  tags text[]
);
CREATE TABLE orders (
  id integer GENERATED ALWAYS AS IDENTITY,
  customer_id bigint NOT NULL REFERENCES customers ON DELETE CASCADE,
  status order_status NOT NULL DEFAULT 'pending'::order_status,
  CONSTRAINT orders_pk PRIMARY KEY (id)
);
CREATE INDEX orders_customer ON orders USING btree (customer_id);
COMMENT ON COLUMN orders.status IS 'Where it is';
`

describe('parseSchema', () => {
  const s = parseSchema(PG)
  it('reads columns, types, defaults and keys', () => {
    const [c, o] = s.tables
    expect(s.notes).toEqual([])
    expect(c.name).toBe('customers')
    expect(c.columns.map((x) => [x.name, x.type, x.nullable])).toEqual([
      ['id', 'bigserial', false], ['email', 'varchar(255)', false], ['full name', 'text', true],
      ['created_at', 'timestamp with time zone', false], ['price', 'numeric(10,2)', true], ['tags', 'text[]', true],
    ])
    expect(c.columns[2].default).toBe("'it''s, ok'")
    expect(c.columns[3].default).toBe('now()')
    expect(c.uniques[0].columns).toEqual(['email'])
    expect(o.primaryKey).toEqual(['id'])
    expect(o.columns[0].auto).toBe(true)
    expect(o.foreignKeys[0]).toMatchObject({ refTable: 'customers', refColumns: ['id'], onDelete: 'CASCADE' })
    expect(o.indexes[0]).toMatchObject({ name: 'orders_customer', columns: ['customer_id'] })
    expect(o.columns[2].comment).toBe('Where it is')
  })
  it('reads MySQL', () => {
    const t = parseSchema("CREATE TABLE `users` (\n `id` int(11) unsigned NOT NULL AUTO_INCREMENT,\n `role` enum('admin','user') DEFAULT 'user' COMMENT 'Access',\n `key` varchar(10),\n PRIMARY KEY (`id`),\n UNIQUE KEY `u_key` (`key`(5)),\n KEY `r` (`role`, `id`),\n CONSTRAINT `fk` FOREIGN KEY (`id`) REFERENCES `people` (`id`) ON DELETE SET NULL ON UPDATE CASCADE\n) ENGINE=InnoDB COMMENT='People';").tables[0]
    expect(t.columns.map((c) => c.name)).toEqual(['id', 'role', 'key'])
    expect(t.columns[0]).toMatchObject({ type: 'int(11) unsigned', auto: true, nullable: false })
    expect(t.columns[1]).toMatchObject({ comment: 'Access', default: "'user'" })
    expect(t.uniques[0]).toMatchObject({ name: 'u_key', columns: ['key'] })
    expect(t.indexes[0].columns).toEqual(['role', 'id'])
    expect(t.foreignKeys[0]).toMatchObject({ onDelete: 'SET NULL', onUpdate: 'CASCADE' })
    expect(t.comment).toBe('People')
  })
  it('reads SQL Server and pg_dump', () => {
    const t = parseSchema('CREATE TABLE [dbo].[Items] ([Id] INT IDENTITY(1,1) NOT NULL, [Name] NVARCHAR(MAX) NULL, CONSTRAINT [PK_Items] PRIMARY KEY CLUSTERED ([Id] ASC))\nGO\n').tables[0]
    expect(t.name).toBe('Items')
    expect(t.primaryKey).toEqual(['Id'])
    expect(t.columns[1]).toMatchObject({ name: 'Name', type: 'NVARCHAR(MAX)' })
    const d = parseSchema("CREATE TABLE public.a (\n id integer NOT NULL\n);\nCOPY public.a (id) FROM stdin;\n1; (\n\\.\nALTER TABLE ONLY public.a ALTER COLUMN id SET DEFAULT nextval('a_id_seq'::regclass);\nALTER TABLE ONLY public.a\n    ADD CONSTRAINT a_pkey PRIMARY KEY (id);")
    expect(d.notes).toEqual([])
    expect(d.tables[0].primaryKey).toEqual(['id'])
    expect(d.tables[0].columns[0].auto).toBe(true)
  })
  it('reads list defaults without splitting them', () => {
    const t = parseSchema("create table a (t text[] default array['x', 'y']::text[] not null, [odd name] int, b int[3])").tables[0]
    expect(t.columns.map((c) => [c.name, c.type, c.nullable])).toEqual([['t', 'text[]', false], ['odd name', 'int', true], ['b', 'int[3]', true]])
    expect(t.columns[0].default).toBe("array['x', 'y']::text[]")
  })
  it('reads indexes on expressions', () => {
    const t = parseSchema('create table a (email text); create unique index u on a (lower(email)); create index i on a (email desc)').tables[0]
    expect(t.uniques[0].columns).toEqual(['lower(email)'])
    expect(t.indexes[0].columns).toEqual(['email'])
  })
  it('explains what it skipped', () => {
    expect(parseSchema('CREATE TABLE a (id int').notes[0]).toContain('never closed')
    expect(parseSchema('hello world').tables).toEqual([])
  })
  it('sorts types into families', () => {
    expect(typeInfo('interval').family).toBe('text')
    expect(typeInfo('tinyint(1)').family).toBe('boolean')
    expect(typeInfo('bigint unsigned').family).toBe('bigint')
    expect(typeInfo('text[]')).toMatchObject({ family: 'text', array: true })
    expect(typeInfo("enum('a','b''c')").values).toEqual(['a', "b'c"])
  })
})

describe('schemaCode', () => {
  const s = parseSchema(PG)
  it('writes TypeScript and Zod', () => {
    const ts = schemaCode(s, 'typescript')
    expect(ts).toContain('export interface Customer {')
    expect(ts).toContain('"full name": string | null')
    expect(ts).toContain('status: "paid" | "pending"')
    expect(ts).toContain('tags: string[] | null')
    const z = schemaCode(s, 'zod')
    expect(z).toContain('email: z.string().max(255),')
    expect(z).toContain('status: z.enum(["paid", "pending"]),')
  })
  it('writes Prisma with both sides of a relation', () => {
    const p = schemaCode(s, 'prisma')
    expect(p).toContain('customer Customer @relation(fields: [customer_id], references: [id], onDelete: Cascade)')
    expect(p).toContain('orders Order[]')
    expect(p).toContain('status OrderStatus @default(pending)')
    expect(p).toContain('@map("full name")')
    expect(p).toContain('@@map("customers")')
  })
  it('writes Mermaid and docs', () => {
    expect(schemaCode(s, 'mermaid')).toContain('customers ||--o{ orders : "customer_id"')
    expect(schemaCode(s, 'markdown')).toContain('| customer_id | bigint | No |  | References customers.id |')
  })
})

describe('migrate', () => {
  const m = (a: string, b: string, d: 'postgresql' | 'mysql' = 'postgresql') => migrate(parseSchema(a), parseSchema(b), d)
  it('sees no change between spellings of the same type', () => {
    expect(m('create table a (id int4 not null, n character varying(20), b bool default true)', 'CREATE TABLE a (id integer NOT NULL, n varchar(20), b boolean DEFAULT TRUE)')).toEqual([])
    expect(normalizeType('decimal(10, 2)')).toBe('numeric(10,2)')
  })
  it('sees no change in what pg_dump writes back', () => {
    expect(m('create table a (s public.st, e varchar(9)); create index i on a using btree (lower((e)::text))', 'create table a (s st, e varchar(9)); create index i on a (lower(e))')).toEqual([])
  })
  it('adds, changes and drops columns with warnings', () => {
    const c = m('create table a (id int primary key, old text, n int)', "create table a (id int primary key, n bigint not null, name varchar(10) not null, s text default 'x')")
    const sql = migrationSql(c)
    expect(sql).toContain('ALTER TABLE a ALTER COLUMN n TYPE bigint USING n::bigint;')
    expect(sql).toContain('ALTER TABLE a ALTER COLUMN n SET NOT NULL;')
    expect(sql).toContain("ALTER TABLE a ADD COLUMN s text DEFAULT 'x';")
    expect(sql).toContain('RENAME COLUMN old TO s')
    expect(c.find((x) => x.title.includes('a.name'))?.risk).toBe('check')
    expect(c.at(-1)).toMatchObject({ risk: 'loses-data', sql: ['ALTER TABLE a DROP COLUMN old;'] })
  })
  it('creates tables before linking them and drops tables last', () => {
    const c = m('create table gone (id int)', 'create table b (id int primary key, a_id int references a(id)); create table a (id int primary key)')
    expect(c.map((x) => x.title)).toEqual(['Create table b', 'Create table a', 'Link b to a', 'Drop table gone'])
  })
  it('knows which type changes are safe', () => {
    const risk = (a: string, b: string) => m(`create table t (x ${a})`, `create table t (x ${b})`)[0].risk
    expect([risk('varchar(10)', 'varchar(20)'), risk('varchar(10)', 'text'), risk('int', 'bigint')]).toEqual(['safe', 'safe', 'safe'])
    expect([risk('varchar(20)', 'varchar(10)'), risk('text', 'int'), risk('bigint', 'int')]).toEqual(['check', 'check', 'check'])
  })
  it('writes MySQL', () => {
    const sql = migrationSql(m('create table a (id int, n int, key k (n))', 'create table a (id int, n int not null default 3)', 'mysql'))
    expect(sql).toContain('ALTER TABLE a MODIFY COLUMN n int NOT NULL DEFAULT 3;')
    expect(sql).toContain('DROP INDEX k ON a;')
  })
  it('handles indexes and links', () => {
    const c = m('create table p (id int primary key); create table a (id int, p_id int)', 'create table p (id int primary key); create table a (id int, p_id int references p); create unique index u on a (id)')
    expect(migrationSql(c)).toMatch(/ADD CONSTRAINT u UNIQUE \(id\)|CREATE UNIQUE INDEX u ON a/)
    expect(migrationSql(c)).toContain('ADD CONSTRAINT a_p_id_fkey FOREIGN KEY (p_id) REFERENCES p (id);')
  })
})

describe('dataToSql', () => {
  const t: Table = { name: 'x', columns: ['id', 'Name', 'price', 'ok', 'day', 'zip'], rows: [[1, "O'Hara", 9.5, true, '2025-01-31', '01234'], [2, null, 12, false, '2025-02-01', '99999']] as Cell[][] }
  const run = (o: Partial<DataToSqlOptions>) => {
    const opt: DataToSqlOptions = { dialect: 'postgresql', table: 'shop.items', statement: 'insert', create: false, keys: [0], batch: 100, ...o }
    return [...sqlParts(t, planColumns(t, opt.dialect), opt)].join('')
  }
  it('picks types and keeps leading zeros as text', () => {
    expect(planColumns(t, 'postgresql').map((c) => c.type)).toEqual(['integer', 'text', 'numeric(10,1)', 'boolean', 'date', 'text'])
    expect(planColumns(t, 'mysql')[1].type).toBe('VARCHAR(20)')
  })
  it('writes CREATE and INSERT', () => {
    expect(run({ create: true })).toContain('CREATE TABLE "shop"."items" (\n  "id" integer NOT NULL,\n  "Name" text,')
    expect(run({})).toContain(`(1, 'O''Hara', 9.5, TRUE, '2025-01-31', '01234'),\n  (2, NULL, 12, FALSE,`)
    expect(run({ dialect: 'mssql' })).toContain("(1, N'O''Hara', 9.5, 1,")
  })
  it('writes upserts for each database', () => {
    expect(run({ statement: 'upsert' })).toContain('ON CONFLICT ("id") DO UPDATE SET "Name" = excluded."Name"')
    expect(run({ statement: 'upsert', dialect: 'mysql' })).toContain('AS new ON DUPLICATE KEY UPDATE `Name` = new.`Name`')
    expect(run({ statement: 'upsert', dialect: 'mssql' })).toContain('ON target.[id] = source.[id]')
  })
  it('writes UPDATE and DELETE, and needs a key', () => {
    expect(run({ statement: 'update' })).toContain(`UPDATE "shop"."items" SET "Name" = 'O''Hara'`)
    expect(run({ statement: 'delete' })).toContain('DELETE FROM "shop"."items" WHERE "id" = 1;')
    expect(() => run({ statement: 'update', keys: [] })).toThrow('identifies each row')
  })
  it('reads every row before choosing a type', () => {
    const rows: Cell[][] = Array.from({ length: 5000 }, (_, i) => [i === 4999 ? 'n/a' : i])
    expect(planColumns({ name: 'x', columns: ['a'], rows }, 'postgresql')[0].type).toBe('text')
    expect(planColumns({ name: 'x', columns: ['a'], rows: [[3_000_000_000]] }, 'postgresql')[0].type).toBe('bigint')
  })
})

describe('buildList', () => {
  const o = { form: 'in', column: 'id', quote: 'auto', unique: true, perLine: false } as const
  it('splits, quotes and removes duplicates', () => {
    expect(splitList('a, "b" ;c')).toEqual(['a', 'b', 'c'])
    expect(buildList('1\n2\n2', o)).toMatchObject({ sql: 'id IN (1, 2)\n', count: 2, duplicates: 1 })
    expect(buildList("x\nO'Neil", o).sql).toBe("id IN ('x', 'O''Neil')\n")
    expect(buildList('007\n8', o).sql).toBe("id IN ('007', '8')\n")
  })
  it('splits lists over 1,000', () => {
    const r = buildList(Array.from({ length: 1001 }, (_, i) => i).join('\n'), o)
    expect(r.sql).toContain('\n  OR id IN (1000)')
    expect(r.notes).toHaveLength(1)
    expect(buildList(Array.from({ length: 1001 }, (_, i) => i).join('\n'), { ...o, form: 'not-in' }).sql).toContain('AND id NOT IN')
  })
})

const TEXT = `                                QUERY PLAN
---------------------------------------------------------------------------
 Sort  (cost=100.00..110.00 rows=10 width=8) (actual time=95.000..100.000 rows=5000 loops=1)
   Sort Key: o.total
   Sort Method: external merge  Disk: 1024kB
   ->  Nested Loop  (cost=0.00..90.00 rows=10 width=8) (actual time=0.010..80.000 rows=5000 loops=1)
         ->  Seq Scan on orders o  (cost=0.00..50.00 rows=10 width=8) (actual time=0.010..50.000 rows=5000 loops=1)
               Filter: (status = 'paid'::text)
               Rows Removed by Filter: 95000
         ->  Index Scan using customers_pkey on customers c  (cost=0.00..4.00 rows=1 width=8) (actual time=0.001..0.004 rows=1 loops=5000)
               Index Cond: (id = o.customer_id)
 Planning Time: 0.200 ms
 Execution Time: 101.500 ms
(11 rows)`

describe('parsePlan', () => {
  it('reads text plans and works out time per step', () => {
    const p = parsePlan(TEXT)
    expect(p).toMatchObject({ planning: 0.2, execution: 101.5, analyzed: true })
    const [sort, loop, seq, idx] = walk(p.root)
    expect([sort.type, loop.type, seq.target, idx.target]).toEqual(['Sort', 'Nested Loop', 'orders o', 'customers c using customers_pkey'])
    expect(sort.self).toBe(20)
    expect(idx.total).toBeCloseTo(20)
    expect(loop.self).toBeCloseTo(10)
    expect(seq.details).toContainEqual(['Rows Removed by Filter', '95000'])
    const titles = p.findings.map((f) => f.title).join('\n')
    expect(titles).toContain('Reads all of orders o to keep 5,000 of 100,000 rows')
    expect(titles).toContain('used the disk')
  })
  it('reads JSON plans and divides parallel time by worker', () => {
    const p = parsePlan(JSON.stringify([{ Plan: { 'Node Type': 'Gather', 'Workers Launched': 1, 'Total Cost': 9, 'Plan Rows': 1, 'Actual Total Time': 60, 'Actual Rows': 10, 'Actual Loops': 1, Plans: [{ 'Node Type': 'Seq Scan', 'Relation Name': 't', Alias: 't', 'Total Cost': 8, 'Plan Rows': 1, 'Actual Total Time': 50, 'Actual Rows': 5, 'Actual Loops': 2 }] }, 'Execution Time': 61 }]))
    expect(p.root.self).toBe(10)
    expect(p.root.children[0]).toMatchObject({ total: 50, rows: 10, target: 't' })
  })
  it('reads plans without timings, and explains bad input', () => {
    expect(parsePlan('Seq Scan on a  (cost=0.00..1.00 rows=1 width=4)')).toMatchObject({ analyzed: false, execution: null })
    expect(() => parsePlan('select 1')).toThrow('no query plan')
    expect(() => parsePlan('[{"Plan": ')).toThrow()
  })
})

describe('layoutErd', () => {
  it('keeps tables apart, copes with loops and puts parents first', async () => {
    const { layoutErd, edge } = await import('./erd')
    const s = parseSchema('create table a (id int primary key, b_id int references b(id)); create table b (id int primary key, a_id int references a(id)); create table c (id int, a_id int references a(id), self int references c(id)); create table lone (id int); create table lone2 (id int)')
    const { boxes } = layoutErd(s)
    expect(boxes).toHaveLength(5)
    for (const p of boxes) for (const q of boxes) if (p !== q) expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true)
    const box = (n: string) => boxes.find((b) => b.table.name === n)!
    expect(box('c').x).toBeGreaterThan(box('a').x)
    expect(edge(box('c'), 'self', box('c'), 'id').d).not.toContain('NaN')
  })
})
