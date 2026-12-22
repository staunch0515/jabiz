import { drawnLines, lineBreakProblemsOf } from './lineBreaks'
import { expect, test } from './support'

/*
 * Chinese and Japanese short lines break only between phrases (需求方 2026-12-19: 「わかりにく／い良い製品」「認定と証明
 * ／書」「招／く」「愿／意来店」, worst in /biz/'s use-case cards): the headings and card titles of the business site and of
 * the two apps' sign-in pages, at 360, 390 and 1280 px, measured as drawn (tests/lineBreaks.ts). Nothing is wider
 * than the page either.
 */

const BIZ_PAGES = ['', 'takers/', 'sponsors/', 'practices/', 'cases/', 'maps/', 'pricing/', 'partners/', 'contact/', 'compare/']
const BIZ_TITLES = 'h1, h2, h3, .h3, .h4, .btn span, .chip, .bul b, .lt, .jump, dt, .flab, .est, .certain b, .mx th'
const WIDTHS = [360, 390, 1280]

for (const [prefix, language] of [['zh/', 'zh'], ['ja/', 'ja'], ['', 'en']] as const) {
  test(`/biz/ titles in ${language} break only between phrases, and no page is wider than the window`, async ({ page }) => {
    test.setTimeout(240_000)
    const problems: string[] = []
    // Titles of more than one line were measured: the check looked at wrapped text, not only at one-line titles.
    let wrapped = 0
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const path of BIZ_PAGES) {
        await page.goto(`/biz/${prefix}${path}`)
        problems.push(...await lineBreakProblemsOf(page.locator(BIZ_TITLES), language, `${width} /biz/${prefix}${path}`, true))
        wrapped += (await drawnLines(page.locator(BIZ_TITLES))).filter((lines) => lines.breaks.length > 0).length
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (overflow > 0) problems.push(`${width} /biz/${prefix}${path}: ${overflow} px wider than the window`)
      }
    }
    expect(problems).toEqual([])
    expect(wrapped).toBeGreaterThan(10)
  })
}

// The two apps' pages before a session (the sign-in pages, help and the texts): their headings, titles, the entry
// column's sentence and points, buttons and tabs.
const APP_PAGES = ['/login', '/help', '/about', '/sponsor/login', '/sponsor/signup', '/sponsor/help']
const APP_TITLES = 'h1, h2, h3, [data-slot=card-title], [data-testid=empty-title], [data-slot=entry-intro-sentence], '
  + '[data-slot=entry-intro] li, [role=tab], button'

for (const [locale, language] of [['zh-CN', 'zh'], ['ja-JP', 'ja']] as const) {
  test.describe(`the apps in ${language}`, () => {
    test.use({ locale })
    test(`titles break only between phrases, and no page is wider than the window`, async ({ page }) => {
      test.setTimeout(240_000)
      const problems: string[] = []
      let wrapped = 0
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        for (const path of APP_PAGES) {
          await page.goto(path)
          await expect(page.locator('h1, h2').first()).toBeVisible()
          await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
          problems.push(...await lineBreakProblemsOf(page.locator(APP_TITLES), language, `${width} ${path}`))
          wrapped += (await drawnLines(page.locator(APP_TITLES))).filter((lines) => lines.breaks.length > 0).length
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          if (overflow > 0) problems.push(`${width} ${path}: ${overflow} px wider than the window`)
        }
      }
      expect(problems).toEqual([])
      expect(wrapped).toBeGreaterThan(0)
    })
  })
}
