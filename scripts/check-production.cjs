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
async function checkBag(origin) {
  const { chromium } = require('@playwright/test')
  const browser=await chromium.launch({channel:'chrome'})
  try {
    const page=await browser.newPage({viewport:{width:390,height:840}})
    page.setDefaultTimeout(12000)
    await page.goto(origin,{waitUntil:'networkidle'})
    for (const name of ['Rose Bouquet','Sunflower Bunch']) {
      await page.locator('article').filter({hasText:name}).getByRole('button',{name:'Add to Cart'}).click()
    }
    await page.locator('.floating-bag').click()
    await page.getByText('Estimated total').waitFor()
    assert.equal(await page.locator('.bag-totals strong').textContent(),'₹1,398')
    await page.getByPlaceholder('Coupon code').waitFor()
    await page.waitForTimeout(450)
    await page.screenshot({path:'.local/bag-estimate.png'})
    await page.getByRole('button',{name:'Checkout',exact:true}).click()
    await page.getByText('Your order',{exact:true}).waitFor()
    assert.deepEqual((await page.locator('.bag-line strong').allTextContents()).sort(),['₹649','₹749'])
    await page.getByRole('button',{name:'Retry checkout',exact:true}).click()
    await page.getByRole('button',{name:'Retry checkout',exact:true}).waitFor()
    assert.equal(await page.getByRole('button',{name:/Proceed to payment/}).count(),0)
    console.log('Estimated bag and checkout retry passed')
  }finally{
    await browser.close()
  }
}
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
    if(process.argv.includes('--browser')) await checkBag(origin)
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
