const { chromium } = require('@playwright/test')
const assert = require('node:assert/strict')
const origin = 'http://127.0.0.1:3100'
process.loadEnvFile('.env.local')
assert.equal(process.env.LOCAL_DATABASE, '1')
assert(!process.env.DATABASE_URL)
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
    })
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => console.log(e.message.slice(0, 400)))
    page.on('response', async (r) => {
      if (r.url().includes('/api/'))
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
    await btn('Add to Cart').click()
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await btn('Open shopping bag, 1 item').click()
    await page.getByText('Total ₹778').waitFor()
    await btn('Increase').click()
    await page.getByText('Total ₹1,398', { exact: true }).waitFor()
    await btn('Checkout').click()
    await btn('Proceed to review').click()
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
    await page.screenshot({ path: '.local/delivery.png' })
    await btn('Proceed to review').click()
    await page.getByText(/Online payment is unavailable/).waitFor()
    await page.screenshot({ path: '.local/review.png' })
    await page.getByText(/Gift message — Happy birthday/).waitFor()
    await btn('Edit delivery details').click()
    assert.equal(
      await page.locator('dialog input[name=name]').inputValue(),
      'Test Customer',
    )
    await btn('Proceed to review').click()
    await btn('Close').click()
    await page.goto(origin + '/product/tulip', { waitUntil: 'networkidle' })
    assert(await page.getByRole('radio', { name: /Standard/ }).isChecked())
    await page.getByRole('radio', { name: /With gift wrap/ }).check()
    assert.equal(await page.locator('.detail h2').textContent(), '₹769')
    await btn('Add to Cart').click()
    await btn('Open shopping bag, 3 items').waitFor()
    assert.equal(
      await page.locator('dialog[open],.newsletter,.detail .save').count(),
      0,
    )
    await page.screenshot({ path: '.local/product-mobile.png', fullPage: true })
    await page.setViewportSize({ width: 1280, height: 850 })
    await page.screenshot({ path: '.local/product.png' })
    await btn('Open shopping bag, 3 items').click()
    await page.getByText(/With gift wrap ·/).waitFor()
    await btn('Close').click()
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
    await page.getByRole('dialog', { name: 'Wishlist' }).waitFor()
    await btn('Open shopping bag, 4 items').waitFor()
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
