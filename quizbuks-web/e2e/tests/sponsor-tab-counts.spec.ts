import type { Page, Route } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, test } from './support'
import { approvedSponsor } from './wallet'

/*
 * The tabs of the Takers area keep their names where they are when what waits on them is counted (the requester,
 * 2026-12-20, the layout jump audit; the same rule as the platform's PageTabs, 17zz65): the counts of the prize
 * claims, the unread conversations and the unread announcements are held back until the tabs have been measured,
 * then answered (120 for the first two: "99+", the widest), at the phone's width and a wide window, in Japanese.
 */

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** Holds the requests of a template that `held` picks until released, then answers them (or lets them through). */
function hold(page: Page, template: string, held: (body: Record<string, unknown>) => boolean,
  answer?: Record<string, unknown>) {
  let release!: () => void
  const released = new Promise<void>((resolve) => { release = resolve })
  void page.route(`**/api/queries/${template}`, async (route: Route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>
    if (!held(body)) return route.fallback()
    await released
    return answer ? route.fulfill({ json: answer }) : route.fallback()
  })
  return release
}

const TEMPLATES = ['qb.sponsor.prize-queue-counts', 'qb.sponsor.conversations-unread', 'qb.sponsor.inbox']

/** Each tab's box and its link's box. */
const tabBoxes = (page: Page) => page.locator('nav:has([data-testid="page-tab-prizes"]) li').evaluateAll((items) =>
  items.map((li) => {
    const box = (element: Element | null) => {
      const r = element!.getBoundingClientRect()
      return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, width: Math.round(r.width * 10) / 10 }
    }
    return { tab: box(li), link: box(li.querySelector('a')) }
  }))

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`the Learners area's tabs stay put when the counts come, ${viewport.width} px`, async ({ page, request }) => {
    await page.setViewportSize(viewport)
    // Chosen before signing in, so it is saved to the account (D99).
    await page.addInitScript(() => {
      window.localStorage.setItem('jabiz.language', 'ja')
      window.localStorage.setItem('jabiz.language.source', 'choice')
    })
    const sponsor = await approvedSponsor(request)
    await signIn(page, '/sponsor/', sponsor.email)
    for (const template of TEMPLATES) await page.unroute(`**/api/queries/${template}`)
    const releases = [
      hold(page, TEMPLATES[0], () => true, { items: [{ waiting: 120, store: 120, cash: 0, digital: 0, disputes: 0 }] }),
      hold(page, TEMPLATES[1], () => true, { items: [{ unread: 120 }] }),
      hold(page, TEMPLATES[2], (body) => (body.params as Record<string, unknown> | undefined)?.unread === true),
    ]
    await page.goto('/sponsor/scholars/prizes')
    await expect(page.getByTestId('page-tab-prizes')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    await expect(page.getByTestId('page-tab-badge-prizes')).toHaveCount(0)
    const before = await tabBoxes(page)
    for (const release of releases) release()
    await expect(page.getByTestId('page-tab-badge-prizes')).toHaveText('99+')
    await expect(page.getByTestId('page-tab-badge-conversations')).toHaveText('99+')
    expect(await tabBoxes(page), 'the tabs when the counts came').toEqual(before)
  })
}
