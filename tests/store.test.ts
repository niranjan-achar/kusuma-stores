import test from 'node:test'
import assert from 'node:assert/strict'
import seed from '../data/store.json'
import { catalog, checkout } from '../lib/schema'
import { calculate, first, maxQuantity } from '../lib/model'
import { embedded, readStore } from '../lib/db'
import {
  reserve,
  expire,
  capture,
  changeStatus,
  lockOrder,
  webhook,
} from '../lib/orders'
import { sign } from '../lib/security'
const lines = [{ id: 'tulip', variant: 'Standard', quantity: 1 }]
const input = checkout.parse({
  lines,
  code: '',
  total: 778,
  address: {
    name: 'Test',
    street: 'Test',
    city: 'Udupi',
    state: 'Karnataka',
    phone: '9000000000',
    pin: '576101',
  },
  gift: '',
  email: 'test@example.com',
  whatsapp: false,
})
test('validates catalog and rejects unsafe links, invalid quantity and unpublished stock', () => {
  const store = catalog.parse(seed)
  const legacySettings: Partial<typeof seed.settings> = { ...seed.settings }
  delete legacySettings.phone
  assert.equal(
    catalog.parse({ ...seed, settings: legacySettings }).settings.phone,
    '',
  )
  assert.equal(
    catalog.safeParse({
      ...store,
      settings: { ...store.settings, phone: '+91 9876543210' },
    }).success,
    false,
  )
  assert.equal(
    catalog.safeParse({
      ...store,
      settings: { ...store.settings, youtube: 'javascript:alert(1)' },
    }).success,
    false,
  )
  assert.equal(
    checkout.safeParse({ ...input, lines: [{ ...lines[0], quantity: -1 }] })
      .success,
    false,
  )
  store.products[0].published = false
  assert.throws(() => calculate(store, lines, ''))
})
test('loads existing stores with blank contact settings from the seed', async () => {
  const db = await embedded()
  const settings: typeof seed.settings = {
    ...seed.settings,
    email: '',
    phone: '',
    whatsapp: '',
  }
  await db.query('update boutique.store set content=$1 where id=1', [
    JSON.stringify({ ...seed, settings }),
  ])
  const loaded = (await readStore(db.query)).content.settings
  assert.equal(loaded.email, seed.settings.email)
  assert.equal(loaded.phone, seed.settings.phone)
  assert.equal(loaded.whatsapp, seed.settings.whatsapp)
})
test('Standard is the default even if gift wrap is listed first', () => {
  const product = catalog.parse(seed).products[0]
  const [standard, wrapped] = product.variants
  product.variants.reverse()
  assert.equal(first(product), standard)
  assert.equal(maxQuantity(standard), standard.stock)
  standard.stock = 0
  assert.equal(first(product), wrapped)
  assert.equal(maxQuantity(wrapped), 25)
})
test('coupon, shipping and repeated lines', () => {
  const s = catalog.parse(seed)
  s.coupons.push({
    code: 'SAVE',
    minimum: 300,
    active: true,
    percent: 10,
    expires: '',
  })
  assert.equal(calculate(s, lines, 'save').total, 708.1)
  assert.equal(calculate(s, [...lines, ...lines], '').shipping, 0)
  assert.throws(() => calculate(s, lines, 'invalid'))
  assert.throws(() => calculate(s, Array(11).fill(lines[0]), ''))
})
test('rejects unsigned payment events', async () => {
  await assert.rejects(webhook('{}', 'bad'))
})
test('stock reservations, concurrent checkout, late payment and replay safety', async () => {
  const db = await embedded()
  const count = async () =>
    (await readStore(db.query)).content.products[0].variants[0].stock
  await assert.rejects(
    db.transaction((q) => reserve(q, { ...input, total: 1 }, null)),
  )
  const large = {
    ...input,
    lines: [{ ...lines[0], quantity: 10 }],
    total: 6990,
  }
  const results = await Promise.allSettled(
    [1, 2].map(() => db.transaction((q) => reserve(q, large, null))),
  )
  assert.equal(results.filter((x) => x.status === 'rejected').length, 1)
  const success = results.find((x) => x.status === 'fulfilled')!
  const id = success.value.id
  assert.equal(await count(), 0)
  await db.transaction((q) => expire(q, id))
  await db.transaction((q) => expire(q, id))
  assert.equal(await count(), 10)
  await db.query(
    "update boutique.orders set provider='order_late' where id=$1",
    [id],
  )
  const payment = {
    order_id: 'order_late',
    status: 'captured',
    currency: 'INR',
    amount: 699000,
    id: 'pay_late',
  }
  await assert.rejects(
    db.transaction((q) => capture(q, id, { ...payment, amount: 1 })),
  )
  await db.transaction((q) => capture(q, id, payment))
  await db.transaction((q) => capture(q, id, payment))
  assert.equal((await lockOrder(db.query, id)).status, 'Payment exception')
  assert.equal((await db.query('select * from boutique.outbox')).length, 1)
  const order = await db.transaction((q) => reserve(q, input, null))
  await db.query("update boutique.orders set provider='order_ok' where id=$1", [
    order.id,
  ])
  await db.transaction((q) =>
    capture(q, order.id, {
      ...payment,
      id: 'pay_ok',
      amount: 77800,
      order_id: 'order_ok',
    }),
  )
  await assert.rejects(
    db.transaction((q) => changeStatus(q, order.id, 'Delivered', '')),
  )
  await db.transaction((q) => changeStatus(q, order.id, 'Cancelled', ''))
  assert.equal(await count(), 10)
  const key = 'integration-test-only'
  const shared = globalThis as typeof globalThis & {
    kusumaDB?: Promise<typeof db>
  }
  shared.kusumaDB = Promise.resolve(db)
  const old = process.env.RAZORPAY_WEBHOOK_SECRET
  process.env.RAZORPAY_WEBHOOK_SECRET = key
  try {
    const raw = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: { id: 'rfnd_1', payment_id: 'pay_ok', amount: 77800 },
        },
      },
    })
    await assert.rejects(webhook(raw + ' ', sign(raw, key)))
    await webhook(raw, sign(raw, key))
    await webhook(raw, sign(raw, key))
    assert.equal((await lockOrder(db.query, order.id)).payment, 'Refunded')
    assert.equal(await count(), 10)
  } finally {
    delete shared.kusumaDB
    if (old) process.env.RAZORPAY_WEBHOOK_SECRET = old
    else delete process.env.RAZORPAY_WEBHOOK_SECRET
  }
})
