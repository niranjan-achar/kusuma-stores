// Run after npm run build. No hosted database or provider is contacted.
const http = require('node:http')
const assert = require('node:assert/strict')
Object.assign(process.env, {
  NODE_ENV: 'production',
  LOCAL_DATABASE: '0',
  DATABASE_URL: '',
  POSTGRES_URL: '',
  SUPABASE_DB_URL: '',
})
const app = require('next')({ dev: false, hostname: '127.0.0.1' })
async function check() {
  await app.prepare()
  const server = http.createServer(app.getRequestHandler())
  try {
    await new Promise((resolve, reject) =>
      server.once('error', reject).listen(0, '127.0.0.1', resolve),
    )
    const origin = 'http://127.0.0.1:' + server.address().port
    for (const path of ['/', '/shop', '/product/tulip']) {
      const res = await fetch(origin + path)
      const text = await res.text()
      assert.equal(res.status, 200)
      assert(text.includes('Pink Tulip Bouquet'))
      assert(text.includes('Add to Cart'))
      if (path === '/')
        assert(text.includes('Handcrafted') && text.includes('Happy Customers'))
      for (const key of [
        'ADMIN_PASSWORD',
        'RAZORPAY_KEY_SECRET',
        'SUPABASE_SECRET_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
      ]) {
        if (process.env[key])
          assert(
            !text.includes(process.env[key]),
            'Unexpected server secret in page',
          )
      }
      console.log('Read-only production page passed', path)
    }
  } finally {
    server.close()
    await app.close()
  }
}
check().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
