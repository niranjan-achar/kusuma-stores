import type { MetadataRoute } from 'next'
export default function robots(): MetadataRoute.Robots {
  const root = process.env.SITE_URL
  return root
    ? {
        rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/'] },
        sitemap: root + '/sitemap.xml',
      }
    : { rules: { userAgent: '*', disallow: '/' } }
}
