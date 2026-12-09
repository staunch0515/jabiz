import { animationsSettled } from '@jabiz/ui/testing/playwright'
import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { taker } from './play'
import { expect, prepareQuizbuks, run, setAppearance, setDark, signIn, test, unique } from './support'

/*
 * Q123b: the achievements and the share pages at 390 px in Chinese, as boards ⑲ Certificates, ⑲b CertificatesEmpty,
 * ⑲c CertificateDetail (the link on and off), ⑲d CertificatesHandle, ⑲e CertificatesOff, ⑳ Referrals, ⑳b ReferralReward and ⑳c ReferralPaid draw them, with the boards' data. A real taker signs in and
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

const node = (name: string, issuer: string, tree: string, nodeName: string) => ({ name: zh(name), description: null,
  issuerId: null, issuerName: issuer, issuerHandle: null, source: 'NODE', litTreeName: zh(tree),
  litNodeName: zh(nodeName), recordRule: null })
const HELD = [
  { ...node('古树茶寻访者', '云岭茶舍（样板）', '茶山', '古茶树'), key: 'a1', achievementId: 'a1', held: true,
    heldAt: ago(0), litTreeId: 't1', litNodeId: 'n1', litPublicationName: '一片叶子背后的山', progress: null, ratio: null,
    certificateId: 'c1' },
  { ...node('滇红入门', '云岭茶舍（样板）', '茶山', '滇红'), key: 'a2', achievementId: 'a2', held: true, heldAt: ago(9),
    litTreeId: 't1', litNodeId: 'n2', litPublicationName: null, progress: null, ratio: null, certificateId: 'c2' },
  { ...node('雪乡向导', '雪乡文旅（样板）', '雪乡', '雪乡的一天'), key: 'a3', achievementId: 'a3', held: true,
    heldAt: ago(20), litTreeId: 't2', litNodeId: 'n3', litPublicationName: null, progress: null, ratio: null,
    certificateId: null },
]
const NEAR = [
  { ...node('茶园半熟人', '云岭茶舍（样板）', '茶山', '茶园'), key: 'near:t1/n4', achievementId: 'b1', held: false,
    heldAt: null, litTreeId: 't1', litNodeId: 'n4', litPublicationName: null, progress: '[{"done": 2, "need": 3}]',
    ratio: 0.6667, certificateId: null },
  { ...node('雪地摄影师', '雪乡文旅（样板）', '雪乡', '雪地摄影'), key: 'near:t2/n5', achievementId: 'b2', held: false,
    heldAt: null, litTreeId: 't2', litNodeId: 'n5', litPublicationName: null, progress: '[{"done": 1, "need": 2}]',
    ratio: 0.5, certificateId: null },
]
/** ⑲c: the certificate of the first held one, as `QB_MY_CERTIFICATIONS` gives it. */
const CERTIFICATE = { source: 'NODE', certificateId: 'c1', verifyKey: 'qb7f3k9x2mp4td0000000000000000aa',
  names: { zh: '古树茶寻访者' }, issuerName: '云岭茶舍（样板）', litAt: ago(0), revokedAt: null, shared: true,
  runId: null, heldUntil: null, certification: null }

const policy = (method: string, amount: number, description: string | null) =>
  JSON.stringify({ quota: 50, method, amount, description, referrerRequires: 'PASSED', refereeRules: [], days: 7 })
const LINKS = [
  { linkId: 'l1', linkKey: 'a'.repeat(32), publicationId: '01a0f4fe-4660-7000-8000-0000000000a1',
    publicationName: '一片叶子背后的山', referral: policy('OFFLINE_REDEEM', 100, '试饮装 1 份。到店领取。'), status: 'LIVE',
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
    description: '古树普洱试饮装 1 份。到店出示即可。', expiresAt: ahead(29), sponsorCompany: '云岭茶舍（样板）', confirmBy: null,
    redeemedAt: null } }
const PAID_VIEW = { ...REDEEM_VIEW, referralId: 'r2', publicationId: LINKS[1].publicationId,
  publicationName: '雪乡的一天怎么玩', rewardMethod: 'PLATFORM', amount: 20, rewardedAt: ago(7), redeem: null,
  sponsorName: '雪乡文旅（样板）' }

/** Lays the boards' achievements over `qb.app.achievements` by what is asked (held, or close). */
async function overAchievements(page: Page) {
  await page.route('**/api/queries/qb.app.achievements', async (route) => {
    const asked = route.request().postDataJSON() as { params?: { held?: boolean } } | null
    const response = await route.fetch()
    const body = await response.json() as Record<string, unknown>
    await route.fulfill({ response, json: { ...body, items: asked?.params?.held === false ? NEAR : HELD } })
  })
}

/** Lays the boards' rows over a template's answer (its paging kept). */
async function overTemplate(page: Page, id: string, items: unknown[]) {
  await page.route(`**/api/queries/${id}*`, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as Record<string, unknown>
    await route.fulfill({ response, json: { ...body, items } })
  })
}

test('boards ⑲ ⑲b ⑲c ⑲d ⑲e ⑳ ⑳b ⑳c at 390 px (Q123b)', async ({ page, request }) => {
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
  await overAchievements(page)
  await page.reload()
  await expect(page.getByTestId('achievement-held')).toHaveCount(3)
  await expect(page.getByTestId('achievement-near')).toHaveCount(2)
  await expect(page.getByTestId('certificates-page-url')).toContainText(`/u/${handle}`)
  await boardShot(page, '⑲ Certificates', 'certificates-390.png', { fullPage: true })

  // ⑲d: "改地址" raises the sheet; a usable address says so.
  await page.getByTestId('certificates-handle-edit').click()
  const typed = page.getByTestId('certificates-handle')
  await typed.fill('zhang-san')
  await expect(page.getByTestId('certificates-handle-ok')).toBeVisible()
  // The sheet has finished sliding up (#1000: a shot mid-slide left 保存 under the screen's edge).
  await animationsSettled(page)
  await boardShot(page, '⑲d CertificatesHandle', 'certificates-handle-390.png')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('certificates-handle-sheet')).toHaveCount(0)

  // ⑲e: public achievements turned off: the address box folds.
  await page.getByTestId('certificates-page-on').click()
  await expect(page.getByTestId('certificates-page-on')).not.toBeChecked()
  await expect(page.getByTestId('certificates-page-address')).toHaveCount(0)
  await boardShot(page, '⑲e CertificatesOff', 'certificates-off-390.png')

  // ⑲c: a row leads to its page: the check link on, then off.
  let certificate: Record<string, unknown> = CERTIFICATE
  await page.route('**/api/processes/QB_MY_CERTIFICATIONS/latest',
    (route) => route.fulfill({ json: { output: { certificates: [certificate] } } }))
  await page.route('**/api/processes/QB_CERTIFICATE_SHARE_SET/latest', (route) => {
    const asked = route.request().postDataJSON() as { shared: boolean }
    certificate = { ...certificate, shared: asked.shared }
    return route.fulfill({ json: { output: { certificateId: 'c1', shared: asked.shared } } })
  })
  await page.getByTestId('achievement-held').first().click()
  await expect(page.getByTestId('certificate-detail')).toBeVisible()
  await expect(page.getByTestId('certificate-link-box')).toBeVisible()
  await boardShot(page, '⑲c CertificateDetail (link on)', 'certificate-detail-390.png')
  await page.getByTestId('certificate-share').click()
  await expect(page.getByTestId('certificate-link-box')).toHaveCount(0)
  await boardShot(page, '⑲c CertificateDetail (link off)', 'certificate-detail-off-390.png')

  // ⑳: the totals, a row a quiz, the note.
  await overTemplate(page, 'qb.app.referral-links', LINKS)
  await page.goto('/taker/referrals')
  await expect(page.getByTestId('referral-link-row')).toHaveCount(2)
  await expect(page.getByTestId('referrals-total')).toContainText('5')
  // Walk 12-08: the prize as the Sponsor named it, once, and "值".
  await expect(page.getByTestId('referral-link-bonus').first()).toHaveText('你得到试饮装 1 份 × 2 · 值 200 学分')
  await boardShot(page, '⑳ Referrals', 'referrals-390.png', { fullPage: true })
  await setAppearance(page, 'dark')
  await setDark(page, true)
  await boardShot(page, '⑳ Referrals (dark)', 'referrals-dark-390.png', { fullPage: true })
  await setAppearance(page, 'light')
  await setDark(page, false)

  // ⑳b and ⑳c: one reward each, as the referral's view gives it.
  let view: Record<string, unknown> = REDEEM_VIEW
  await page.route('**/api/processes/QB_REFERRAL_VIEW/latest', (route) => route.fulfill({ json: { output: view } }))
  await page.goto('/taker/referral/r1')
  await expect(page.getByTestId('referral-show-pass')).toBeVisible()
  await expect(page.getByTestId('referral-reward-name')).toHaveText('古树普洱试饮装 1 份')
  await boardShot(page, '⑳b ReferralReward', 'referral-reward-390.png')
  await setAppearance(page, 'dark')
  await setDark(page, true)
  await boardShot(page, '⑳b ReferralReward (dark)', 'referral-reward-dark-390.png')
  await setAppearance(page, 'light')
  await setDark(page, false)
  view = PAID_VIEW
  await page.goto('/taker/referral/r2')
  await expect(page.getByTestId('referral-see-kudos')).toBeVisible()
  await boardShot(page, '⑳c ReferralPaid', 'referral-paid-390.png')
  await setAppearance(page, 'dark')
  await setDark(page, true)
  await boardShot(page, '⑳c ReferralPaid (dark)', 'referral-paid-dark-390.png')
  await setAppearance(page, 'light')
  await setDark(page, false)
})
