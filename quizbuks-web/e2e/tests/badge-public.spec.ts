import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { boardShot } from './boards'
import { certificatesOf } from './certificates'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage, savedBasics } from './sponsor-pages'
import { operatorTree } from './tree'
import { expect, expectAccessible, prepareQuizbuks, regionOfLocale, run, signIn, test } from './support'

/*
 * T1 ⑮d (taker canvas v232, boards BadgePublic and BadgePublicIn): an achievement's page at its check link, walked in
 * the real app with no route mocked. A Sponsor with a published page has a map whose node 古茶树 grants 古树茶寻访者
 * and a quiz bound to it; a taker passes it and holds the certificate. Anybody opens the link: the badge, the holder
 * and day, the issuer (to its page), how it is earned, the record line and "我也来挑战"; signed in, the quiz and
 * "挑战" to it. The words and order are the unit tests' (certificates.test.tsx), what the template may give is
 * CertificateEarnedIT's. The shots (`*-390.png`, light and dark) are for the pull request's table.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Tokyo', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const zh = (text: string) => ({ zh: text })

/** The taker passes the one-question quiz of `livePublication` (Rye is right). */
async function pass(request: APIRequestContext, token: string, publicationId: string) {
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const submitted = await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
    answers: questions.map((q) => ({ questionNo: q.no, selected: q.options.filter((o) => o.text === 'Rye')
      .map((o) => o.no) })) })
  expect(submitted.passed).toBe(true)
}

/** A knowledge map of the Sponsor's in effect: saved, submitted, approved by its operator. */
async function inEffect(request: APIRequestContext, token: string, name: string, nodes: object[]) {
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: zh(name) })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: zh(name), kind: 'KNOWLEDGE', nodes })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: `${name} is in effect`, timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), nodeIds: saved.nodeIds as Record<string, string> }
}

/** Both appearances, each after the transitions settle and a moment for the pictures. */
async function shots(page: Page, board: string, file: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await animationsSettled(page)
    await page.waitForTimeout(1200)
    await boardShot(page, `${board} (${colorScheme})`, `${file}-390${colorScheme === 'dark' ? '-dark' : ''}.png`)
    await expectAccessible(page, `${board} (${colorScheme})`)
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

test('⑮d: an achievement\'s page at its check link, signed out and signed in', async ({ page, browser, baseURL,
  request }) => {
  test.setTimeout(600_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await savedBasics(request, sponsor.token, { displayName: '林', company: '云岭茶舍（样板）',
    intro: '我们在西双版纳的布朗山下做茶。', avatar: null })
  const handle = await publishedPage(request, sponsor.token, '山头的味道，寄到你手上。')
  const badge = await run(request, sponsor.token, 'QB_ACHIEVEMENT_SAVE', { name: zh('古树茶寻访者'),
    description: zh('点亮古茶树') })
  const map = await inEffect(request, sponsor.token, '茶山', [
    { key: 'gt', name: zh('古茶树'), achievementId: badge.achievementId,
      condition: { op: 'ALL', items: [{ passed: true }] } },
  ])
  const leaf = await livePublication(request, sponsor, '一片叶子背后的山',
    { treeId: map.treeId, treeNodeId: map.nodeIds.gt }, { language: 'zh' })
  const holder = await taker(request, '账号 B')
  await untilLive(request, holder.token, leaf)
  await pass(request, holder.token, leaf)
  const [certificate] = await certificatesOf(request, holder.token, 'QB_MY_CERTIFICATIONS')
  const key = String(certificate.verifyKey)

  // BadgePublic: anybody, signed out (a browser of its own: the page is cached for up to a minute).
  const context = await browser.newContext({ baseURL, locale: 'zh-CN', timezoneId: 'Asia/Tokyo',
    viewport: { width: 390, height: 844 }, hasTouch: true })
  await regionOfLocale(context, 'zh-CN')
  const visitor = await context.newPage()
  await visitor.goto(`/taker/verify/${key}`)
  await expect(visitor.getByTestId('badge-name')).toHaveText('古树茶寻访者')
  await expect(visitor.getByTestId('badge-holder')).toContainText('账号 B · ')
  await expect(visitor.getByTestId('badge-issuer')).toContainText('云岭茶舍（样板）颁发这个成就')
  await expect(visitor.getByTestId('badge-issuer')).toHaveAttribute('href', `/taker/s/${handle}?tab=system`)
  await expect(visitor.getByTestId('badge-how-node')).toHaveText('点亮「茶山」的「古茶树」')
  await expect(visitor.getByTestId('badge-how-quiz')).toHaveText('古茶树：答「一片叶子背后的山」合格就点亮')
  await expect(visitor.getByTestId('badge-record')).toHaveText('由好好学习吧记录这个页面的地址就是凭证')
  await expect(visitor.getByTestId('badge-join')).toHaveText('你也能得到这个成就答「一片叶子背后的山」合格我也来挑战')
  await shots(visitor, '⑮d BadgePublic', 'T1-15d-BadgePublic')
  await visitor.getByTestId('badge-join-button').click()
  await expect(visitor).toHaveURL(/\/taker\/login\?next=/)
  await context.close()

  // BadgePublicIn: another taker, signed in: the quiz and 挑战 to it.
  const viewer = await taker(request, '林小满')
  await signIn(page, '/taker/', viewer.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await page.goto(`/taker/verify/${key}`)
  await expect(page.getByTestId('badge-challenge')).toHaveText('一片叶子背后的山合格就能得到这个成就挑战')
  await expect(page.getByTestId('badge-join')).toHaveCount(0)
  await shots(page, '⑮d BadgePublicIn', 'T1-15d-BadgePublicIn')
  await page.getByTestId('badge-challenge-button').click()
  await expect(page).toHaveURL(new RegExp(`/taker/p/${leaf}$`))
})
