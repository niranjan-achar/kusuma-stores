const { chromium } = require('@playwright/test')
const assert = require('node:assert/strict')
const origin =
  (process.env.KUSUMA_PORT ? 'http://localhost:' : 'http://127.0.0.1:') +
  Number(process.env.KUSUMA_PORT || 3100)
process.loadEnvFile('.env.local')
assert.equal(process.env.LOCAL_DATABASE, '1')
assert(!process.env.DATABASE_URL)
assert(!process.env.POSTGRES_URL && !process.env.SUPABASE_DB_URL)
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
      reducedMotion: 'no-preference',
    })
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => console.log(e.message.slice(0, 400)))
    page.on('response', async (r) => {
      if (r.url().startsWith(origin + '/api/'))
        console.log(
          r.url(),
          r.status(),
          r.ok() ? '' : (await r.text()).slice(0, 130),
        )
    })
    const btn = (name) =>
      page.getByRole('button', { name, exact: true }).first()
    const api = async (action, body = {}) =>
      page.request.post(origin + '/api/' + action, {
        headers: { Origin: origin },
        data: body,
      })
    assert.equal((await api('dashboard')).status(), 401)
    assert.equal((await api('checkout')).status(), 400)
    await page.goto(origin, { waitUntil: 'networkidle' })
    const counts = page.locator('.product-count')
    assert.equal(await counts.count(), 0)
    await btn('Add to Cart').click()
    const toast = page.getByText('Added to cart', { exact: true })
    await toast.waitFor()
    async function assertCenteredToast() {
      await page.waitForTimeout(370)
      const box = await toast.boundingBox()
      const screen = page.viewportSize()
      assert(
        box &&
          Math.abs(box.x + box.width / 2 - screen.width / 2) < 2 &&
          Math.abs(box.y + box.height / 2 - screen.height / 2) < 2,
      )
      assert.equal(
        await toast.evaluate((el) => getComputedStyle(el).backgroundColor),
        'rgb(25, 96, 59)',
      )
    }
    await assertCenteredToast()
    assert.equal(await counts.count(), 1)
    assert.match(
      await counts.textContent(),
      /^1 in bag for Pink Tulip Bouquet$/,
    )
    await page.screenshot({ path: '.local/cart-added.png' })
    await toast.waitFor({ state: 'hidden', timeout: 3200 })
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await btn('Open shopping bag, 1 item').click()
    await page.locator('.bag-totals h3 strong').getByText('₹778').waitFor()
    assert.equal(await page.locator('.phone-check').count(), 0)
    await page.screenshot({ path: '.local/bag.png' })
    await page.getByPlaceholder('Coupon code').fill('INVALID-UI-TEST')
    await btn('Apply').click()
    await page.getByText(/coupon is invalid/i).waitFor()
    await btn('Remove INVALID-UI-TEST').click()
    await btn('Increase').click()
    await page.locator('.bag-totals h3 strong').getByText('₹1,398').waitFor()
    assert.match(await counts.textContent(), /^2 in bag/)
    await btn('Close').click()
    await page.setViewportSize({ width: 360, height: 780 })
    await page
      .locator('article')
      .first()
      .evaluate((el) =>
        el.scrollIntoView({ block: 'start', behavior: 'instant' }),
      )
    await page.screenshot({ path: '.local/product-count.png' })
    await btn('Open shopping bag, 2 items').click()
    await btn('Checkout').click()
    await page.locator('.bag-line strong').getByText('₹1,398').waitFor()
    await page.getByText('Delivery within India').waitFor()
    assert((await page.locator('dialog input:invalid').count()) > 0)
    await page.setViewportSize({ width: 390, height: 844 })
    for (const [name, value] of Object.entries({
      name: 'Test Customer',
      phone: '9000000000',
      street: 'Test Street',
      city: 'Udupi',
      state: 'Karnataka',
      pin: '576101',
      email: 'test@example.com',
      gift: 'Happy birthday!',
    })) {
      await page.locator('dialog [name=' + name + ']').fill(value)
    }
    await page.locator('dialog').evaluate((el) => (el.scrollTop = 0))
    await page.screenshot({ path: '.local/delivery.png' })
    const pay = page.getByRole('button', { name: /Proceed to payment/ })
    if (
      process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') &&
      process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_WEBHOOK_SECRET
    ) {
      await btn('Generate OTP').waitFor()
      assert.match(
        await page.locator('.phone-check').textContent(),
        /\+91 9000000000/,
      )
      await pay.scrollIntoViewIfNeeded()
    } else await btn('Retry checkout').waitFor()
    await page.screenshot({ path: '.local/review.png' })
    await btn('Edit bag').click()
    await btn('Checkout').click()
    assert.equal(
      await page.locator('dialog textarea[name=gift]').inputValue(),
      'Happy birthday!',
    )
    assert.equal(
      await page.locator('dialog input[name=name]').inputValue(),
      'Test Customer',
    )
    if (await page.getByText(/Razorpay test mode/).isVisible()) {
      // Browser-only receipt rendering check. Never start a gateway order or load its SDK.
      const receipt = {
        id: '00000000-0000-4000-8000-000000000001',
        provider: 'order_uiTest',
        key: 'rzp_test_ui',
        amount: 139800,
      }
      await page.route(origin + '/api/checkout', (route) =>
        route.fulfill({ json: receipt }),
      )
      await page.route(origin + '/api/verify', (route) =>
        route.fulfill({ json: { ok: true } }),
      )
      await page.evaluate(() => {
        window.Razorpay = class {
          constructor(options) {
            this.options = options
          }
          open() {
            this.options.handler({ razorpay_payment_id: 'pay_uiTest' })
          }
        }
      })
      await pay.click()
      await page.getByText('Test order confirmed!', { exact: true }).waitFor()
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('.celebrate i')].some(
            (petal) =>
              Number(getComputedStyle(petal).opacity) > 0.5 &&
              petal.getBoundingClientRect().width > 5 &&
              petal.getBoundingClientRect().left > innerWidth / 2 + 54,
          ),
        undefined,
        { timeout: 3000 },
      )
      await page.waitForTimeout(105)
      await page.screenshot({ path: '.local/receipt-ui-test.png' })
      await btn('Continue shopping').click()
      assert.equal(await page.locator('.floating-bag').count(), 0)
      assert.equal(await counts.count(), 0)
      await page.unroute(origin + '/api/checkout')
      await page.unroute(origin + '/api/verify')
      await btn('Add to Cart').click()
      await btn('Add to Cart').click()
    } else await btn('Close').click()
    await page.goto(origin + '/product/tulip', { waitUntil: 'networkidle' })
    assert(await page.getByRole('radio', { name: /Standard/ }).isChecked())
    await page.getByRole('radio', { name: /With gift wrap/ }).check()
    assert.equal(await page.locator('.detail h2').textContent(), '₹769')
    await btn('Add to Cart').click()
    await btn('Open shopping bag, 3 items').waitFor()
    assert.match(
      await counts.textContent(),
      /^3 in bag for Pink Tulip Bouquet$/,
    )
    assert.equal(
      await page.locator('dialog[open],.newsletter,.detail .save').count(),
      0,
    )
    await page.screenshot({ path: '.local/product-mobile.png', fullPage: true })
    await page.setViewportSize({ width: 1280, height: 850 })
    await page.screenshot({ path: '.local/product.png' })
    await btn('Open shopping bag, 3 items').click()
    await page.getByText(/With gift wrap ·/).waitFor()
    await btn('Remove').click()
    assert.match(await counts.textContent(), /^1 in bag/)
    await btn('Remove').click()
    assert.equal(await counts.count(), 0)
    await btn('Close').click()
    await btn('Add to Cart').click()
    await btn('Add to Cart').click()
    await btn('Add to Cart').click()
    await page.goto(origin + '/shop?category=Keychains', {
      waitUntil: 'networkidle',
    })
    assert.equal(await page.locator('article').count(), 1)
    await btn('Save to wishlist').click()
    await page.getByText('Flower Keychain').first().click()
    await btn('View image 2').click()
    assert(
      (await page.locator('.main-photo').getAttribute('src')).includes(
        'key-detail',
      ),
    )
    await btn('Wishlist').click()
    await page.locator('dialog article').waitFor()
    await page.locator('dialog article button.pill').click()
    await assertCenteredToast()
    await page.getByRole('dialog', { name: 'Wishlist' }).waitFor()
    await btn('Open shopping bag, 4 items').waitFor()
    if (process.env.KUSUMA_STOREFRONT_ONLY === '1') {
      console.log('Storefront checks passed')
      return
    }
    await page.goto(origin + '/admin', { waitUntil: 'networkidle' })
    await page.fill('[name=password]', process.env.ADMIN_PASSWORD)
    await btn('Sign in').click()
    await btn('Products').waitFor()
    await page.waitForLoadState('networkidle')
    await page.locator('.inventory-table tbody tr').first().waitFor()
    await page.screenshot({ path: '.local/overview.png', fullPage: true })
    await page.getByText('Catalogue', { exact: true }).click()
    assert.equal(await btn('Products').isVisible(), false)
    await page.getByText('Catalogue', { exact: true }).click()
    await btn('Products').click()
    await page.locator('.product-grid img').first().waitFor()
    await page.screenshot({ path: '.local/products.png', fullPage: true })
    await page.getByRole('button', { name: /Pink Tulip/ }).click()
    await page.locator('input[type=number]').first().waitFor()
    await page.screenshot({ path: '.local/admin.png', fullPage: true })
    await btn('All products').click()
    await btn('Homepage').click()
    await page.locator('.art-grid').scrollIntoViewIfNeeded()
    await page.screenshot({ path: '.local/upload.png' })
    const picker = page.waitForEvent('filechooser')
    await page.locator('.art-grid .upload-button').first().click()
    const chooser = await picker
    const upload = page.waitForResponse(
      (r) => r.url() === origin + '/api/upload',
    )
    await chooser.setFiles('public/art/daisy.webp')
    const response = await upload
    assert(response.ok())
    const { url } = await response.json()
    assert(url.startsWith('/media/'))
    await page.getByText('Uploaded. Save to publish.').waitFor()
    assert((await page.request.get(origin + url)).ok())
    page.once('dialog', (d) => d.accept())
    await btn('Reload').click()
    await page.getByText('Updated successfully.').waitFor()
    assert((await api('media', { remove: url.split('/').pop() })).ok())
    assert.equal((await page.request.get(origin + url)).status(), 404)
    await page.setViewportSize({ width: 360, height: 800 })
    await page.locator('.admin-menu').click()
    await btn('Products').click()
    await page.screenshot({ path: '.local/admin-mobile.png', fullPage: true })
    await page.locator('.admin-menu').click()
    await page
      .locator('#admin-links')
      .getByText('Overview', { exact: true })
      .click()
    assert(await page.evaluate(() => document.body.scrollWidth === innerWidth))
    assert(
      await page
        .locator('.table-scroll')
        .evaluate((el) => el.scrollWidth === el.clientWidth),
    )
    await page.screenshot({
      path: '.local/overview-mobile.png',
      fullPage: true,
    })
    const result = await api('dashboard')
    assert(result.ok())
    const d = await result.json()
    assert.equal(
      (
        await api('save', { version: d.version - 1, content: d.content })
      ).status(),
      400,
    )
    await btn('Sign out').click()
    await btn('Sign in').waitFor()
    assert.equal((await api('dashboard')).status(), 401)
    console.log('Browser checks passed')
  } finally {
    await browser.close()
  }
})()
