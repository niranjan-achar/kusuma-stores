import type { MetadataRoute } from 'next'
import { readPublic } from '@/lib/db'
export const dynamic = 'force-dynamic'
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { store } = await readPublic()
  const root = process.env.SITE_URL || 'http://127.0.0.1:3100'
  return ['/', '/shop', ...store.products.map((p) => '/product/' + p.id)].map(
    (path) => ({ url: root + path }),
  )
}
