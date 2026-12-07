import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { boardShot } from './boards'
import { png, upload } from './content'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage, savedBasics } from './sponsor-pages'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test } from './support'

/*
 * T4 (boards ㉑ ㉑b ㉑e ㉑f ㉑g, taker canvas v226): a Sponsor's site walked in the real app, no route mocked. The
 * Sponsor publishes its page, a product and two quizzes through the API; a taker passes one and writes about it, the
 * Sponsor answers. The taker comes to the site the way the boards draw (③'s "看全部" → ㉑b), goes through its tabs, and
 * leaves by 介绍's 发消息 to the conversation; another taker who never answered there sees ㉑g. The shots (`*-390.png`,
 * light and dark) are for the pull request's table; words and order are asserted in share/site/site.test.tsx.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The taker passes the one-question quiz of `livePublication` (Rye is right); returns the attempt. */
async function pass(request: APIRequestContext, token: string, publicationId: string): Promise<string> {
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const submitted = await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
    answers: questions.map((q) => ({ questionNo: q.no, selected: q.options.filter((o) => o.text === 'Rye')
      .map((o) => o.no) })) })
  expect(submitted.passed).toBe(true)
  return String(started.attemptId)
}

/**
 * The colours change with a transition (the buttons' `transition-all`) that starts a frame after the appearance
 * does: wait two frames, then for every animation to finish, so that a shot is never taken half-way.
 */
async function appearance(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await animationsSettled(page)
}

/** Both appearances of the page as it is now, after the transitions settle. */
async function shots(page: Page, board: string, file: string) {
  await appearance(page, 'light')
  await boardShot(page, `${board} (light)`, `${file}-390.png`, { fullPage: true })
  await appearance(page, 'dark')
  await boardShot(page, `${board} (dark)`, `${file}-dark-390.png`, { fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
}

test('boards ㉑ ㉑b ㉑e ㉑f: a taker comes from the result to the Sponsor\'s site and goes through it', async ({
  page, request }) => {
  test.setTimeout(420_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await savedBasics(request, sponsor.token, { displayName: '林', company: '云岭茶舍（样板）',
    intro: '我们在西双版纳的布朗山下做茶十二年，只收自家合作茶农的古树和台地鲜叶。', avatar: null })
  const handle = await publishedPage(request, sponsor.token, '山头的味道，寄到你手上。')
  const image = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [200, 170, 120]))
  for (const [name, price] of [['2024 春茶 · 古树普洱饼 357g', 168], ['品鉴杯 · 白瓷 2 只装', 39]] as const) {
    await run(request, sponsor.token, 'QB_PRODUCT_SAVE', { name, description: null, image, price, currency: 'JPY',
      shopUrl: 'https://example.com/shop/tea', listed: true })
  }
  // In Chinese: the feed lists only the languages the taker reads (Q59a).
  const leaf = await livePublication(request, sponsor, '一片叶子背后的山', {}, { language: 'zh' })
  const habits = await livePublication(request, sponsor, '饮茶习惯与选茶指南', {}, { language: 'zh' })
  const me = await taker(request, '林')
  await untilLive(request, me.token, leaf)
  await untilLive(request, me.token, habits)
  const attempt = await pass(request, me.token, leaf)
  const opened = await run(request, me.token, 'QB_CONVERSATION_OPEN', { publicationId: leaf, body: '周末营业吗？' })
  await run(request, sponsor.token, 'QB_CONVERSATION_SEND', { conversationId: opened.conversationId,
    body: '周末也营业，到店报领奖码就行。' })

  await signIn(page, '/taker/', me.email)
  // ③ → ㉑b: the result's "看全部" opens the Sponsor's publications.
  await page.goto(`/taker/result/${attempt}`)
  await page.getByTestId('result-more-all').click()
  await expect(page).toHaveURL(new RegExp(`/s/${handle}\\?tab=publications$`))
  const site = page.getByTestId('sponsor-page')
  await expect(site.getByTestId('page-lead')).toContainText('云岭茶舍（样板）')
  await expect(site.getByTestId('page-lead')).toContainText('山头的味道，寄到你手上。')
  // No bar and no ← (the requester, 2026-12-01): the first row is the page's own.
  await expect(page.getByTestId('header-back')).toHaveCount(0)
  await expect(site.getByTestId(/^site-tab-/)).toHaveText(['学历', '发布', '体系', '商品', '介绍'])
  // Every tab on the screen at 390 px, none scrolled off.
  const last = (await site.getByTestId('site-tab-about').boundingBox())!
  expect(last.x + last.width).toBeLessThanOrEqual(390)
  await expect(site.getByRole('tab')).toHaveText(['全部 2', '进行中 2', '没答过 1', '已结束 0'])
  const passed = site.getByTestId('site-publication').filter({ hasText: '一片叶子背后的山' })
  await expect(passed.getByTestId('site-publication-state')).toContainText('· 你合格')
  await expect(site.getByTestId('site-publication').filter({ hasText: '饮茶习惯与选茶指南' })).toBeVisible()
  await expectAccessible(page, 'app sponsor site ㉑b')
  await shots(page, '㉑b SponsorHistory', 'SponsorHistory')
  await site.getByTestId('site-filter-new').click()
  await expect(site.getByTestId('site-publication')).toHaveCount(1)
  await expect(page).toHaveURL(/filter=new$/)

  // ㉑ 学历: the numbers, the Sponsor's reply among the 往来, what is still going and not answered.
  await site.getByTestId('site-tab-record').click()
  for (const [key, label] of [['answered', '答过'], ['passed', '合格']]) {
    await expect(site.getByTestId(`site-record-${key}`)).toContainText('1')
    await expect(site.getByTestId(`site-record-${key}`)).toContainText(label)
  }
  await expect(site.getByTestId('site-event').first()).toContainText('云岭茶舍（样板）回复了你：周末也营业，到店报领奖码就行。')
  await expect(site.getByTestId('site-event').filter({ hasText: '「一片叶子背后的山」合格' })).toHaveAttribute('href',
    `/taker/result/${attempt}`)
  await expect(site.getByTestId('site-record-live-new')).toHaveText('还有 1 个进行中的没答过')
  await expectAccessible(page, 'app sponsor site ㉑')
  await shots(page, '㉑ SponsorPage', 'SponsorPage')

  // ㉑e 商品: two to a row, each to the Sponsor's shop.
  await site.getByTestId('site-tab-shop').click()
  await expect(site.getByTestId('site-shop-count')).toHaveText('2 件 · 点了去云岭茶舍（样板）的网店购买')
  const [first, second] = await site.getByTestId('site-product').all()
  expect((await first.boundingBox())!.y).toBeCloseTo((await second.boundingBox())!.y, 0)
  await expect(first.getByTestId('site-product-shop')).toHaveAttribute('href', 'https://example.com/shop/tea')
  await expectAccessible(page, 'app sponsor site ㉑e')
  await shots(page, '㉑e SponsorShop', 'SponsorShop')

  // ㉑f 介绍 → ㉒: the story, 发消息 to the conversation, the website as 网店.
  await site.getByTestId('site-tab-about').click()
  await expect(site.getByTestId('site-about-story')).toContainText('布朗山')
  await expect(site.getByTestId('site-about-website')).toContainText('example.com')
  // v230: 「联系」 with 发消息 as its only row (no 门店).
  await expect(site.getByRole('region', { name: '联系' }).getByRole('link')).toHaveCount(1)
  await expectAccessible(page, 'app sponsor site ㉑f')
  await shots(page, '㉑f SponsorAbout', 'SponsorAbout')
  await site.getByTestId('site-about-message').click()
  await expect(page).toHaveURL(new RegExp(`/conversations/${opened.conversationId}$`))
  await expect(page.getByText('周末也营业，到店报领奖码就行。')).toBeVisible()
})

test('board ㉑g: a taker who never answered there is told so and led to its publications', async ({
  page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await savedBasics(request, sponsor.token, { displayName: '林', company: '云岭茶舍（样板）', intro: '做茶十二年。',
    avatar: null })
  const handle = await publishedPage(request, sponsor.token, '山头的味道，寄到你手上。')
  const habits = await livePublication(request, sponsor, '饮茶习惯与选茶指南', {}, { language: 'zh' })
  const me = await taker(request, '周')
  await untilLive(request, me.token, habits)

  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/s/${handle}`)
  const site = page.getByTestId('sponsor-page')
  await expect(site.getByTestId('site-tab-record')).toHaveAttribute('aria-current', 'page')
  const none = site.getByTestId('site-record-new')
  await expect(none.getByRole('heading')).toHaveText('你还没在这里答过题')
  await expect(none).toContainText('答了云岭茶舍（样板）的知识问答，你在这里的成绩、学分、奖品和成就会记在这里。')
  await expectAccessible(page, 'app sponsor site ㉑g')
  await shots(page, '㉑g SponsorPageNew', 'SponsorPageNew')
  await site.getByTestId('site-record-new-action').click()
  await expect(page).toHaveURL(/\?tab=publications$/)
  await expect(site.getByTestId('site-publication').filter({ hasText: '饮茶习惯与选茶指南' })).toBeVisible()
})
