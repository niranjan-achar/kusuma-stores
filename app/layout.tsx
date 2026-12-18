import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource-variable/lora/wght.css'
import '@fontsource-variable/lora/wght-italic.css'
import '@fontsource/great-vibes/latin-400.css'
import './style.css'
import { Metadata } from 'next'
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'http://127.0.0.1:3100'),
  title: 'Kusuma — Bloomed with Love',
  description:
    'Shop handmade crochet flowers, personalised bouquets, keepsakes and gifts from Kusuma.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  )
}
