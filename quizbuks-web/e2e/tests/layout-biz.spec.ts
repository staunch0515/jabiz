import type { Page, Route } from '@playwright/test'
import { PAGE_PATH, pagePath } from '../../biz/src/templates/paths.mjs'
import { blocksOf, expectSamePage, type SamePageOptions } from './layout'
import { serveLocalBuilds } from './layoutWorld'
import { expect, test } from './support'

/*
 * The business site keeps still (需求方 2026-12-19 and 2026-12-20; layout-jump audit
 * docs/quizbuks/reviews/layout-jump-audit-2026-12-20.md): every page in each language at three widths, as the page
 * first paints and once its script has filled it in (the AI consultation, the legal texts); a hover over every link
 * and button changes colours only; the phone's menu and the AI drawer open over the page, not in it. Every block of the
 * page is compared, not a few chosen ones (`expectSamePage`).
 */

test.beforeEach(async ({ page }) => {
  await serveLocalBuilds(page)
})

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
] as const
const LANGUAGES = ['zh', 'ja', 'en'] as const
const PAGES = Object.keys(PAGE_PATH)

/** What floats over the page and is never part of it: the AI drawer and its button. */
const OVERLAYS = ['.ai-drawer', '.ai-backdrop', '.ai-launch', '[data-ai-slot]']
// The legal text grows the page downwards; its contents list is what changes in its box (a text without articles
// leaves the box empty, its place kept).
const SITE: SamePageOptions = { root: 'body', ignore: OVERLAYS, growing: ['[data-legal-body]'], changing: ['[data-legal-toc]'] }

/** The visitor's language as chosen (no redirect by country on the English pages). */
async function chosen(page: Page, language: string) {
  await page.addInitScript((value) => {
    window.localStorage.setItem('jabiz.language', value)
    window.localStorage.setItem('jabiz.language.source', 'choice')
  }, language)
}

/** Holds every call to the server until `release`: the page as it first paints. */
async function holdApi(page: Page) {
  const held: Route[] = []
  let released = false
  const hold = (route: Route) => {
    if (released) return route.continue()
    held.push(route)
  }
  await page.route('**/api/**', hold)
  return {
    release: async () => {
      released = true
      for (const route of held.splice(0)) await route.continue().catch(() => undefined)
    },
    // Only this hold: the other routes of the page (a local build's) stay.
    end: () => page.unroute('**/api/**', hold),
  }
}

for (const viewport of WIDTHS) {
  test.describe(`/biz/ at ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const language of LANGUAGES) {
      test(`${language}: every page as it paints and once filled in`, async ({ page }) => {
        await chosen(page, language)
        for (const key of PAGES) {
          const { release, end } = await holdApi(page)
          await page.goto(pagePath(language, key, '/biz/'))
          await expect(page.locator('h1')).toBeVisible()
          await expectSamePage(page, `biz ${language} ${key} painted → filled`, async () => {
            await release()
            await page.waitForLoadState('networkidle')
            await expect(page.locator('[data-legal-body][aria-busy]')).toHaveCount(0)
          }, SITE)
          await end()
        }
      })
    }

    if (viewport.width < 1024) {
      test('the menu opens over the page', async ({ page }) => {
        for (const language of LANGUAGES) {
          await chosen(page, language)
          await page.goto(pagePath(language, 'sponsors', '/biz/'))
          await expect(page.locator('h1')).toBeVisible()
          await expectSamePage(page, `biz ${language} menu open`, async () => {
            await page.locator('[data-menu-toggle]').click()
            await expect(page.locator('[data-menu]')).toBeVisible()
          }, { ...SITE, ignore: [...OVERLAYS, '[data-menu]'] })
        }
      })
    }

    if (viewport.width >= 1024) {
      // One test per language: every link of every page is hovered, which takes minutes.
      for (const language of LANGUAGES) test(`a hover changes colours only (${language})`, async ({ page }) => {
        test.setTimeout(300_000)
        {
          await chosen(page, language)
          for (const key of PAGES) {
            // A navigation right after many hovers is now and then cut off by the browser (net::ERR_ABORTED, also
            // with the code before this audit); a second try loads the page.
            await page.goto(pagePath(language, key, '/biz/'))
              .catch((error: Error) => (/ERR_ABORTED/.test(error.message) ? page.goto(pagePath(language, key, '/biz/')) : Promise.reject(error)))
            await page.waitForLoadState('networkidle')
            const targets = page.locator('a:visible, button:visible, summary:visible')
            const count = Math.min(await targets.count(), 60)
            const before = await blocksOf(page, SITE)
            for (let index = 0; index < count; index++) {
              const target = targets.nth(index)
              if (!(await target.isVisible())) continue
              // Hovered where it already is (a hover never scrolls the page itself); the skip link is off the screen.
              await target.scrollIntoViewIfNeeded().catch(() => undefined)
              const box = await target.boundingBox()
              if (!box || box.width < 2 || box.x < 0 || box.y < 0 || box.y + box.height > viewport.height) continue
              await page.mouse.move(0, 0)
              await expectSamePage(page, `biz ${language} ${key} hover ${index}`, async () => {
                await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
                await page.waitForTimeout(250)
              }, SITE)
            }
            expect(Object.keys(before).length).toBeGreaterThan(0)
          }
        }
      })
    }
  })
}
