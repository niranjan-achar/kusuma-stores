import test from 'node:test'
import assert from 'node:assert/strict'
import { embedded, readPublic } from '../lib/db'
import { calculate } from '../lib/model'
import { limitBucket, sign } from '../lib/security'
import { consumePhone, sendOtp, verifyOtp } from '../lib/phone'
import { lockOrder, place, verify, webhook } from '../lib/orders'
import { checkout } from '../lib/schema'

const shared = globalThis as typeof globalThis & {
  kusumaDB?: ReturnType<typeof embedded>
}
test('database failure still gives a public catalogue without payment or coupon data', async (t) => {
  const unavailable = async (): Promise<never> => {
    throw Error('unreachable')
  }
  shared.kusumaDB = Promise.resolve({
    query: unavailable,
    transaction: unavailable,
  })
  t.after(() => {
    delete shared.kusumaDB
  })
  const data = await readPublic()
  assert(data.offline && !data.payments && !data.otp && !data.notifications)
  assert(
    data.store.products.length > 0 &&
      data.store.products.every((p) => p.published),
  )
  assert(!('coupons' in data.store))
  const estimate = calculate(
    { ...data.store, coupons: [] },
    [
      { id: 'rose', variant: 'Standard', quantity: 1 },
      { id: 'sun', variant: 'Standard', quantity: 1 },
    ],
    '',
  )
  assert.equal(estimate.total, 1398)
  assert.equal(estimate.shipping, 0)
})

test('a reviews outage leaves the catalogue connected', async (t) => {
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  t.after(() => {
    delete shared.kusumaDB
  })
  await db.query('drop table boutique.reviews')
  const data = await readPublic()
  assert(!data.offline)
  assert.deepEqual(data.reviews, [])
})

test('mobile proof is bound to one phone and one successful reservation', async (t) => {
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  const key = 'only-for-this-test'
  process.env.MSG91_AUTH_KEY = key
  process.env.MSG91_TEMPLATE_ID = 'test'
  t.after(() => {
    delete shared.kusumaDB
    delete process.env.MSG91_AUTH_KEY
    delete process.env.MSG91_TEMPLATE_ID
  })
  await limitBucket('mobile', 1, 60)
  await assert.rejects(limitBucket('mobile', 1, 60), /wait a minute/)
  const phone = '9000000000',
    token = 'sample-token'
  await db.query(
    'insert into boutique.phone_checks(token_hash,phone_hash) values($1,$2)',
    [sign('phone:' + token, key), sign('phone:' + phone, key)],
  )
  await assert.rejects(consumePhone(db.query, phone, token))
  await db.query(
    "update boutique.phone_checks set verified=true,expires=now()-interval '1 second'",
  )
  await assert.rejects(consumePhone(db.query, phone, token))
  await db.query(
    "update boutique.phone_checks set expires=now()+interval '1 minute'",
  )
  await assert.rejects(consumePhone(db.query, '9111111111', token))
  await assert.rejects(consumePhone(db.query, phone, 'bad'))
  await assert.rejects(
    db.transaction(async (q) => {
      await consumePhone(q, phone, token)
      throw Error('stock changed')
    }),
    /stock changed/,
  )
  await db.transaction((q) => consumePhone(q, phone, token))
  await assert.rejects(consumePhone(db.query, phone, token))
})

test('checkout checks the signature and captured payment, then deduplicates the webhook', async (t) => {
  const db = await embedded()
  shared.kusumaDB = Promise.resolve(db)
  const key = 'test-signature-secret'
  const settings = {
    RAZORPAY_KEY_SECRET: key,
    RAZORPAY_WEBHOOK_SECRET: 'webhook-test',
    RAZORPAY_KEY_ID: 'rzp_test_example',
    LOCAL_DATABASE: '1',
    CRON_SECRET: 'test',
    MSG91_AUTH_KEY: 'only-for-this-test',
    MSG91_TEMPLATE_ID: 'otp-template',
  }
  Object.assign(process.env, settings)
  t.after(() => {
    delete shared.kusumaDB
    for (const name of Object.keys(settings)) delete process.env[name]
  })
  const input = checkout.parse({
    lines: [{ id: 'tulip', variant: 'Standard', quantity: 1 }],
    total: 778,
    code: '',
    gift: '',
    whatsapp: false,
    email: 'test@example.com',
    address: {
      name: 'Test',
      street: 'Test',
      city: 'Udupi',
      state: 'Karnataka',
      pin: '576101',
      phone: '9000000000',
    },
  })
  let cookie = ''
  t.mock.method(require('next/headers'), 'cookies', async () => ({
    get: () => ({ value: cookie }),
    set: (_name: string, value: string) => {
      cookie = value
    },
  }))
  const provider = t.mock.method(
    globalThis,
    'fetch',
    async (url: URL | string, options: RequestInit) => {
      if (typeof url === 'string') {
        assert.equal(url, 'https://api.razorpay.com/v1/orders')
        const data = JSON.parse(String(options.body))
        assert.equal(data.amount, 77800)
        assert.equal(data.currency, 'INR')
        return Response.json({ ...data, id: 'order_TEST' })
      }
      assert.equal(url.origin, 'https://control.msg91.com')
      assert.equal(url.searchParams.get('mobile'), '91' + input.address.phone)
      assert.equal(
        new Headers(options.headers).get('authkey'),
        settings.MSG91_AUTH_KEY,
      )
      if (options.method === 'POST') {
        assert.equal(
          url.searchParams.get('template_id'),
          settings.MSG91_TEMPLATE_ID,
        )
        return Response.json({ type: 'success' })
      }
      assert.equal(url.pathname, '/api/v5/otp/verify')
      return Response.json({
        type: url.searchParams.get('otp') === '123456' ? 'success' : 'error',
      })
    },
  )
  const { phone } = input.address
  await assert.rejects(place(input, null), /verify this mobile/)
  await sendOtp(phone)
  const challenge = cookie
  await assert.rejects(verifyOtp(phone, '222222'), /incorrect/)
  await assert.rejects(place(input, null), /verify this mobile/)
  assert.equal((await verifyOtp(phone, '123456')).validFor, 900)
  assert.notEqual(cookie, challenge)
  const { id, amount } = await place(input, null)
  await assert.rejects(place(input, null), /verify this mobile/)
  assert.equal(provider.mock.callCount(), 4)
  provider.mock.restore()
  const payment = {
    id: 'pay_TEST',
    order_id: 'order_TEST',
    status: 'authorized',
    amount,
    currency: 'INR',
  }
  const api = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://api.razorpay.com/v1/payments/pay_TEST')
    return Response.json(payment)
  })
  const signature = sign('order_TEST|pay_TEST', key)
  await assert.rejects(verify(id, payment.id, 'invalid'), /signature/)
  assert.equal(api.mock.callCount(), 0)
  await assert.rejects(verify(id, payment.id, signature), /not been confirmed/)
  payment.status = 'captured'
  await verify(id, payment.id, signature)
  const event = JSON.stringify({
    event: 'order.paid',
    payload: { payment: { entity: payment } },
  })
  await webhook(event, sign(event, 'webhook-test'))
  assert.equal((await lockOrder(db.query, id)).status, 'Confirmed')
  assert.equal((await db.query('select * from boutique.outbox')).length, 1)
})
