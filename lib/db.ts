import postgres from 'postgres'
import type { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import seed from '@/data/store.json'
import type { Review, Store } from './model'
const connectionString =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.SUPABASE_DB_URL
export type Query = <T = Record<string, unknown>>(
  text: string,
  values?: unknown[],
) => Promise<T[]>
type Database = {
  query: Query
  transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T>
}
const globalDB = globalThis as typeof globalThis & {
  kusumaDB?: Promise<Database>
}
export function local() {
  return (
    !connectionString &&
    process.env.LOCAL_DATABASE === '1' &&
    process.env.NODE_ENV !== 'production'
  )
}
export async function embedded(path?: string): Promise<Database> {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite(path)
  const wrap =
    (conn: Pick<PGlite, 'query'>): Query =>
    async <T>(text: string, values: unknown[] = []) =>
      (await conn.query<T>(text, values)).rows
  const query = wrap(db)
  if (!(await query("select to_regclass('boutique.store') as name"))[0].name) {
    await db.exec(
      await readFile(
        process.cwd() + '/supabase/migrations/001_store.sql',
        'utf8',
      ),
    )
    await query('insert into boutique.store(id,content) values(1,$1)', [
      JSON.stringify(seed),
    ])
  }
  await db.exec(
    await readFile(
      process.cwd() + '/supabase/migrations/003_phone.sql',
      'utf8',
    ),
  )
  return { query, transaction: (fn) => db.transaction((tx) => fn(wrap(tx))) }
}
async function connect(): Promise<Database> {
  if (local()) return embedded('./.local/postgres')
  if (!connectionString) throw Error('DATABASE_URL is required')
  const sql = postgres(connectionString, {
    prepare: false,
    max: 4,
    ssl: 'verify-full',
    connect_timeout: 5,
    idle_timeout: 20,
  })
  const wrap =
    (conn: Pick<typeof sql, 'unsafe'>): Query =>
    async <T>(text: string, params: unknown[] = []) =>
      (await conn.unsafe(text, params as never[])) as unknown as T[]
  return {
    query: wrap(sql),
    transaction: <T>(fn: (q: Query) => Promise<T>) =>
      sql.begin((tx) => fn(wrap(tx))) as Promise<T>,
  }
}
export function database() {
  return (globalDB.kusumaDB ??= connect().catch((e) => {
    delete globalDB.kusumaDB
    throw e
  }))
}
export async function readStore(q: Query, lock = false) {
  const [result] = await q<{ version: number; content: Store }>(
    'select * from boutique.store where id=1' + (lock ? ' for update' : ''),
  )
  if (!result) throw Error('Store needs initial seed')
  const settings = result.content.settings
  const useSeedContacts =
    !Object.hasOwn(settings, 'phone') ||
    !(settings.email || settings.phone || settings.whatsapp)
  return {
    ...result,
    content: {
      ...result.content,
      settings: {
        ...settings,
        email: settings.email || (useSeedContacts ? seed.settings.email : ''),
        phone: settings.phone || (useSeedContacts ? seed.settings.phone : ''),
        whatsapp:
          settings.whatsapp ||
          (useSeedContacts ? seed.settings.whatsapp : ''),
      },
    },
  }
}
export async function writeStore(q: Query, store: Store) {
  await q('update boutique.store set content=$1,version=version+1 where id=1', [
    JSON.stringify(store),
  ])
}
export async function readPublic() {
  let content: Store = seed,
    reviews: Review[] = [],
    offline = false
  try {
    const { query } = await database()
    content = (await readStore(query)).content
    try {
      reviews = await query<Review>(
        'select id,product,name,rating,body,reply,approved from boutique.reviews where approved order by created desc',
      )
    } catch {
      console.error(
        'Could not load customer reviews. Check the reviews migration.',
      )
    }
  } catch (error) {
    offline = true
    console.error(
      'Read-only storefront. Check the PostgreSQL connection, migrations and seed.',
      connectionString || local()
        ? ((error as { code?: string })?.code ?? 'Database unavailable')
        : 'Missing DATABASE_URL',
    )
  }
  const { coupons, products, ...rest } = content
  return {
    reviews,
    store: { ...rest, products: products.filter((p) => p.published) },
    offline,
    payments: !offline && canPay(),
    testMode: testMode(),
    otp: !offline && otpConfigured(),
    notifications: !offline && canNotify(),
  }
}
export function testMode() {
  return process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ?? false
}
export function otpConfigured() {
  return Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID)
}
// Only an isolated local Razorpay test session may run without an SMS provider.
export function needsPhone() {
  return !(
    local() &&
    testMode() &&
    !process.env.MSG91_AUTH_KEY &&
    !process.env.MSG91_TEMPLATE_ID
  )
}
export function canPay() {
  return Boolean(
    (testMode() ||
      (!local() && process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_'))) &&
    process.env.RAZORPAY_KEY_SECRET &&
    process.env.RAZORPAY_WEBHOOK_SECRET &&
    (local() || (connectionString && process.env.CRON_SECRET)) &&
    (!needsPhone() || otpConfigured()),
  )
}
export function canNotify() {
  return Boolean(
    process.env.WHATSAPP_TOKEN &&
    process.env.WHATSAPP_PHONE_ID &&
    process.env.WHATSAPP_TEMPLATE &&
    process.env.WHATSAPP_VERSION,
  )
}
