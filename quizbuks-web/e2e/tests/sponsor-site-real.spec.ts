import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { boardShot } from './boards'
import { reviewerFor } from './operators'
import { operatorTree } from './tree'
import { png, query, upload } from './content'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage, savedBasics } from './sponsor-pages'
import { expect, expectAccessible, linkIn, mailTo, prepareQuizbuks, run, signIn, test, unique } from './support'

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

const zh = (text: string) => ({ zh: text })

/** A graph of the Sponsor's, put in effect as the editor does: saved, submitted, approved by its operator. */
async function inEffect(request: APIRequestContext, token: string, name: string, kind: 'TIERS' | 'KNOWLEDGE',
  nodes: object[]): Promise<{ treeId: string; nodeIds: Record<string, string> }> {
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: zh(name) })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: zh(name), kind, nodes })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: `${name} is in effect`, timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), nodeIds: saved.nodeIds as Record<string, string> }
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
  // ㉑f: the company verified by its mail domain (F-M3), approved by the Sponsor's operator: 已实名认证 · <域名>.
  const domain = `${unique('yunling-').toLowerCase().replace(/[^a-z0-9-]/g, '')}.example`
  await run(request, sponsor.token, 'QB_SPONSOR_VERIFICATION_SUBMIT', { companyName: '云岭茶舍', domain,
    confirmAddress: `info@${domain}` })
  const confirmMail = await mailTo(request, `info@${domain}`, /./)
  await run(request, sponsor.token, 'QB_SPONSOR_VERIFICATION_CONFIRM', {
    token: linkIn(confirmMail.text, '/company/verification/confirm').searchParams.get('token') })
  const verifier = await reviewerFor(request, sponsor.token)
  const [verification] = await query(request, verifier, 'qb.admin.sponsor-verifications', { domain })
  await run(request, verifier, 'APPROVAL_DECIDE', { requestId: verification.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await query(request, verifier, 'qb.admin.sponsor-verifications', { domain }))[0]
    ?.status, { message: 'the company is verified', timeout: 30_000 }).toBe('APPROVED')
  const image = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [200, 170, 120]))
  for (const [name, price] of [['2024 春茶 · 古树普洱饼 357g', 168], ['品鉴杯 · 白瓷 2 只装', 39]] as const) {
    await run(request, sponsor.token, 'QB_PRODUCT_SAVE', { name, description: null, image, price, currency: 'JPY',
      shopUrl: 'https://example.com/shop/tea', listed: true })
  }
  // In Chinese: the feed lists only the languages the taker reads (Q59a).
  const leaf = await livePublication(request, sponsor, '一片叶子背后的山', {}, { language: 'zh' })
  const habits = await livePublication(request, sponsor, '饮茶习惯与选茶指南', {}, { language: 'zh' })
  // ㉑d: two achievements by the answers here (one the taker gets by passing once, one 20 answers away), a tier ladder
  // that asks for them, and a small knowledge map.
  const regular = await run(request, sponsor.token, 'QB_ACHIEVEMENT_SAVE', { name: zh('常客'),
    description: zh('在云岭茶舍答完一次'), recordRule: { finished: 1 } })
  const old = await run(request, sponsor.token, 'QB_ACHIEVEMENT_SAVE', { name: zh('老茶客'),
    description: zh('在云岭茶舍答完 20 次'), recordRule: { finished: 20 } })
  const ladder = await inEffect(request, sponsor.token, '茶客层级', 'TIERS', [
    { key: 'basic', name: zh('初级茶客'), description: zh('知道普洱、滇红是怎么来的。'),
      condition: { op: 'ALL', items: [{ achievement: regular.achievementId }] } },
    { key: 'middle', name: zh('中级茶客'), description: zh('分得清古树与台地、生茶与熟茶。'),
      condition: { op: 'ALL', items: [{ node: 'basic' }, { achievement: old.achievementId }] } },
    { key: 'high', name: zh('高级茶客'), description: zh('能说出山头、年份和仓储的门道。'),
      condition: { op: 'ALL', items: [{ node: 'middle', beforeAnswer: true }, { passed: true }] } },
  ])
  await inEffect(request, sponsor.token, '茶山', 'KNOWLEDGE', [
    { key: 'gt', name: zh('古树茶'), condition: { op: 'ALL', items: [{ passed: true }] } },
    { key: 'tr', name: zh('土壤'), condition: { op: 'ALL', items: [{ passed: true }] } },
    { key: 'hb', name: zh('海拔与气候'), condition: { op: 'ALL', items: [{ node: 'gt', beforeAnswer: true }, { passed: true }] } },
    { key: 'cz', name: zh('采摘季节'), condition: { op: 'ALL', items: [{ node: 'hb' }, { passed: true }] } },
    { key: 'nf', name: zh('茶农的一天'), condition: { op: 'ALL', items: [{ node: 'tr', beforeAnswer: true }, { passed: true }] } },
  ])
  // A quiz for 中级茶客 and up (高级's, which wants 中级 lit before answering): the taker below sees only how many are
  // going and the highest reward.
  await livePublication(request, sponsor, '高级茶客品鉴', { treeId: ladder.treeId, treeNodeId: ladder.nodeIds.high },
    { language: 'zh' })
  const me = await taker(request, '林')
  await untilLive(request, me.token, leaf)
  await untilLive(request, me.token, habits)
  const attempt = await pass(request, me.token, leaf)
  const opened = await run(request, me.token, 'QB_CONVERSATION_OPEN', { publicationId: leaf, body: '周末营业吗？' })
  await run(request, sponsor.token, 'QB_CONVERSATION_SEND', { conversationId: opened.conversationId,
    body: '周末也营业，到店报领奖码就行。' })

  // The pass gives 常客 by the minute's job (qb.achievement-records), and that lights 初级茶客.
  await expect.poll(async () => {
    const maps = await query(request, me.token, 'qb.app.trees', { handle })
    return Number(maps.find((map) => map.kind === 'TIERS')?.litNodes ?? 0)
  }, { message: '初级茶客 is lit', timeout: 180_000, intervals: [5_000] }).toBe(1)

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
  await expect(site.getByTestId(/^site-tab-/)).toHaveText(['学历', '发布', '贡献', '体系', '商品', '介绍'])
  // Every tab on the screen at 390 px, none scrolled off.
  const last = (await site.getByTestId('site-tab-about').boundingBox())!
  expect(last.x + last.width).toBeLessThanOrEqual(390)
  await expect(site.getByRole('tab')).toHaveText(['全部 2', '进行中 2', '视频', '没答过 1', '已结束'])  // ⑦c rule 3: no 0 (Q127: the videos' filter)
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
  // Newest first: the achievement the pass gave came after the Sponsor's reply.
  await expect(site.getByTestId('site-event').first()).toContainText('获得成就「常客」')
  await expect(site.getByTestId('site-event').filter({ hasText: '云岭茶舍（样板）回复了你：周末也营业，到店报领奖码就行。' }))
    .toHaveCount(1)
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

  // ㉑c 贡献: every taker's answers here, the month's bars, the publication answered most.
  await site.getByTestId('site-tab-contrib').click()
  await expect(site.getByTestId('site-contrib-attempts')).toContainText('1')
  await expect(site.getByTestId('site-contrib-passes')).toContainText('1')
  await expect(site.getByTestId('site-contrib-bar')).toHaveCount(12)
  await expect(site.getByTestId('site-contrib-publication').first()).toContainText('一片叶子背后的山')
  await expect(site.getByTestId('site-contrib-all')).toHaveAttribute('href', `/taker/s/${handle}?tab=publications`)
  await expectAccessible(page, 'app sponsor site ㉑c')
  await shots(page, '㉑c SponsorContrib', 'SponsorContrib')

  // ㉑d 体系: the ladder (初级 lit by the achievement the pass gave), the knowledge map, the achievements.
  await site.getByTestId('site-tab-system').click()
  const tiers = site.getByTestId('site-system-tier')
  await expect(tiers).toHaveCount(3)
  await expect(tiers.first()).toHaveAttribute('data-state', 'lit')
  await expect(site.getByTestId('site-system-current')).toContainText('你现在是初级茶客')
  await expect(tiers.nth(1)).toHaveAttribute('data-state', 'missing')
  await expect(tiers.nth(1).getByTestId('glyph-missing')).toHaveText('1')
  await expect(tiers.nth(1).getByTestId('site-system-tier-exclusive'))
    .toHaveText(/^中级茶客专享\s1\s个进行中，最高值\s[\d,]+\s学分。成为中级茶客后才能看到、才能答。$/)
  // 高级: the level before is not lit, so the lock; nothing wants it lit yet.
  await expect(tiers.nth(2)).toHaveAttribute('data-state', 'locked')
  await expect(tiers.nth(2).getByTestId('site-system-tier-exclusive')).toHaveText('成为高级茶客后才能看到、才能答。')
  // The bound quiz's name never reaches the page of a taker below the level.
  await expect(site).not.toContainText('高级茶客品鉴')
  await expect(site.getByTestId('site-system-next')).toContainText('得到成就「老茶客」，就是中级茶客。')
  await expect(site.getByTestId('site-system-map-lit')).toHaveText('你点亮了 0 个，还差 5 个')
  // The whole map at the page's width, nothing cut off at 390 px, one link to its page.
  const tree = site.getByTestId('site-system-map-tree')
  await expect(tree.getByTestId('site-system-map-node')).toHaveCount(5)
  const box = (await tree.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  const help = (await site.getByTestId('site-system-map-marks').boundingBox())!
  expect(help.x + help.width).toBeLessThanOrEqual(390)
  await expect(site.getByTestId('site-system-achievements')).toContainText('颁发 2 种，你得到 1 种')
  await expect(site.getByTestId('site-system-achievement').filter({ hasText: '老茶客' }))
    .toContainText('答题记录：在云岭茶舍（样板）答完 20 次（你 1 次）')
  await expect(site.getByTestId('site-system-achievement').filter({ hasText: '常客' }).first()
    .getByTestId('site-system-achievement-how')).toHaveText('答题记录：在云岭茶舍（样板）答完 1 次')
  await expectAccessible(page, 'app sponsor site ㉑d')
  await shots(page, '㉑d SponsorSystem', 'SponsorSystem')

  // ㉑f 介绍 → ㉒: the story, 发消息 to the conversation, the website as 网店.
  await site.getByTestId('site-tab-about').click()
  await expect(site.getByTestId('site-about-story')).toContainText('布朗山')
  await expect(site.getByTestId('site-about-website')).toContainText('example.com')
  // v230: 「联系」 with 发消息 as its only row (no 门店).
  await expect(site.getByRole('region', { name: '联系' }).getByRole('link')).toHaveCount(1)
  await expect(site.getByTestId('site-about-verified')).toContainText(`已实名认证 · ${domain}`)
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
