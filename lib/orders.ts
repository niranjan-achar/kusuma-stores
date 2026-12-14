import { randomUUID } from 'node:crypto'
import {
  canNotify,
  canPay,
  database,
  Query,
  readStore,
  writeStore,
  needsPhone,
  local,
} from './db'
import { consumePhone, phoneToken } from './phone'
import { calculate, Order, Problem, Quote, Store, money } from './model'
import { same, sign } from './security'
import type { checkout } from './schema'
import { z } from 'zod'
const env = process.env
async function razor(path: string, body?: object, key?: string) {
  const authorization =
    'Basic ' +
    Buffer.from(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET).toString(
      'base64',
    )
  const res = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json',
      ...(key ? { 'X-Refund-Idempotency': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  })
  if (!res.ok)
    throw new Problem(
      'Razorpay could not process this request. Check the payment dashboard.',
    )
  return res.json()
}
export function adjust(store: Store, quote: Quote, direction: 1 | -1) {
  for (const item of quote.items) {
    const v = store.products
      .find((p) => p.id === item.id)
      ?.variants.find((v) => v.name === item.variant)
    if (v && !item.custom) v.stock += direction * item.quantity
  }
}
export async function reserve(
  q: Query,
  input: z.infer<typeof checkout>,
  customer: string | null,
) {
  const { content } = await readStore(q, true)
  const quote = calculate(content, input.lines, input.code)
  if (quote.total !== input.total || quote.total < 1)
    throw new Problem('Pricing changed. Please reopen your bag.')
  adjust(content, quote, -1)
  await writeStore(q, content)
  const id = randomUUID()
  await q(
    'insert into boutique.orders(id,customer,email,address,gift,whatsapp,quote,code) values($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      id,
      customer,
      input.email,
      JSON.stringify(input.address),
      input.gift,
      input.whatsapp && canNotify(),
      JSON.stringify(quote),
      input.code,
    ],
  )
  return { id, amount: Math.round(quote.total * 100) }
}
export async function place(
  input: z.infer<typeof checkout>,
  customer: string | null,
) {
  if (!canPay()) throw new Problem('Online payments are unavailable.')
  const db = await database()
  const token = needsPhone() ? await phoneToken() : ''
  if (local()) await expireAbandoned()
  const order = await db.transaction(async (q) => {
    if (needsPhone()) await consumePhone(q, input.address.phone, token)
    return reserve(q, input, customer)
  })
  try {
    const provider = await razor('orders', {
      amount: order.amount,
      currency: 'INR',
      receipt: order.id,
    })
    if (
      !provider.id ||
      provider.amount !== order.amount ||
      provider.currency !== 'INR' ||
      provider.receipt !== order.id
    )
      throw Error('Order mismatch')
    await db.query('update boutique.orders set provider=$1 where id=$2', [
      provider.id,
      order.id,
    ])
    return { ...order, key: env.RAZORPAY_KEY_ID, provider: provider.id }
  } catch (e) {
    await db.transaction((q) => expire(q, order.id))
    throw e
  }
}
async function notify(q: Query, o: Order, event: string) {
  for (const channel of ['email', ...(o.whatsapp ? ['whatsapp'] : [])]) {
    await q(
      'insert into boutique.outbox(order_id,channel,event) values($1,$2,$3) on conflict do nothing',
      [o.id, channel, event],
    )
  }
}
export async function lockOrder(q: Query, id: string) {
  const [o] = await q<Order>(
    'select * from boutique.orders where id=$1 for update',
    [id],
  )
  if (!o) throw new Problem('Order not found.')
  return o
}
async function release(q: Query, o: Order) {
  const { content } = await readStore(q, true)
  adjust(content, o.quote, 1)
  await writeStore(q, content)
}
export async function expire(q: Query, id: string) {
  const o = await lockOrder(q, id)
  if (o.status !== 'Awaiting payment') return
  await release(q, o)
  await q("update boutique.orders set status='Expired' where id=$1", [id])
}
type Payment = {
  id: string
  order_id: string
  amount: number
  currency: string
  status: string
}
export async function capture(q: Query, id: string, payment: Payment) {
  const o = await lockOrder(q, id)
  if (
    !o.provider ||
    payment.order_id !== o.provider ||
    payment.amount !== Math.round(o.quote.total * 100) ||
    payment.currency !== 'INR' ||
    payment.status !== 'captured'
  )
    throw new Problem('Payment has not been confirmed.')
  if (o.payment_id === payment.id)
    return (
      o.payment === 'Paid' &&
      ['Confirmed', 'Preparing', 'Shipped', 'Delivered'].includes(o.status)
    )
  if (o.payment_id) throw new Problem('Payment conflict.')
  const status =
    o.status === 'Awaiting payment' ? 'Confirmed' : 'Payment exception'
  await q(
    "update boutique.orders set status=$1,payment='Paid',payment_id=$2 where id=$3",
    [status, payment.id, id],
  )
  await notify(q, o, status)
  return status === 'Confirmed'
}
export async function verify(id: string, payment: string, signature: string) {
  const db = await database()
  const [o] = await db.query<Order>(
    'select * from boutique.orders where id=$1',
    [id],
  )
  if (
    !o?.provider ||
    !env.RAZORPAY_KEY_SECRET ||
    !same(sign(o.provider + '|' + payment, env.RAZORPAY_KEY_SECRET), signature)
  )
    throw new Problem('Invalid payment signature.')
  const result = await razor('payments/' + payment)
  if (result.id !== payment) throw new Problem('Payment mismatch.')
  const confirmed = await db.transaction((q) => capture(q, id, result))
  if (!confirmed) throw new Problem('Payment needs manual review.')
}
export async function webhook(raw: string, signature: string) {
  const secret = env.RAZORPAY_WEBHOOK_SECRET
  if (!secret || !same(sign(raw, secret), signature))
    throw new Problem('Signature rejected.')
  const { event, payload } = JSON.parse(raw),
    db = await database()
  if (event === 'payment.captured' || event === 'order.paid') {
    const p = payload.payment.entity
    const [o] = await db.query<Order>(
      'select id from boutique.orders where provider=$1',
      [p.order_id],
    )
    if (o) await db.transaction((q) => capture(q, o.id, p))
  }
  if (event === 'refund.processed' || event === 'refund.failed') {
    const refund = payload.refund.entity
    await db.transaction(async (q) => {
      const [o] = await q<Order>(
        'select * from boutique.orders where payment_id=$1 for update',
        [refund.payment_id],
      )
      if (
        !o ||
        o.payment === 'Refunded' ||
        refund.amount !== Math.round(o.quote.total * 100)
      )
        return
      const state = event === 'refund.processed' ? 'Refunded' : 'Refund failed'
      if (
        state === 'Refunded' &&
        ![
          'Cancelled',
          'Expired',
          'Payment exception',
          'Delivered',
          'Shipped',
        ].includes(o.status)
      )
        await release(q, o)
      await q(
        "update boutique.orders set payment=$1,refund_id=$2,status=case when $1='Refunded' then 'Cancelled' else status end where id=$3",
        [state, refund.id, o.id],
      )
      await notify(q, o, state)
    })
  }
}
export async function refund(id: string) {
  const db = await database()
  const o = await db.transaction(async (q) => {
    const o = await lockOrder(q, id)
    if (!o.payment_id || !['Paid', 'Refund requested'].includes(o.payment))
      throw new Problem(
        'Only captured payments can be refunded. Check failed refunds with Razorpay.',
      )
    await q(
      "update boutique.orders set payment='Refund requested' where id=$1",
      [id],
    )
    return o
  })
  const r = await razor(
    'payments/' + o.payment_id + '/refund',
    { amount: Math.round(o.quote.total * 100), speed: 'normal' },
    id,
  )
  await db.query(
    "update boutique.orders set refund_id=$1 where id=$2 and payment='Refund requested'",
    [r.id, id],
  )
}
export async function changeStatus(
  q: Query,
  id: string,
  next: string,
  tracking: string,
) {
  const o = await lockOrder(q, id)
  const transitions: Record<string, string[]> = {
    'Awaiting payment': ['Cancelled'],
    Confirmed: ['Preparing', 'Cancelled'],
    Preparing: ['Shipped', 'Cancelled'],
    Shipped: ['Delivered'],
  }
  if (
    !transitions[o.status]?.includes(next) ||
    o.payment === 'Refund requested'
  )
    throw new Problem('This order cannot move to that status.')
  if (next === 'Shipped' && !tracking)
    throw new Problem('Enter a tracking URL.')
  if (next === 'Cancelled') await release(q, o)
  await q('update boutique.orders set status=$1,tracking=$2 where id=$3', [
    next,
    tracking || o.tracking,
    id,
  ])
  await notify(q, o, next)
}
async function expireAbandoned() {
  const db = await database()
  const expired = await db.query<Order>(
    "select id from boutique.orders where status='Awaiting payment' and created<now()-interval '30 minutes' limit 100",
  )
  for (const o of expired) await db.transaction((q) => expire(q, o.id))
  return expired.length
}
export async function maintain() {
  const db = await database()
  await db.query('delete from boutique.limits where expires<now()')
  await db.query('delete from boutique.phone_checks where expires<now()')
  const expired = await expireAbandoned()
  return { expired, attempted: await deliverNotifications() }
}
export async function deliverNotifications() {
  const db = await database()
  const jobs = await db.query<{
    id: string
    order_id: string
    event: string
    channel: string
  }>(`update boutique.outbox set attempts=attempts+1,due=now()+interval '5 minutes' where id in
(select id from boutique.outbox where sent is null and due<=now() and attempts<10 order by due limit 20 for update skip locked) returning *`)
  await Promise.all(
    jobs.map(async (job) => {
      try {
        const [o] = await db.query<Order>(
          'select * from boutique.orders where id=$1',
          [job.order_id],
        )
        const info = [
          o.id,
          job.event,
          money(o.quote.total),
          o.tracking || 'No tracking link yet',
        ]
        const email = job.channel === 'email'
        if (
          (email && (!env.RESEND_API_KEY || !env.RESEND_FROM)) ||
          (!email && !canNotify())
        )
          return
        const url = email
          ? 'https://api.resend.com/emails'
          : 'https://graph.facebook.com/' +
            env.WHATSAPP_VERSION +
            '/' +
            env.WHATSAPP_PHONE_ID +
            '/messages'
        const body = email
          ? {
              from: env.RESEND_FROM,
              to: [o.email],
              subject: 'Kusuma order • ' + job.event,
              text:
                'Order ' +
                info.join('\n') +
                '\n' +
                o.quote.items
                  .map((i) => i.quantity + ' × ' + i.name + ' — ' + i.variant)
                  .join('\n'),
            }
          : {
              messaging_product: 'whatsapp',
              to: '91' + o.address.phone,
              type: 'template',
              template: {
                name: env.WHATSAPP_TEMPLATE,
                language: { code: env.WHATSAPP_LANGUAGE || 'en' },
                components: [
                  {
                    type: 'body',
                    parameters: info.map((text) => ({ type: 'text', text })),
                  },
                ],
              },
            }
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization:
              'Bearer ' + (email ? env.RESEND_API_KEY : env.WHATSAPP_TOKEN),
            'Content-Type': 'application/json',
            ...(email ? { 'Idempotency-Key': job.id } : {}),
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        })
        if (response.ok)
          await db.query('update boutique.outbox set sent=now() where id=$1', [
            job.id,
          ])
      } catch {
        console.error('Notification delivery failed', job.id)
      }
    }),
  )
  return jobs.length
}
