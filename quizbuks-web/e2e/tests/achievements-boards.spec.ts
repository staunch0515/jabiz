import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { taker } from './play'
import { expect, prepareQuizbuks, run, signIn, test, unique } from './support'

/*
 * Q123b: the achievements and the share pages at 390 px in Chinese, as boards ⑲ Certificates, ⑲b CertificatesEmpty,
 * ⑳ Referrals, ⑳b ReferralReward and ⑳c ReferralPaid draw them, with the boards' data. A real taker signs in and
 * their public address is really set; the rows of the templates and the referral's view are laid over the server's
 * answers (as start-boards does with a referral offer): what earns an achievement and what a friend's pass brings are
 * the ITs' (AchievementsPageIT, ReferralIT), and the words, order and states are asserted in the unit tests
 * (certificates.test.tsx, referral/referrals.test.tsx). The screenshots (`*-390.png`) are kept in the test's output
 * for the pull request's table (the workflow uploads them, passing or not).
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString()
const zh = (text: string) => JSON.stringify({ zh: text })

const HELD = [
  { key: 'a1', achievementId: 'a1', name: zh('古树茶寻访者'), issuerName: '云岭茶舍（样板）', heldAt: ago(0),
    treeId: 't1', treeName: zh('茶山'), nodeId: 'n1', nodeName: zh('古茶树'), verifyKey: '0'.repeat(32) },
  { key: 'a2', achievementId: 'a2', name: zh('滇红入门'), issuerName: '云岭茶舍（样板）', heldAt: ago(9),
    treeId: 't1', treeName: zh('茶山'), nodeId: 'n2', nodeName: zh('滇红'), verifyKey: '1'.repeat(32) },
  { key: 'a3', achievementId: 'a3', name: zh('雪乡向导'), issuerName: '雪乡文旅（样板）', heldAt: ago(20),
    treeId: 't2', treeName: zh('雪乡'), nodeId: 'n3', nodeName: zh('雪乡的一天'), verifyKey: null },
]
const NEAR = [
  { achievementId: 'b1', name: zh('茶园半熟人'), description: null, issuerName: '云岭茶舍（样板）', treeId: 't1',
    treeName: zh('茶山'), nodeId: 'n4', nodeName: zh('茶园'), done: 2, needed: 3, ratio: 0.6667 },
  { achievementId: 'b2', name: zh('雪地摄影师'), description: null, issuerName: '雪乡文旅（样板）', treeId: 't2',
    treeName: zh('雪乡'), nodeId: 'n5', nodeName: zh('雪地摄影'), done: 1, needed: 2, ratio: 0.5 },
]

const policy = (method: string, amount: number, description: string | null) =>
  JSON.stringify({ quota: 50, method, amount, description, referrerRequires: 'PASSED', refereeRules: [], days: 7 })
const LINKS = [
  { linkId: 'l1', linkKey: 'a'.repeat(32), publicationId: '01a0f4fe-4660-7000-8000-0000000000a1',
    publicationName: '一片叶子背后的山', referral: policy('OFFLINE_REDEEM', 100, '试饮装。到店领取。'), status: 'LIVE',
    endAt: ahead(29), createdAt: ago(5), placesLeft: 40, broughtByMe: 3, passedByMe: 2, rewardWorth: 200, cover: null,
    sponsorName: '云岭茶舍（样板）' },
  { linkId: 'l2', linkKey: 'b'.repeat(32), publicationId: '01a0f4fe-4660-7000-8000-0000000000a2',
    publicationName: '雪乡的一天怎么玩', referral: policy('OFFLINE_REDEEM', 20, '雪乡明信片 1 套'), status: 'LIVE',
    endAt: ahead(20), createdAt: ago(10), placesLeft: 10, broughtByMe: 2, passedByMe: 1, rewardWorth: 20, cover: null,
    sponsorName: '雪乡文旅（样板）' },
]
const REDEEM_VIEW = { referralId: 'r1', publicationId: LINKS[0].publicationId, publicationName: '一片叶子背后的山',
  status: 'REWARDED', referredAt: ago(2), expiresAt: ahead(5), rewardMethod: 'OFFLINE_REDEEM', amount: 100,
  rewardedAt: ago(1), endedAt: null, cash: null, digital: null, sponsorName: '云岭茶舍（样板）', cover: null,
  redeem: { redemptionId: '01a0f4fe-4660-7000-8000-0000000000d1', status: 'DUE', code: 'R-1', amount: 100,
    description: '古树普洱试饮装。到店出示即可。', expiresAt: ahead(29), sponsorCompany: '云岭茶舍（样板）', confirmBy: null,
    redeemedAt: null } }
const PAID_VIEW = { ...REDEEM_VIEW, referralId: 'r2', publicationId: LINKS[1].publicationId,
  publicationName: '雪乡的一天怎么玩', rewardMethod: 'PLATFORM', amount: 20, rewardedAt: ago(7), redeem: null,
  sponsorName: '雪乡文旅（样板）' }

/** Lays the boards' rows over a template's answer (its paging kept). */
async function overTemplate(page: Page, id: string, items: unknown[]) {
  await page.route(`**/api/queries/${id}*`, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as Record<string, unknown>
    await route.fulfill({ response, json: { ...body, items } })
  })
}

test('boards ⑲ ⑲b ⑳ ⑳b ⑳c at 390 px (Q123b)', async ({ page, request }) => {
  test.setTimeout(240_000)
  const me = await taker(request, '张三')
  const handle = unique('zhangsan-').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 30).replace(/-+$/, '')
  await run(request, me.token, 'QB_SETTINGS_SAVE', { soundOn: null, contentLanguages: null, publicHandle: handle,
    publicPage: true })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  // ⑲b: nothing held, nothing close (the taker's own, real answers).
  await page.goto('/taker/account/certificates')
  await expect(page.getByTestId('achievements-empty')).toBeVisible()
  await boardShot(page, '⑲b CertificatesEmpty', 'certificates-empty-390.png')

  // ⑲: the public switch on with the address, 快得到的, then the held ones newest first.
  await overTemplate(page, 'qb.app.achievements', HELD)
  await overTemplate(page, 'qb.app.achievements-near', NEAR)
  await page.reload()
  await expect(page.getByTestId('achievement-held')).toHaveCount(3)
  await expect(page.getByTestId('achievement-near')).toHaveCount(2)
  await expect(page.getByTestId('certificates-page-url')).toContainText(`/u/${handle}`)
  await boardShot(page, '⑲ Certificates', 'certificates-390.png', { fullPage: true })

  // ⑳: the totals, a row a quiz, the note.
  await overTemplate(page, 'qb.app.referral-links', LINKS)
  await page.goto('/taker/referrals')
  await expect(page.getByTestId('referral-link-row')).toHaveCount(2)
  await expect(page.getByTestId('referrals-total')).toContainText('5')
  await boardShot(page, '⑳ Referrals', 'referrals-390.png', { fullPage: true })

  // ⑳b and ⑳c: one reward each, as the referral's view gives it.
  let view: Record<string, unknown> = REDEEM_VIEW
  await page.route('**/api/processes/QB_REFERRAL_VIEW/latest', (route) => route.fulfill({ json: { output: view } }))
  await page.goto('/taker/referral/r1')
  await expect(page.getByTestId('referral-show-pass')).toBeVisible()
  await boardShot(page, '⑳b ReferralReward', 'referral-reward-390.png')
  view = PAID_VIEW
  await page.goto('/taker/referral/r2')
  await expect(page.getByTestId('referral-see-kudos')).toBeVisible()
  await boardShot(page, '⑳c ReferralPaid', 'referral-paid-390.png')
})
