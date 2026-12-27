import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { withTenant } from '../src/index.js'
import { createTestDb, type TestDb } from '../src/testing/index.js'

let db: TestDb
let tenantTables: string[]
const a = randomUUID()
const b = randomUUID()

/** One row in every tenant table, so no isolation check can pass on an empty table. */
async function fillTenant(tenant: string) {
  const [user, property, unit, listing, guest, booking, block, member] = Array.from(
    { length: 8 },
    () => randomUUID(),
  )
  const statements = [
    sql`insert into tenants (id, name) values (${tenant}, 'T')`,
    sql`insert into members (id, tenant_id, user_id, role) values (${member}, ${tenant}, ${user}, 'owner')`,
    sql`insert into properties (id, tenant_id, slug, name, kind) values (${property}, ${tenant}, ${property}, 'P', 'hotel')`,
    sql`insert into member_properties (tenant_id, member_id, property_id) values (${tenant}, ${member}, ${property})`,
    sql`insert into units (id, tenant_id, property_id, name) values (${unit}, ${tenant}, ${property}, '101')`,
    sql`insert into listings (id, tenant_id, property_id, name) values (${listing}, ${tenant}, ${property}, 'Deluxe')`,
    sql`insert into listing_units (tenant_id, listing_id, unit_id) values (${tenant}, ${listing}, ${unit})`,
    sql`insert into rate_plans (tenant_id, listing_id, base_paise, included_adults, max_adults) values (${tenant}, ${listing}, 250000, 2, 3)`,
    sql`insert into rate_overrides (tenant_id, listing_id, night, amount_paise) values (${tenant}, ${listing}, '2027-01-08', 400000)`,
    sql`insert into guests (id, tenant_id, name, phone_e164) values (${guest}, ${tenant}, 'G', '+919800000000')`,
    sql`insert into bookings (id, tenant_id, property_id, listing_id, guest_id, guest_name, reference, source, status, check_in, check_out, quantity, adults, children, quote, total_paise, cancellation_policy, idempotency_key, request_hash, access_token_hash)
        values (${booking}, ${tenant}, ${property}, ${listing}, ${guest}, 'G', ${booking}, 'website', 'confirmed', '2027-01-07', '2027-01-08', 1, 2, 0, '{}', 250000, 'free_1_day', 'k', 'h', ${booking})`,
    sql`insert into booking_units (tenant_id, booking_id, unit_id) values (${tenant}, ${booking}, ${unit})`,
    sql`insert into unit_blocks (id, tenant_id, property_id, unit_id, starts_on, ends_on, reason) values (${block}, ${tenant}, ${property}, ${unit}, '2027-01-10', '2027-01-11', 'paint')`,
    sql`insert into unit_nights (tenant_id, property_id, unit_id, night, booking_id) values (${tenant}, ${property}, ${unit}, '2027-01-07', ${booking})`,
    sql`insert into outbox (tenant_id, property_id, type, payload) values (${tenant}, ${property}, 'x', '{}')`,
    sql`insert into audit_log (tenant_id, action, entity_type, entity_id, data) values (${tenant}, 'x', 'property', ${property}, '{}')`,
    sql`insert into property_photos (tenant_id, property_id, path, alt, width, height, position) values (${tenant}, ${property}, '/x.jpg', 'x', 3, 2, 0)`,
    sql`insert into photo_spaces (tenant_id, property_id, name, position) values (${tenant}, ${property}, 'Garden', 0)`,
    sql`insert into demand_misses (tenant_id, property_id, searched_on, check_in, check_out, guests, reason) values (${tenant}, ${property}, '2027-01-04', '2027-01-07', '2027-01-08', 2, 'sold_out')`,
  ]
  for (const statement of statements) await db.owner.execute(statement)
  return { property, unit, listing, booking }
}

let rowsA: Awaited<ReturnType<typeof fillTenant>>
let rowsB: Awaited<ReturnType<typeof fillTenant>>

beforeAll(async () => {
  db = await createTestDb()
  rowsA = await fillTenant(a)
  rowsB = await fillTenant(b)
  const rows = await db.owner.execute<{ table_name: string }>(sql`
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'tenant_id' order by 1`)
  tenantTables = rows.map((r) => r.table_name)
})
afterAll(() => db?.close())

const count = (rows: Iterable<{ n: number }>) => [...rows][0]?.n

/** Drizzle wraps driver errors; the Postgres code is on the cause. */
async function errorCode(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } }
    return e.cause?.code ?? e.code
  }
  return undefined
}

test('every tenant table hides and protects other tenants rows', async () => {
  expect(tenantTables.length).toBeGreaterThan(14)
  for (const name of tenantTables) {
    const table = sql.identifier(name)
    const other = sql`from ${table} where tenant_id = ${b}`
    const before = count(
      await db.owner.execute<{ n: number }>(sql`select count(*)::int n ${other}`),
    )
    expect(before, `${name} has a row to protect`).toBeGreaterThan(0)

    await withTenant(db.app, a, async (tx) => {
      expect(
        count(await tx.execute<{ n: number }>(sql`select count(*)::int n ${other}`)),
        name,
      ).toBe(0)
      expect(
        count(await tx.execute<{ n: number }>(sql`select count(*)::int n from ${table}`)),
        `${name} shows own rows`,
      ).toBeGreaterThan(0)
    })
    // Either no row matches, or the role may not change this table at all.
    for (const change of [
      sql`update ${table} set tenant_id = tenant_id where tenant_id = ${b}`,
      sql`delete ${other}`,
    ]) {
      const code = await errorCode(withTenant(db.app, a, (tx) => tx.execute(change)))
      expect([undefined, '42501'], name).toContain(code)
    }
    const after = count(await db.owner.execute<{ n: number }>(sql`select count(*)::int n ${other}`))
    expect(after, name).toBe(before)
  }
})

test('every tenant table forces a policy for reads and writes', async () => {
  const rows = await db.owner.execute<{ name: string }>(sql`
    select c.relname as name from pg_class c join pg_policy p on p.polrelid = c.oid
    where c.relrowsecurity and c.relforcerowsecurity and p.polcmd = '*'
      and p.polqual is not null and p.polwithcheck is not null`)
  expect(rows.map((r) => r.name)).toEqual(expect.arrayContaining([...tenantTables, 'tenants']))
})

test('cannot insert a row for another tenant', async () => {
  const insert = withTenant(db.app, a, (tx) =>
    tx.execute(
      sql`insert into units (tenant_id, property_id, name) values (${b}, ${rowsB.property}, 'x')`,
    ),
  )
  expect(await errorCode(insert)).toBe('42501')
})

test('without a tenant, every table is empty', async () => {
  for (const name of [...tenantTables, 'tenants']) {
    const rows = await db.app.execute<{ n: number }>(
      sql`select count(*)::int n from ${sql.identifier(name)}`,
    )
    expect(count(rows), name).toBe(0)
  }
})

test('the tenant does not leak to the next query on the same connection', async () => {
  const single = await createTestDb({ max: 1, from: db })
  await withTenant(single.app, a, (tx) => tx.execute(sql`select 1`))
  const rows = await single.app.execute<{ n: number }>(sql`select count(*)::int n from properties`)
  expect(count(rows)).toBe(0)
  await single.close()
})

test('the app role is not privileged', async () => {
  const rows = await db.app.execute<{ rolbypassrls: boolean; rolsuper: boolean }>(
    sql`select rolbypassrls, rolsuper from pg_roles where rolname = current_user`,
  )
  expect(rows[0]).toEqual({ rolbypassrls: false, rolsuper: false })
})

test('a room can hold only one stay per night', async () => {
  const again = withTenant(db.app, a, (tx) =>
    tx.execute(sql`insert into unit_nights (tenant_id, property_id, unit_id, night, booking_id)
      values (${a}, ${rowsA.property}, ${rowsA.unit}, '2027-01-07', ${rowsA.booking})`),
  )
  expect(await errorCode(again)).toBe('23505')
})

test('a row cannot point at another tenants record', async () => {
  const cross = withTenant(db.app, a, (tx) =>
    tx.execute(
      sql`insert into units (tenant_id, property_id, name) values (${a}, ${rowsB.property}, 'x')`,
    ),
  )
  expect(await errorCode(cross)).toBe('23503')
})

test('definer functions have a fixed search path and are closed to the public', async () => {
  const rows = await db.owner.execute<{ name: string; fixed: boolean; open: boolean }>(sql`
    select p.proname as name,
      coalesce(p.proconfig::text like '%search_path=%, pg_temp"%', false) as fixed,
      has_function_privilege('public', p.oid, 'execute') as open
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef`)
  expect(rows.length).toBeGreaterThanOrEqual(7)
  for (const row of rows) expect(row, row.name).toMatchObject({ fixed: true, open: false })
})

test('Supabase public API roles have no rights on any table or function', async () => {
  const rows = await db.owner.execute<{ name: string }>(sql`
    select role || ' ' || c.relname as name
    from unnest(array['anon', 'authenticated']) role, pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and has_table_privilege(role, c.oid, 'select, insert, update, delete, truncate')
    union all
    select role || ' ' || p.proname
    from unnest(array['anon', 'authenticated']) role, pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege(role, p.oid, 'execute')`)
  expect(rows.map((row) => row.name)).toEqual([])
})

test('every table has row-level security', async () => {
  const rows = await db.owner.execute<{ name: string }>(sql`
    select relname as name from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
  expect(rows.map((row) => row.name)).toEqual([])
  await expect(db.app.execute(sql`select * from tax_slabs`)).resolves.toBeDefined()
})

test('a page address cannot use a reserved or unusable name', async () => {
  for (const slug of ['prices', 'Has Space', '']) {
    const rename = db.owner.execute(
      sql`update properties set slug = ${slug} where id = ${rowsA.property}`,
    )
    expect(await errorCode(rename), slug).toBe('23514')
  }
})

test('only published properties resolve by slug', async () => {
  const find = () =>
    db.app.execute(sql`select * from resolve_published_property(${rowsA.property as string})`)
  expect(await find()).toHaveLength(0)
  await db.owner.execute(
    sql`update properties set status = 'published' where id = ${rowsA.property}`,
  )
  expect([...(await find())]).toEqual([{ tenant_id: a, property_id: rowsA.property }])
})
