import { readPublic } from '@/lib/db'
import Shop from '@/components/Shop'
import { notFound } from 'next/navigation'
import { cache } from 'react'
export const dynamic = 'force-dynamic'
const data = cache(readPublic)
type Props = { params: Promise<{ path?: string[] }> }
export async function generateMetadata({ params }: Props) {
  const { path = [] } = await params
  const { store } = await data()
  const p = store.products.find(
    (p) => path[0] === 'product' && p.id === path[1],
  )
  if (p)
    return {
      title: p.name + ' | Kusuma',
      description: p.description,
      openGraph: { images: [p.images[0]] },
    }
  return {
    title:
      path[0] === 'shop'
        ? 'Shop crochet gifts | Kusuma'
        : 'Kusuma — Bloomed with Love',
  }
}
export default async function Page({ params }: Props) {
  const { path = [] } = await params
  const result = await data()
  if (
    path.length &&
    !(
      (path.length === 1 && path[0] === 'shop') ||
      (path.length === 2 &&
        path[0] === 'product' &&
        result.store.products.some((p) => p.id === path[1]))
    )
  )
    notFound()
  return <Shop {...result} page={path[0] || 'home'} id={path[1]} />
}
