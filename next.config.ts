import type { NextConfig } from 'next'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['@electric-sql/pglite', 'postgres', 'sharp'],
  images: {
    remotePatterns: url
      ? [new URL('/storage/v1/object/public/kusuma/**', url)]
      : [],
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}
export default config
