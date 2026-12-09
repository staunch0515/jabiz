import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { taker } from './play'
import { expect, prepareQuizbuks, setAppearance, setDark, signIn, test } from './support'

/*
 * Walk 12-08 (boards ⑪ Inbox, ⑪c InboxRewards, ⑪e InboxNews, ⑪f InboxNotice) at 390 px in Chinese, light and dark,
 * for the pull request's table. A real Taker signs in; the inbox's rows are laid over the server's answer with the
 * boards' data, their texts as the server now writes them (`messages_zh.properties`, checked by the scenarios and
 * `InboxIT`): "现金 ¥500（值 500 学分）", the prize by its name, "值".
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const DAY = 86_400_000
const now = Date.now()
const at = (ms: number) => new Date(now - ms).toISOString()
const ahead = (days: number) => new Date(now + days * DAY).toISOString()
const zh = (text: string) => ({ zh: text })

const MESSAGE = { itemKind: 'MESSAGE', type: 'REWARD', category: 'REWARD', sender: null, sponsorAvatar: null,
  markdown: false, expiresAt: null, readAt: null, clickedAt: null, unread: false, prizeKind: null, prizeStatus: null,
  prizeExpiresAt: null, prizeSendBy: null }
const REDEEM = { ...MESSAGE, itemId: 'm1', kind: 'REDEEM_DUE', sponsorName: '云岭茶舍（样板）', title: zh('你赢得了奖品'),
  body: zh('你在「一片叶子背后的山」合格了，奖品古树普洱试饮装 1 份待领取。'), publicationId: null, action: 'RESULT',
  actionId: 'a1', at: at(60_000), unread: true, prizeKind: 'REDEEM', prizeStatus: 'DUE', prizeExpiresAt: ahead(29) }
const CASH = { ...MESSAGE, itemId: 'm2', kind: 'CASH_DUE', sponsorName: '老街面馆（样板）',
  title: zh('你获得了现金 ¥500（值 500 学分）'),
  body: zh('「一碗面的讲究」合格：发起方将付你现金 ¥500（值 500 学分），编码 7K2F，收到后请确认。'), publicationId: null,
  action: 'RESULT', actionId: 'a2', at: at(3 * DAY), readAt: at(3 * DAY), prizeKind: 'CASH', prizeStatus: 'DUE' }
const PAID = { ...MESSAGE, itemId: 'm3', kind: 'REWARD_PAID', sponsorName: null, title: zh('你收到了 50 学分'),
  body: zh('50 学分已到账，来自「辣度、分量、浇头，你怎么选？」。'), publicationId: null, action: 'WALLET',
  actionId: null, at: at(4 * DAY), readAt: at(4 * DAY) }
const PAID_EARLIER = { ...PAID, itemId: 'm4', title: zh('你收到了 100 学分'),
  body: zh('100 学分已到账，来自「thinkpius 无线蓝牙耳机，轻若无物」。'), at: at(29 * DAY), readAt: at(29 * DAY) }
const PUBLICATION_ID = '01a0f4fe-4660-7000-8000-0000000000f1'
const NOTICE = { ...MESSAGE, itemKind: 'BROADCAST', itemId: 'b1', type: 'PROMO', category: 'PROMO', kind: null,
  sender: 'SPONSOR', sponsorName: '雪乡文旅（样板）', title: zh('新的知识问答：冬季冰雪安全常识'),
  body: zh('下雪前，先学会在冰面上怎么走、冻伤了怎么办。\n10 道题，合格送雪乡门票 1 张。'),
  publicationId: PUBLICATION_ID, action: null, actionId: null, at: at(4 * DAY), expiresAt: ahead(29), unread: false,
  readAt: at(4 * DAY) }

/** Lays the boards' rows over `qb.app.inbox`: the rewards' tab its kind, one item when one is asked for. */
async function overInbox(page: Page) {
  await page.route('**/api/queries/qb.app.inbox', async (route) => {
    const asked = route.request().postDataJSON() as { params?: Record<string, unknown> } | null
    const params = asked?.params ?? {}
    const all = [REDEEM, CASH, NOTICE, PAID, PAID_EARLIER]
    const items = params.itemId ? all.filter((item) => item.itemId === params.itemId)
      : params.category === 'REWARD' ? all.filter((item) => item.category === 'REWARD') : all
    await route.fulfill({ json: { items, offset: 0, limit: 20 } })
  })
  // ⑪f's quiz: its name, the prize by its name, worth 300 Kudos, 28 days left.
  await page.route('**/api/queries/qb.app.publication', async (route) => {
    const asked = route.request().postDataJSON() as { params?: Record<string, unknown> } | null
    if (asked?.params?.publicationId !== PUBLICATION_ID) return route.continue()
    await route.fulfill({ json: { items: [{ publicationId: PUBLICATION_ID, name: '冬季冰雪安全常识',
      quizTitle: '冬季冰雪安全常识', cover: null, rewardMethod: 'OFFLINE_REDEEM', maxReward: 300, prizeName: '门票 1 张',
      redeemDescription: '门票 1 张', endAt: new Date(now + 28 * DAY - 3_600_000).toISOString(), status: 'LIVE',
      sponsorName: '雪乡文旅（样板）', sponsorCompany: '雪乡文旅（样板）', sponsorHandle: null }], offset: 0, limit: 1 } })
  })
}

async function both(page: Page, name: string, file: string) {
  await boardShot(page, name, `${file}-390.png`, { fullPage: true })
  await setAppearance(page, 'dark')
  await setDark(page, true)
  await boardShot(page, `${name} (dark)`, `${file}-dark-390.png`, { fullPage: true })
  await setAppearance(page, 'light')
  await setDark(page, false)
}

test.describe('the inbox boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('⑪ ⑪c ⑪e ⑪f', async ({ page, request }) => {
    test.setTimeout(240_000)
    const me = await taker(request, '林小满')
    await overInbox(page)
    await signIn(page, '/taker/', me.email)

    await page.goto('/taker/inbox')
    const rows = page.getByTestId('inbox-row')
    await expect(rows).toHaveCount(5)
    await expect(rows.nth(1).getByTestId('inbox-text'))
      .toHaveText('「一碗面的讲究」合格：发起方将付你现金 ¥500（值 500 学分），编码 7K2F，收到后请确认。')
    await expect(rows.first().getByTestId('inbox-text')).toHaveText('你在「一片叶子背后的山」合格了，奖品古树普洱试饮装 1 份待领取。')
    await expect(rows.first().getByTestId('inbox-note')).toHaveText(/^还剩 29 天 · (\d+年)?\d+月\d+日截止$/)
    // P14 (⑪): the platform's own row is 「好」 on the brand's green, not the mark.
    await expect(page.getByTestId('inbox-brand').first()).toHaveText('好')
    await both(page, '⑪ Inbox', 'inbox')

    await page.goto('/taker/inbox/rewards')
    await expect(page.getByTestId('inbox-row')).toHaveCount(4)
    await both(page, '⑪c InboxRewards', 'inbox-rewards')

    await page.goto('/taker/inbox/message/m3')
    await expect(page.getByTestId('inbox-item-go')).toHaveText('去学分')
    await both(page, '⑪e (a message leading to Kudos)', 'inbox-news')

    await page.goto('/taker/inbox/broadcast/b1')
    await expect(page.getByTestId('inbox-item-publication')).toContainText('门票 1 张 · 值 300 学分 · 还剩 28 天')
    await expect(page.getByTestId('inbox-item-go')).toHaveText('挑战')
    await both(page, '⑪f InboxNotice', 'inbox-notice')
  })
})
