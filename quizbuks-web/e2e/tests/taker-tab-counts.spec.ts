import type { Page, Route } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, test } from './support'
import { takerInJapan } from './wallet'

/*
 * The tabs of "Answered" and "Messages" keep their labels where they are when the counts come (the requester,
 * 2026-12-20, the layout jump audit; platform 17zz65: a tab with a count keeps the count's place from the start). The
 * two counts are held back until the tabs have been measured, then answered with 120 ("99+", the widest), at the
 * phone's width and a wide window, in Japanese, the language with the longest label among these tabs.
 */

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** Holds the count's request until released, then answers it. */
function holdCount(page: Page, template: string, isCount: (body: Record<string, unknown>) => boolean,
  answer: Record<string, unknown>) {
  let release!: () => void
  const released = new Promise<void>((resolve) => { release = resolve })
  void page.route(`**/api/queries/${template}`, async (route: Route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>
    if (!isCount(body)) return route.fallback()
    await released
    await route.fulfill({ json: answer })
  })
  return release
}

/** Each tab's box and its words' box. */
const tabBoxes = (page: Page) => page.locator('nav[data-indicator="label"] li').evaluateAll((items) => items.map((li) => {
  const box = (element: Element | null) => {
    const r = element!.getBoundingClientRect()
    return { x: Math.round(r.x * 10) / 10, width: Math.round(r.width * 10) / 10 }
  }
  return { tab: box(li), words: box(li.querySelector('[data-slot="page-tab-label"]')) }
}))

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`the tabs' labels stay put when the counts come, ${viewport.width} px`, async ({ page, request }) => {
    await page.setViewportSize(viewport)
    // Chosen before signing in, so it is saved to the account (D99).
    await page.addInitScript(() => {
      window.localStorage.setItem('jabiz.language', 'ja')
      window.localStorage.setItem('jabiz.language.source', 'choice')
    })
    const me = await takerInJapan(request, 'TabCounts')
    await signIn(page, '/taker/', me.email)
    for (const [path, tab] of [['/taker/history', 'page-tab-prizes'], ['/taker/inbox', 'page-tab-conversations']] as const) {
      await page.unroute('**/api/queries/qb.app.prizes')
      await page.unroute('**/api/queries/qb.app.conversations-unread')
      const releasePrizes = holdCount(page, 'qb.app.prizes', (body) => body.count === true, { items: [], total: 120 })
      const releaseConversations = holdCount(page, 'qb.app.conversations-unread', () => true, { items: [{ unread: 120 }] })
      await page.goto(path)
      await expect(page.getByTestId(tab)).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
      await expect(page.getByTestId(tab)).not.toContainText(/\d/, { useInnerText: true })
      const before = await tabBoxes(page)
      releasePrizes()
      releaseConversations()
      await expect(page.getByTestId(tab)).toContainText('99+', { useInnerText: true })
      expect(await tabBoxes(page), `${path}: the tabs when the count came`).toEqual(before)
    }
  })
}
