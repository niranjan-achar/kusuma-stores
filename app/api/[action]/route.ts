import { z } from 'zod'
import { admin, limit, login, logout, same, user } from '@/lib/security'
import { manage, upload, media } from '@/lib/admin'
import { database, readStore } from '@/lib/db'
import { calculate, Problem } from '@/lib/model'
import * as schema from '@/lib/schema'
import {
  maintain,
  place,
  verify,
  webhook,
  deliverNotifications,
} from '@/lib/orders'
import { sendOtp, verifyOtp } from '@/lib/phone'
import { after } from 'next/server'
function deliverAfterResponse() {
  after(async () => {
    await deliverNotifications()
  })
}
type Context = { params: Promise<{ action: string }> }
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export async function GET(req: Request, ctx: Context) {
  const key = process.env.CRON_SECRET
  if (
    (await ctx.params).action !== 'maintenance' ||
    !key ||
    !same(req.headers.get('authorization') || '', 'Bearer ' + key)
  )
    return json({ error: 'Unauthorized' }, 401)
  try {
    return json(await maintain())
  } catch {
    return json({ error: 'Maintenance failed' }, 500)
  }
}
export async function POST(req: Request, ctx: Context) {
  try {
    const { action } = await ctx.params
    if (
      Number(req.headers.get('content-length')) >
      (action === 'upload' ? 4100000 : 3000000)
    )
      return json({ error: 'Request too large' }, 413)
    if (action === 'webhook') {
      await webhook(
        await req.text(),
        req.headers.get('x-razorpay-signature') || '',
      )
      deliverAfterResponse()
      return json({ ok: true })
    }
    const origin =
      process.env.SITE_URL?.replace(/\/$/, '') ||
      (process.env.NODE_ENV === 'development'
        ? 'http://' + req.headers.get('host')
        : process.env.VERCEL
          ? 'https://' + req.headers.get('host')
          : new URL(req.url).origin)
    if (req.headers.get('origin') !== origin)
      return json({ error: 'Invalid origin' }, 403)
    if (action === 'upload') {
      if (!(await admin())) return json({ error: 'Sign in again.' }, 401)
      return json(await upload(req))
    }
    if (!req.headers.get('content-type')?.startsWith('application/json'))
      return json({ error: 'Expected JSON' }, 415)
    const body = await req.json()
    if (action === 'login') {
      await limit(req, action, 8)
      await login(
        z.object({ password: z.string().max(1024) }).parse(body).password,
      )
    } else if (action === 'logout') await logout()
    else if (
      [
        'dashboard',
        'save',
        'moderate',
        'order',
        'refund',
        'resolve',
        'retry',
        'media',
      ].includes(action)
    ) {
      if (!(await admin()))
        return json({ error: 'Your session ended. Sign in again.' }, 401)
      if (action === 'media') return json(await media(body))
      const updated = await manage(action, body)
      if (action === 'order') deliverAfterResponse()
      return json(updated)
    } else {
      await limit(
        req,
        action,
        action === 'quote'
          ? 240
          : [
                'subscribe',
                'checkout',
                'enquiry',
                'otp-send',
                'otp-verify',
              ].includes(action)
            ? 10
            : 60,
      )
      const { query: q } = await database()
      switch (action) {
        case 'otp-send': {
          await sendOtp(schema.address.shape.phone.parse(body?.phone))
          break
        }
        case 'otp-verify': {
          const { phone, code } = z
            .object({
              phone: schema.address.shape.phone,
              code: z.string().regex(/^\d{6}$/),
            })
            .parse(body)
          return json(await verifyOtp(phone, code))
        }
        case 'track': {
          const { id, email } = z
            .object({ id: z.uuid(), email: schema.email })
            .parse(body)
          const [order] = await q(
            'select status,payment,tracking from boutique.orders where id=$1 and email=$2',
            [id, email],
          )
          if (!order)
            throw new Problem('Check the order number and email address.')
          return json(order)
        }
        case 'subscribe':
          await q(
            'insert into boutique.subscriptions(email) values($1) on conflict do nothing',
            [schema.email.parse(body?.email)],
          )
          break
        case 'enquiry': {
          const e = schema.enquiry.parse(body)
          await q(
            'insert into boutique.enquiries(name,email,body,custom) values($1,$2,$3,$4)',
            [e.name, e.email, e.body, e.custom],
          )
          break
        }
        case 'account': {
          const id = await user(req)
          return json({
            profile: (
              await q(
                'select name,addresses from boutique.profiles where id=$1',
                [id],
              )
            )[0],
            orders: await q(
              'select id,quote,created,status,payment,tracking from boutique.orders where customer=$1 order by created desc',
              [id],
            ),
          })
        }
        case 'profile': {
          const p = schema.profile.parse(body)
          await q(
            'update boutique.profiles set name=$1,addresses=$2 where id=$3',
            [p.name, JSON.stringify(p.addresses), await user(req)],
          )
          break
        }
        case 'review': {
          const id = await user(req),
            r = schema.review.parse(body)
          const rows = await q(
            `insert into boutique.reviews(product,rating,body,customer,name)
select $1,$2,$3,id,name from boutique.profiles where id=$4 and exists(
select 1 from boutique.orders o, jsonb_array_elements(o.quote->'items') it
where customer=$4 and status='Delivered' and payment='Paid' and it->>'id'=$1)
on conflict do nothing returning id`,
            [r.product, r.rating, r.body, id],
          )
          if (!rows.length)
            throw new Problem(
              'One review is allowed for each product delivered to your account.',
            )
          break
        }
        case 'quote': {
          const { lines, code } = schema.quote.parse(body)
          return json(calculate((await readStore(q)).content, lines, code))
        }
        case 'checkout':
          return json(
            await place(
              schema.checkout.parse(body),
              req.headers.has('authorization') ? await user(req) : null,
            ),
          )
        case 'verify': {
          const v = z
            .object({
              id: z.uuid(),
              razorpay_payment_id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
              razorpay_signature: z.string(),
            })
            .parse(body)
          await verify(v.id, v.razorpay_payment_id, v.razorpay_signature)
          deliverAfterResponse()
          break
        }
        default:
          return json({ error: 'Not found' }, 404)
      }
    }
    return json({ ok: true })
  } catch (e) {
    if (e instanceof z.ZodError) {
      const i = e.issues[0]
      return json({ error: i.path.join(' › ') + ' — ' + i.message }, 400)
    }
    if (e instanceof SyntaxError)
      return json({ error: 'Invalid request.' }, 400)
    if (e instanceof Problem) return json({ error: e.message }, 400)
    console.error(
      'Store request failed',
      e instanceof Error ? e.name : 'unknown',
    )
    return json(
      { error: 'The store could not complete your request. Please try again.' },
      500,
    )
  }
}
