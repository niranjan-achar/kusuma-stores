const { chromium } = require('@playwright/test')
const fs = require('fs')
;(async () => {
  fs.mkdirSync('.local', { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (e) => console.log(e.message.slice(0, 400)))
    page.on('console', (e) => {
      if (e.type() === 'error') console.log(e.text().slice(0, 300))
    })
    for (const width of [320, 390, 600, 768, 848, 1440, 1920]) {
      await page.setViewportSize({ width, height: 840 })
      await page.goto(
        (process.env.KUSUMA_PORT ? 'http://localhost:' : 'http://127.0.0.1:') +
          Number(process.env.KUSUMA_PORT || 3100),
        { timeout: 120000 },
      )
      await page.waitForLoadState('networkidle')
      await page.evaluate(async () => {
        await document.fonts.ready
        for (const [selector, font] of [
          ['.hero h1', 'Lora Variable'],
          ['.hero p', 'DM Sans Variable'],
        ]) {
          if (
            !getComputedStyle(
              document.querySelector(selector),
            ).fontFamily.includes(font) ||
            !(await document.fonts.load('500 16px "' + font + '"', 'Kusuma'))
              .length
          )
            throw Error('Font did not load: ' + font)
        }
        // Scroll through the whole page to load lazy images without changing markup.
        for (
          let top = 0;
          top < document.body.scrollHeight;
          top += innerHeight
        ) {
          window.scrollTo({ top, behavior: 'instant' })
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          )
        }
      })
      await page.waitForLoadState('networkidle')
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: 'instant' }),
      )
      await page.evaluate(async () => {
        await Promise.all(
          [...document.images]
            .filter((i) => i.getClientRects().length)
            .map((i) => i.decode()),
        )
      })
      await page.waitForTimeout(850)
      console.log(
        width,
        await page.evaluate(() => [
          document.body.scrollWidth,
          document.body.scrollHeight,
          ...[...document.querySelectorAll('section')].map((s) => [
            s.className,
            Math.round(s.getBoundingClientRect().top),
          ]),
        ]),
      )
      if (
        await page.evaluate(() => document.body.scrollWidth > window.innerWidth)
      )
        throw Error('Horizontal overflow at ' + width)
      await page.screenshot({
        path: '.local/' + width + '.png',
        fullPage: true,
      })
    }
  } finally {
    await browser.close()
  }
})()
