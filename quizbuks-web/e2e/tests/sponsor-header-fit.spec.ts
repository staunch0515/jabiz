import { boardShot } from './boards'
import { approvedSponsor } from './publishing'
import { expect, prepareQuizbuks, signIn, test } from './support'

/**
 * Board SAI-h (sponsor canvas, "页头在 1440 以下"): the Sponsor console's header is one line at every desktop width
 * and in every language, at the same height. From 1440 px the areas' full names, the Sponsor's name beside its avatar
 * and 「AI 咨询」 with its words where they fit; below, the short names (the phone's bottom menu's) and the avatar
 * with ▾ alone. Measured in CI's fonts: English at 1440 takes the short names rather than wrapping; Chinese and
 * Japanese keep everything at 1440 as before.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const FULL_ZH = ['首页', '知识问答', '发布', '技能与成就', '学者', '资金']
const SHORT_ZH = ['首页', '知识问答', '发布', '技能', '学者', '资金']

test('the header stays on one line at 1280 and 1440 in English, Chinese and Japanese', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await approvedSponsor(request, 'Imogen Wetherby-Castellanos')
  await signIn(page, '/sponsor/', sponsor.email)
  for (const language of ['en', 'zh', 'ja'] as const) {
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${sponsor.token}` },
      data: { locale: language } })
    expect(saved.ok(), await saved.text()).toBe(true)
    for (const width of [1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/sponsor/')
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
      await expect(page.getByTestId('today-status')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const header = page.getByTestId('shell-header')
      const where = `${language} ${width}`
      const fit = await header.getAttribute('data-fit')
      // One line: every area at the same height, nothing scrolled out of the row or the menu, the header 64 px + border.
      const lines = await page.getByTestId('shell-header-row').evaluate((row) => {
        const menu = row.querySelector('[data-header-fit="menu"]') as HTMLElement
        const tops = new Set([...menu.children].map((link) => Math.round(link.getBoundingClientRect().top)))
        return { tops: tops.size, rowOver: row.scrollWidth - row.clientWidth, menuOver: menu.scrollWidth - menu.clientWidth,
          height: Math.round(row.getBoundingClientRect().height) }
      })
      expect(lines, where).toEqual({ tops: 1, rowOver: 0, menuOver: 0, height: 64 })
      // Rule 1–3: what is spelled out follows the width.
      if (width < 1440) expect(fit, where).not.toBe('full')
      if (width >= 1440 && language !== 'en') expect(fit, where).toBe('full')
      const name = page.getByTestId('avatar-menu-name')
      if (fit === 'full') await expect(name, where).toBeVisible()
      else await expect(name, where).toBeHidden()
      await expect(page.getByTestId('avatar-menu-arrow'), where).toBeVisible()
      if (language === 'zh') {
        await expect(page.locator('[data-header-fit="menu"] a'), where)
          .toHaveText(fit === 'full' ? FULL_ZH : SHORT_ZH, { useInnerText: true })
      }
      // For the PR's board table (SAI-h): the header at each width and language.
      if (width !== 1600) await boardShot(page, `SAI-h ${language} ${width}`, `sai-h-${language}-${width}.png`)
      // Rule 5: 「AI 咨询」 keeps its words unless the row was measured `tight`.
      const words = page.getByTestId('consult-open-words')
      if (await page.getByTestId('consult-open').count()) {
        if (fit === 'tight') await expect(words, where).toBeHidden()
        else await expect(words, where).toBeVisible()
      }
    }
  }
})
