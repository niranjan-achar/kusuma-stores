import { z } from 'zod'
const required = z.string().trim().min(1)
const name = required.max(100),
  text = required.max(4000)
export const email = z.email().max(254).toLowerCase()
export const link = z
  .url({ protocol: /^https$/ })
  .max(1000)
  .or(z.literal(''))
const image = required
  .max(1000)
  .refine(
    (x) =>
      /^\/art\/[\w-]+\.webp$/.test(x) ||
      (process.env.NODE_ENV === 'development' &&
        process.env.LOCAL_DATABASE === '1' &&
        /^\/media\/[a-f0-9-]{36}\.webp$/.test(x)) ||
      (!!process.env.NEXT_PUBLIC_SUPABASE_URL &&
        x.startsWith(
          process.env.NEXT_PUBLIC_SUPABASE_URL +
            '/storage/v1/object/public/kusuma/',
        ) &&
        /\/[\w-]+\.webp$/.test(x) &&
        !x.includes('..')),
    'Upload an image first',
  )
const amount = z.int().min(0).max(1000000)
const id = required.regex(/^[a-z0-9-]{1,64}$/)
export const address = z.object({
  name,
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'),
  street: required.max(350),
  city: name,
  state: name,
  pin: z.string().regex(/^[1-9]\d{5}$/, 'Enter a valid PIN code'),
})
export const profile = z.object({ name, addresses: z.array(address).max(20) })
export const quote = z.object({
  lines: z
    .array(z.object({ id, variant: name, quantity: z.int().min(1).max(25) }))
    .min(1)
    .max(50),
  code: z.string().trim().max(40).toUpperCase(),
})
export const checkout = quote.extend({
  address,
  email,
  gift: z.string().max(500),
  whatsapp: z.boolean(),
  total: z.number().positive(),
})
export const enquiry = z.object({
  email,
  name,
  body: text,
  custom: z.boolean(),
})
export const review = z.object({
  product: id,
  rating: z.int().min(1).max(5),
  body: required.max(1500),
})
const unique = (rows: { name: string }[]) =>
  new Set(rows.map((x) => x.name.toLowerCase())).size === rows.length
const variant = z
  .object({
    name,
    price: amount.min(1),
    compareAt: amount,
    stock: amount,
    madeToOrder: z.boolean(),
  })
  .refine(
    (v) => !v.compareAt || v.compareAt > v.price,
    'Original price must exceed selling price or be 0',
  )
const product = z.object({
  id,
  name,
  description: text,
  category: name,
  published: z.boolean(),
  featured: z.boolean(),
  variants: z
    .array(variant)
    .min(1)
    .max(100)
    .refine(unique, 'Use different variant names'),
  images: z.array(image).min(1).max(20),
})
export const catalog = z
  .object({
    home: z.object({
      announcement: name,
      headline: name,
      subtitle: name,
      intro: text,
      action: name,
      collections: name,
      featured: name,
      reviews: name,
      about: name,
      story: text,
      more: text,
      newsletter: name,
      invitation: text,
      thanks: text,
    }),
    images: z.object({
      hero: image,
      about: image,
      logo: image,
      foot: image,
      sprig: image,
      bow: image,
      trim: image,
    }),
    settings: z.object({
      email: email.or(z.literal('')),
      phone: z
        .string()
        .regex(/^([1-9]\d{8,14})?$/, 'Use country code and digits only')
        .default(''),
      whatsapp: z
        .string()
        .regex(/^([1-9]\d{8,14})?$/, 'Use country code and digits only'),
      instagram: link,
      youtube: link,
      pinterest: link,
      freeAbove: amount,
      shipping: amount,
      lowStock: amount,
    }),
    policies: z.array(z.object({ name, text })).max(20).refine(unique),
    testimonials: z
      .array(z.object({ name, text, image, rating: z.int().min(1).max(5) }))
      .max(30),
    categories: z
      .array(z.object({ name, image }))
      .min(1)
      .max(50)
      .refine(unique, 'Use different category names'),
    products: z
      .array(product)
      .max(2000)
      .refine((arr) => new Set(arr.map((x) => x.id)).size === arr.length),
    coupons: z
      .array(
        z.object({
          code: required
            .max(40)
            .toUpperCase()
            .regex(/^[A-Z0-9_-]+$/),
          percent: z.int().min(1).max(99),
          active: z.boolean(),
          minimum: amount,
          expires: z.iso.date().or(z.literal('')),
        }),
      )
      .max(200)
      .refine(
        (arr) => new Set(arr.map((x) => x.code)).size === arr.length,
        'Use distinct coupon codes',
      ),
  })
  .refine(
    (s) =>
      s.products.every((p) => s.categories.some((c) => c.name === p.category)),
    'Assign every product to an existing collection',
  )
