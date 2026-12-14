import { local } from '@/lib/db'
import { readFile } from 'node:fs/promises'
export async function GET(
  _: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params
  if (!local() || !/^[a-f0-9-]{36}\.webp$/.test(file))
    return new Response(null, { status: 404 })
  const image = await readFile('.local/uploads/' + file).catch(() => null)
  return image
    ? new Response(new Uint8Array(image), {
        headers: { 'Content-Type': 'image/webp' },
      })
    : new Response(null, { status: 404 })
}
