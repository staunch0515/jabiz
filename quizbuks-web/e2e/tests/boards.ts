import type { Page } from '@playwright/test'
import { setDark, test } from './support'

/*
 * The boards' screenshots (`*-390.png`) the specs keep for a pull request's table: the CI workflow uploads them from
 * the test's output, passing or not.
 */

/** Two frames: what a resize changes is laid out and painted before the screenshot. */
async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}

/**
 * Keeps a screenshot of what the page shows now under the board's name, and attaches it to the report.
 *
 * `fullPage` draws the whole page as one tall screen: the viewport is made as tall as the document, so that the bars
 * fixed to the bottom of the screen (the result's buttons, the bottom menu) sit at the bottom of the picture, as the
 * board draws them. Playwright's own `fullPage` keeps them where the first screen has them, over the middle of a long
 * page (Q121c: they hid the result's "N more going" rows). The viewport is put back afterwards. A light page is kept
 * in the dark appearance as well (`<name>-dark-390.png`).
 */
export async function boardShot(page: Page, name: string, file: string, { fullPage = false } = {}) {
  const path = test.info().outputPath(file)
  const viewport = page.viewportSize()
  let darkPath: string | null = null
  try {
    if (fullPage && viewport) {
      // Again until it holds: a taller screen can lay the page out taller (what is sized by the screen grows with it).
      for (let tries = 0; tries < 3; tries++) {
        const height = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight))
        if (height <= (page.viewportSize()?.height ?? 0)) break
        await page.setViewportSize({ width: viewport.width, height })
        await settle(page)
      }
    }
    await page.screenshot({ path })
    // The dark appearance too (P21 walk 2: the tables need both), unless the page is already dark (a dark run's own).
    if (!await page.evaluate(() => document.documentElement.classList.contains('dark'))) {
      await setDark(page, true)
      await settle(page)
      darkPath = test.info().outputPath(file.replace(/(-\d+)?\.png$/, (end) => `-dark${end}`))
      await page.screenshot({ path: darkPath })
      await setDark(page, false)
      await settle(page)
    }
  } finally {
    if (viewport && fullPage) {
      await page.setViewportSize(viewport)
      await settle(page)
    }
  }
  await test.info().attach(name, { path, contentType: 'image/png' })
  if (darkPath) await test.info().attach(`${name} (dark)`, { path: darkPath, contentType: 'image/png' })
}
