import { describe, expect, it } from 'vitest'
import { compareTables } from '../analysis/compare'
import { syncSql } from '../analysis/syncSql'
import { backupCommands, type BackupOptions } from './backup'
import { crudQueries } from './crud'
import { parseSchema } from './ddl'
import { sqlRecipes } from './recipesSql'
import { SQL_DIALECTS } from './rowsToSql'
import { SCHEMA_SAMPLE } from './samples'

const tables = parseSchema(SCHEMA_SAMPLE).tables
const crud = (name: string, ...a: Parameters<typeof crudQueries> extends [unknown, ...infer R] ? R : never) => Object.fromEntries(crudQueries(tables.find((t) => t.name === name)!, ...a).map((q) => [q.title, q]))

describe('queries for a table', () => {
  it('numbers, names or marks the values', () => {
    const pg = crud('orders', 'postgresql', 'dollar')
    expect(pg['Create'].sql).toBe('INSERT INTO orders (customer_id, coupon_id, status)\nVALUES ($1, $2, $3)\nRETURNING id, customer_id, coupon_id, status, placed_at;')
    expect(pg['Update'].sql).toContain('WHERE id = $4')
    expect(pg['Update'].params).toEqual(['customer_id', 'coupon_id', 'status', 'id'])
    expect(pg['List by customer_id'].sql).toContain('WHERE customer_id = $1')
    expect(crud('orders', 'mysql', 'question')['Update'].sql).toBe('UPDATE orders\nSET customer_id = ?,\n    coupon_id = ?,\n    status = ?\nWHERE id = ?;')
    expect(crud('order_items', 'mssql', 'at')['Get one'].sql).toContain('WHERE order_id = @order_id AND product_id = @product_id')
    expect(crud('orders', 'mssql', 'at')['Create'].sql).toContain('OUTPUT INSERTED.id')
    expect(crud('orders', 'mssql', 'at')['List, one page at a time'].params).toEqual(['offset', 'limit'])
  })
  it('quotes reserved and mixed-case names', () => {
    const t = parseSchema('CREATE TABLE "user" ("Id" int primary key, "order" text)').tables[0]
    expect(crudQueries(t, 'postgresql', 'colon').at(-1)!.sql).toBe('DELETE FROM "user"\nWHERE "Id" = :Id;')
  })
  it('leaves out unsafe queries when there is no key', () => {
    const t = parseSchema('CREATE TABLE log (line text)').tables[0]
    expect(crudQueries(t, 'mysql', 'question').map((q) => q.title)).toEqual(['List, one page at a time', 'Count', 'Create'])
  })
})

describe('SQL recipes', () => {
  it('has unique entries for every database', () => {
    for (const d of SQL_DIALECTS) {
      const list = sqlRecipes(d.value)
      expect(list.length).toBeGreaterThanOrEqual(18)
      expect(new Set(list.map((r) => r.id)).size).toBe(list.length)
    }
  })
})

const o: BackupOptions = { engine: 'postgresql', host: '', port: '', user: '', database: 'shop', table: '', what: 'all', compressed: true, container: '', target: '' }
const code = (p: Partial<BackupOptions>) => Object.fromEntries(backupCommands({ ...o, ...p }).map((c) => [c.title, c.code]))
describe('backup commands', () => {
  it('builds each kind', () => {
    expect(code({})['Back up']).toBe('pg_dump -h localhost -p 5432 -U postgres -Fc shop > shop.dump')
    expect(code({ container: 'db' })['Restore']).toBe('docker exec -i db pg_restore -U postgres -d shop_restored --no-owner --exit-on-error < shop.dump')
    expect(code({ engine: 'mysql', container: 'db', compressed: false })['Back up']).toBe('docker exec -i -e MYSQL_PWD db mysqldump -u root --single-transaction --no-tablespaces --set-gtid-purged=OFF --routines --triggers shop > shop.sql')
    expect(code({ engine: 'mysql', table: 'my table' })['Back up']).toContain("shop 'my table' | gzip > shop-my_table.sql.gz")
    expect(code({ engine: 'mongodb' })['Restore']).toContain("--nsFrom='shop.*' --nsTo='shop_restored.*' < shop.archive.gz")
    expect(code({ engine: 'sqlite', database: 'data/app.db' })['Back up']).toBe('sqlite3 data/app.db ".backup app-backup.sqlite"')
    expect(code({ database: 'a; rm -rf x' })['Back up']).toContain("'a; rm -rf x' > a_rm_-rf_x.dump")
  })
})

describe('sync SQL', () => {
  const a = { name: 'a', columns: ['id', 'name', 'n'], rows: [[1, 'Ada', 5], [2, 'Bob', 6], [3, "O'Hara", 7]] }
  const b = { name: 'b', columns: ['id', 'n', 'name'], rows: [[1, 5, 'Ada'], [2, null, 'Bob'], [4, 9, 'Cy']] }
  const run = (keys: string[], x = a, y = b) => syncSql(x, y, compareTables(x, y, { keys, ignore: [], ignoreCase: false, trim: true }), keys, 'people', 'postgresql', ['added', 'removed', 'changed'])
  it('changes only what differs', () => {
    expect(run(['id'])).toBe('BEGIN;\n\n-- Remove 1\nDELETE FROM "people" WHERE "id" = 3;\n\n-- Change 1\nUPDATE "people" SET "n" = NULL WHERE "id" = 2;\n\n-- Add 1\nINSERT INTO "people" ("id", "name", "n") VALUES\n  (4, \'Cy\', 9);\n\nCOMMIT;\n')
  })
  it('refuses keys that are not unique, and says nothing when equal', () => {
    expect(() => run(['id'], a, { ...b, rows: [[1, 5, 'x'], [1, 6, 'y']] })).toThrow(/share a key/)
    expect(run(['id'], a, a)).toBe('')
  })
  it('finds the row by its old key', () => {
    const x = { name: 'x', columns: ['k', 'v'], rows: [['A ', 1], ['B', 2]] }
    const y = { name: 'y', columns: ['k', 'v'], rows: [['A', 3], ['B', 2]] }
    expect(run(['k'], x, y)).toContain(`"v" = 3 WHERE "k" = 'A '`)
  })
})
