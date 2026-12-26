import type { Page } from '@playwright/test'
import { expect, PASSWORD, prepareQuizbuks, run, signIn, takerWithPassword, test, tokenOf } from './support'
import { boardShot } from './boards'

/*
 * Taker canvas v290, board ⑦e (HeaderRules): one top bar on 首页, 记录 (已答 until Q127), 奖品, 通知, 学分, 技能, 成就, 设置 and 主页
 * (the result pages' is result-boards.spec.ts's): 54 px with its line, the avatar at the left, the page's name in the
 * middle (18 px bold, one line; the home alone has the mark and the product's name), the board's buttons at the
 * right. Where the scan button floats, the page's last row scrolls clear of it. Screenshots at 390 px in Chinese for
 * the pull request's table.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

/** The bar of the page: its height, the name in the middle, and nothing moved once the page has its data. */
async function bar(page: Page, name: string) {
  // ⑦e2 (v292): the avatar only on the four bottom pages; ← in its slot on the pages of the menu.
  const back = !['记录', '通知'].includes(name)
  const head = page.locator('[data-slot="x-head"]').first()
  await expect(head).toBeVisible()
  const title = head.getByTestId('head-title')
  await expect(title).toHaveText(name)
  await expect(title).toHaveCSS('font-size', '18px')
  await expect(title).toHaveCSS('font-weight', '700')
  await expect(head.getByTestId('head-mark')).toHaveCount(0)
  if (back) {
    await expect(head.getByTestId('head-back')).toHaveAccessibleName('返回')
    await expect(head.getByTestId('head-avatar')).toHaveCount(0)
  } else {
    await expect(head.getByTestId('head-avatar')).toHaveAccessibleName('我的（打开菜单）')
  }
  const box = (await head.locator(':scope > div').first().boundingBox())!
  expect(box.height, 'the bar is 53 px, 54 with its line').toBeCloseTo(53, 0)
  const at = (await title.boundingBox())!
  expect(Math.abs(at.x + at.width / 2 - 390 / 2), `${name} in the middle`).toBeLessThanOrEqual(1)
  // ⑦d: the bar is drawn from the first frame; the page's data arriving moves nothing of it.
  await page.waitForLoadState('networkidle')
  const after = (await title.boundingBox())!
  expect(after.y, 'the name did not move').toBeCloseTo(at.y, 0)
  return head
}

/**
 * The page's last row clears the floating scan button by 16 px at least once scrolled to its end (⑦e): the room
 * under the last row, to the document's end, is at least what the button takes from the screen's foot and 16 px.
 */
async function clearOfFab(page: Page) {
  const fab = page.getByTestId('page-fab')
  await expect(fab).toBeVisible()
  const button = (await fab.boundingBox())!
  const { room, needed } = await page.locator('main').evaluate((main, top) => {
    let bottom = 0
    for (const element of main.querySelectorAll('li, [data-slot="empty-state"], a, button, p')) {
      const rect = element.getBoundingClientRect()
      if (rect.height > 0) bottom = Math.max(bottom, rect.bottom + window.scrollY)
    }
    return { room: document.documentElement.scrollHeight - bottom, needed: window.innerHeight - top + 16 }
  }, button.y)
  expect(room, 'the last row scrolls up clear of the scan button, 16 px over it').toBeGreaterThanOrEqual(needed - 1)
}

test('⑦e the one top bar at 390 px, the drawer\'s tag, the notifications\' ···', async ({ page, request }) => {
  const email = await takerWithPassword(request, 'Board bars')
  // A taker past the welcome step (its profile complete), as the boards draw one.
  const app = await tokenOf(request, email, PASSWORD, 'app')
  await run(request, app, 'QB_PROFILE_SAVE', { displayName: '账号 B', countryCode: 'CN', preferredCurrency: 'JPY' })
  await signIn(page, '/taker/', email)
  await expect(page.getByTestId('home')).toBeVisible()

  // The home: the mark and 好好学习吧 in the middle, 筛选 alone at the right.
  const home = page.getByTestId('header')
  await expect(home.getByTestId('head-mark')).toBeVisible()
  await expect(home.getByTestId('feed-filters-open')).toBeVisible()
  await expect(home.getByTestId('header-my-sponsor')).toHaveCount(0)
  await clearOfFab(page)
  await boardShot(page, '① Feed (⑦e home bar)', 'Feed-390.png')

  await page.goto('/taker/history')
  const answered = await bar(page, '记录')
  await expect(answered.getByTestId('history-search-open')).toHaveAccessibleName('搜索记录')
  await expect(answered.getByTestId('history-tools').locator('a, button')).toHaveCount(1)
  await clearOfFab(page)
  await boardShot(page, '⑥ Answered', 'AnsweredB-390.png')

  await page.goto('/taker/history/prizes')
  const prizes = await bar(page, '奖品')
  // ⑨: 「搜索奖品」 at the right, the prizes' own search (opened here, not the answered list's).
  await expect(prizes.getByTestId('prizes-search-open')).toHaveAccessibleName('搜索奖品')
  await expect(prizes.getByTestId('history-tools').locator('a, button')).toHaveCount(1)
  await prizes.getByTestId('prizes-search-open').click()
  await expect(page).toHaveURL(/\/taker\/history\/prizes$/)
  await page.getByTestId('prizes-search').fill('没有这样的奖品')
  await page.getByTestId('prizes-search').press('Enter')
  await expect(page.getByTestId('prizes-empty')).toContainText('没有符合“没有这样的奖品”的奖品')
  await expect(page.getByTestId('prizes-clear-filters')).toHaveText('清除筛选')
  await boardShot(page, '⑨ Prizes · search, nothing found', 'PrizesSearchEmpty-390.png')
  await page.getByTestId('prizes-clear-filters').click()
  await prizes.getByTestId('prizes-search-open').click()
  await clearOfFab(page)
  await boardShot(page, '⑨ Prizes', 'Prizes-390.png')

  await page.goto('/taker/inbox')
  const inbox = await bar(page, '通知')
  await expect(inbox.getByTestId('inbox-read-all')).toHaveText('全部已读')
  const more = inbox.getByTestId('inbox-more')
  await expect(more).toHaveAccessibleName('更多：通知设置、搜索通知')
  await clearOfFab(page)
  await boardShot(page, '⑪ Inbox', 'Inbox-390.png')
  await more.click()
  await expect(page.getByTestId('inbox-settings-open')).toHaveText('通知设置')
  await expect(page.getByTestId('inbox-filter-open')).toHaveText('搜索通知')
  await boardShot(page, '⑪ Inbox · ··· open', 'InboxMore-390.png')
  await page.keyboard.press('Escape')

  for (const [path, name, board, file] of [
    ['/taker/wallet', '学分', '⑯b WalletEmpty', 'WalletEmpty-390.png'],
    ['/taker/maps', '技能', '⑱ Maps', 'Maps-390.png'],
    ['/taker/account/certificates', '成就', '⑲ Certificates', 'Certificates-390.png'],
    ['/taker/settings', '设置', '㉖+ SettingsNew', 'SettingsNew-390.png'],
  ] as const) {
    await page.goto(path)
    const head = await bar(page, name)
    // 学分, 技能, 成就 have nothing at the right.
    if (name === '学分' || name === '技能' || name === '成就') {
      await expect(head.locator('[data-head="top-home"] button:not([data-testid="head-back"]), [data-head="top-home"] a'))
        .toHaveCount(0)
    }
    await boardShot(page, board, file, { fullPage: true })
  }

  // ⑮e: the profile's bar is ⑦e2a's since v292 (v292-back.spec.ts).
  // ⑭: the drawer has two numbers at the top; a gear for 设置.
  await page.goto('/taker/history')
  await page.getByTestId('head-avatar').click()
  const drawer = page.getByTestId('drawer')
  await expect(drawer).toBeVisible()
  await expect(drawer.getByTestId('drawer-count-prizes')).toHaveCount(0)
  await expect(drawer.getByTestId('drawer-settings').locator('svg')).toHaveClass(/lucide-x-settings/)
  // The sheet slides in: shot once it stands still.
  await expect(drawer.getByTestId('drawer-name')).toBeVisible()
  await expect.poll(() => drawer.evaluate((sheet) => sheet.getAnimations({ subtree: true }).length)).toBe(0)
  await boardShot(page, '⑭ Drawer', 'Drawer-390.png')
})
