import { createHmac, timingSafeEqual, createHash } from 'node:crypto'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { Problem } from './model'
import { database } from './db'
export function sign(value: string, key: string) {
  return createHmac('sha256', key).update(value).digest('hex')
}
function hash(v: string) {
  return createHash('sha256').update(v).digest()
}
export function same(a: string, b: string) {
  return timingSafeEqual(hash(a), hash(b))
}
const cookieName = 'kusuma-admin'
export async function admin() {
  const password = process.env.ADMIN_PASSWORD
  const [stamp, sig] = (await cookies()).get(cookieName)?.value.split('.') || []
  return !!(
    password &&
    sig &&
    Number(stamp) > Date.now() &&
    same(sign('admin:' + stamp, password), sig)
  )
}
export async function login(password: string) {
  const key = process.env.ADMIN_PASSWORD
  if (!key || key.length < 16)
    throw new Problem('Configure ADMIN_PASSWORD with at least 16 characters.')
  if (!same(password, key)) throw new Problem('Invalid password.')
  const stamp = String(Date.now() + 8 * 3600000)
  ;(await cookies()).set(
    cookieName,
    stamp + '.' + sign('admin:' + stamp, key),
    {
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 28800,
    },
  )
}
export async function logout() {
  ;(await cookies()).delete(cookieName)
}
export async function limit(req: Request, action: string, max: number) {
  const ip =
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0] ||
    'local'
  await limitBucket(ip + ':' + action, max)
}
export async function limitBucket(
  identity: string,
  max: number,
  seconds = 600,
) {
  const { query } = await database()
  const [row] = await query<{ attempts: number }>(
    `insert into boutique.limits as l values($1,1,now()+make_interval(secs => $2))
on conflict(bucket) do update set attempts=case when l.expires<now() then 1 else l.attempts+1 end,
expires=case when l.expires<now() then excluded.expires else l.expires end returning attempts`,
    [hash(identity).toString('hex'), seconds],
  )
  if (row.attempts > max)
    throw new Problem(
      seconds === 60
        ? 'Please wait a minute before requesting a new OTP.'
        : 'Too many requests. Please try again in 10 minutes.',
    )
}
export async function user(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!token || !url || !key) throw new Problem('Please sign in to continue.')
  const {
    data: { user },
  } = await createClient(url, key, {
    auth: { persistSession: false },
  }).auth.getUser(token)
  if (!user?.email || !user.email_confirmed_at)
    throw new Problem('Please verify your email and sign in again.')
  const { query } = await database()
  await query(
    'insert into boutique.profiles(id,email,name) values($1,$2,$3) on conflict(id) do update set email=excluded.email',
    [user.id, user.email, user.email.split('@')[0]],
  )
  return user.id
}
