import type seed from '@/data/store.json'
export type Product = (typeof seed.products)[number]
export type Variant = Product['variants'][number]
export type Coupon = {
  code: string
  percent: number
  minimum: number
  active: boolean
  expires: string
}
export type Store = Omit<typeof seed, 'coupons'> & { coupons: Coupon[] }
export type PublicStore = Omit<Store, 'coupons'>
export type Line = { id: string; variant: string; quantity: number }
export type Address = {
  name: string
  phone: string
  street: string
  city: string
  state: string
  pin: string
}
export type Profile = { name: string; addresses: Address[] }
export type Review = {
  id: string
  product: string
  name: string
  rating: number
  body: string
  approved: boolean
  reply: string
}
export type Quote = {
  items: (Line & { name: string; price: number; custom: boolean })[]
  subtotal: number
  shipping: number
  discount: number
  total: number
}
export type Order = {
  id: string
  email: string
  address: Address
  gift: string
  quote: Quote
  code: string
  status: string
  payment: string
  tracking: string
  created: string
  payment_id: string
  provider: string
  customer: string
  whatsapp: boolean
}
export const money = (n: number) =>
  '₹' +
  n.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })
export const available = (v: Variant) => v.madeToOrder || v.stock > 0
export const first = (p: Product) =>
  p.variants.find(
    (v) => v.name.trim().toLowerCase() === 'standard' && available(v),
  ) ??
  p.variants.find(available) ??
  p.variants[0]
export const maxQuantity = (v: Variant) =>
  v.madeToOrder ? 25 : Math.min(v.stock, 25)
export class Problem extends Error {}
export function calculate(store: Store, lines: Line[], code: string): Quote {
  const items = lines.map((l) => {
    const p = store.products.find((p) => p.id === l.id && p.published)
    const v = p?.variants.find((v) => v.name === l.variant)
    if (!p || !v)
      throw new Problem('An item is no longer listed. Please update your bag.')
    const count = lines
      .filter((x) => x.id === l.id && x.variant === l.variant)
      .reduce((s, x) => s + x.quantity, 0)
    if (!v.madeToOrder && v.stock < count)
      throw new Problem(p.name + ' • Only ' + v.stock + ' available')
    return { ...l, name: p.name, price: v.price, custom: v.madeToOrder }
  })
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0)
  const c = store.coupons.find(
    (c) =>
      c.active &&
      c.code === code.toUpperCase() &&
      (!c.expires ||
        c.expires >=
          new Date(Date.now() + 19800000).toISOString().slice(0, 10)),
  )
  if (code && !c) throw new Problem('This coupon is invalid or expired.')
  if (c && subtotal < c.minimum)
    throw new Problem('Minimum spend ' + money(c.minimum))
  const discount = c ? Math.round(subtotal * c.percent) / 100 : 0
  const shipping =
    subtotal - discount >= store.settings.freeAbove
      ? 0
      : store.settings.shipping
  return {
    items,
    subtotal,
    shipping,
    discount,
    total: Math.round((subtotal + shipping - discount) * 100) / 100,
  }
}
