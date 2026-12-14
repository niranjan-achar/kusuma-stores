import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { database, otpConfigured, type Query } from './db'
import { limitBucket, sign } from './security'
import { Problem } from './model'

const cookie = 'kusuma-phone'
const lifetime = 15 * 60
const invalid = 'Please verify this mobile number again.'
function digest(value: string) {
  if (!otpConfigured())
    throw new Problem('SMS verification is currently unavailable.')
  return sign('phone:' + value, process.env.MSG91_AUTH_KEY!)
}
async function remember(token: string, seconds: number) {
  ;(await cookies()).set(cookie, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api',
    maxAge: seconds,
  })
}
export async function phoneToken() {
  return (await cookies()).get(cookie)?.value ?? ''
}
async function msg91(phone: string, code?: string) {
  const url = new URL(
    'https://control.msg91.com/api/v5/otp' + (code ? '/verify' : ''),
  )
  url.searchParams.set('mobile', '91' + phone)
  if (code) url.searchParams.set('otp', code)
  else {
    url.searchParams.set('template_id', process.env.MSG91_TEMPLATE_ID!)
    url.searchParams.set('otp_length', '6')
    url.searchParams.set('otp_expiry', '5')
  }
  const response = await fetch(url, {
    method: code ? 'GET' : 'POST',
    headers: {
      authkey: process.env.MSG91_AUTH_KEY!,
      'Content-Type': 'application/json',
    },
    body: code ? undefined : '{}',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  }).catch(() => null)
  if (!response?.ok)
    throw new Problem('SMS verification is unavailable. Try again later.')
  const result = await response.json().catch(() => null)
  if (result?.type !== 'success')
    throw new Problem(
      code
        ? 'The code was incorrect or expired.'
        : 'Could not send an OTP to that mobile number.',
    )
}
export async function sendOtp(phone: string) {
  const identity = digest(phone)
  await limitBucket('send-delay:' + identity, 1, 60)
  await limitBucket('send:' + identity, 3)
  const { query } = await database()
  const token = randomBytes(32).toString('hex')
  await query(
    'insert into boutique.phone_checks(token_hash,phone_hash) values($1,$2)',
    [digest(token), identity],
  )
  await msg91(phone)
  await remember(token, 300)
}
export async function verifyOtp(phone: string, code: string) {
  const token = await phoneToken()
  const identity = digest(phone)
  if (!token) throw new Problem('Generate a new OTP first.')
  await limitBucket('verify:' + identity, 10)
  const { query } = await database()
  const args = [digest(token), identity]
  const attempts = await query(
    `update boutique.phone_checks set attempts=attempts+1
    where token_hash=$1 and phone_hash=$2 and not verified and attempts<5 and expires>now() returning attempts`,
    args,
  )
  if (!attempts.length)
    throw new Problem('Generate a new OTP for this mobile number.')
  await msg91(phone, code)
  // Rotate the pre-verification cookie. A copied challenge cannot authorize an order.
  const proof = randomBytes(32).toString('hex')
  const rows = await query(
    `update boutique.phone_checks set token_hash=$3,verified=true,expires=now()+interval '15 minutes'
    where token_hash=$1 and phone_hash=$2 and not verified and expires>now() returning verified`,
    [...args, digest(proof)],
  )
  if (!rows.length) throw new Problem(invalid)
  await remember(proof, lifetime)
  return { validFor: lifetime }
}
export async function consumePhone(q: Query, phone: string, token: string) {
  if (!token) throw new Problem(invalid)
  const rows = await q(
    `delete from boutique.phone_checks where token_hash=$1 and phone_hash=$2
    and verified and expires>now() returning verified`,
    [digest(token), digest(phone)],
  )
  if (!rows.length) throw new Problem(invalid)
}
