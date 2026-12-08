import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { boardShot } from './boards'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage, savedBasics } from './sponsor-pages'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test } from './support'

/*
 * T4c (boards ㉒ ㉑+ ㉑+b ㉑+c, taker canvas v226) in the real app, no route mocked. ㉒: a taker who wrote to one
 * Sponsor about two quizzes sees one thread, the Sponsor at the head, "关于「…」" where the talk turns to the other
 * quiz, and writes from the box pinned at the bottom. ㉑+: the Sponsor's questions, saved, seen again saved, cleared
 * from a sheet. The shots (`*-390.png`, light and dark) are for the pull request's table.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The taker passes the one-question quiz of `livePublication` (Rye is right). */
async function pass(request: APIRequestContext, token: string, publicationId: string) {
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
    answers: questions.map((q) => ({ questionNo: q.no, selected: q.options.filter((o) => o.text === 'Rye')
      .map((o) => o.no) })) })
}

async function appearance(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await animationsSettled(page)
}

/** Both appearances of the screen as it is now (the thread and the sheets are drawn on one screen, not the page). */
async function shots(page: Page, board: string, file: string, fullPage = false) {
  await appearance(page, 'light')
  await boardShot(page, `${board} (light)`, `${file}-390.png`, { fullPage })
  await appearance(page, 'dark')
  await boardShot(page, `${board} (dark)`, `${file}-dark-390.png`, { fullPage })
  await page.emulateMedia({ colorScheme: 'light' })
}

async function sponsorWithPage(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await savedBasics(request, sponsor.token, { displayName: '林', company: '云岭茶舍（样板）', intro: '做茶十二年。',
    avatar: null })
  const handle = await publishedPage(request, sponsor.token, '山头的味道，寄到你手上。')
  return { sponsor, handle }
}

test('board ㉒: one thread with the Sponsor across two quizzes, written to from the bottom', async ({ page, request }) => {
  test.setTimeout(360_000)
  const { sponsor, handle } = await sponsorWithPage(request)
  const leaf = await livePublication(request, sponsor, '一片叶子背后的山', {}, { language: 'zh' })
  const tea = await livePublication(request, sponsor, '秋茶上市：滇红的三种喝法', {}, { language: 'zh' })
  const me = await taker(request, '林')
  await untilLive(request, me.token, leaf)
  await untilLive(request, me.token, tea)
  await pass(request, me.token, tea)
  await pass(request, me.token, leaf)
  const first = await run(request, me.token, 'QB_CONVERSATION_OPEN', { publicationId: tea, body: '滇红用多少度的水？' })
  await run(request, sponsor.token, 'QB_CONVERSATION_SEND', { conversationId: first.conversationId,
    body: '90 度左右，第一泡快出汤。' })
  const second = await run(request, me.token, 'QB_CONVERSATION_OPEN', { publicationId: leaf,
    body: '请问周末能去店里领试饮装吗？' })
  for (const body of ['周末也营业，到店报领奖码就行。', '下午人少一些，可以多喝几泡。']) {
    await run(request, sponsor.token, 'QB_CONVERSATION_SEND', { conversationId: second.conversationId, body })
  }

  await signIn(page, '/taker/', me.email)
  // Opened on the older conversation: the page is still the whole thread with the Sponsor.
  await page.goto(`/taker/conversations/${first.conversationId}`)
  const thread = page.getByTestId('conversation')
  await expect(thread.getByTestId('conversation-sponsor')).toHaveText('云岭茶舍（样板）')
  await expect(thread.getByTestId('conversation-headline')).toHaveText('山头的味道，寄到你手上。')
  await expect(thread.getByTestId('conversation-head')).toHaveAttribute('href', `/taker/s/${handle}`)
  await expect(page.getByTestId('header-back')).toHaveCount(0)
  await expect(page.getByTestId('bottom-menu')).toBeHidden()
  await expect(thread.getByTestId('conversation-about')).toHaveText(['关于「秋茶上市：滇红的三种喝法」',
    '关于「一片叶子背后的山」'])
  await expect(thread.getByTestId('conversation-message')).toHaveText(['滇红用多少度的水？', '90 度左右，第一泡快出汤。',
    '请问周末能去店里领试饮装吗？', '周末也营业，到店报领奖码就行。', '下午人少一些，可以多喝几泡。'].map((t) => new RegExp(`${t}$`)))
  await expect(thread.getByTestId('conversation-day')).toHaveText(['今天'])
  await expect(thread.getByTestId('conversation-time')).toHaveText(/^\d\d:\d\d$/)
  // The box is pinned at the bottom of the screen.
  const box = (await page.getByTestId('conversation-composer').boundingBox())!
  expect(box.y + box.height).toBeGreaterThan(780)
  await expectAccessible(page, 'app conversation ㉒')
  await shots(page, '㉒ Conversation', 'Conversation')

  // Writing goes to the latest conversation (the leaf's), though the page was opened on the tea's.
  await page.getByTestId('conversation-body').fill('好的，周六去。')
  await page.getByTestId('conversation-send').click()
  await expect(thread.getByTestId('conversation-message').last()).toHaveText(/好的，周六去。$/)
  await expect(page.getByTestId('conversation-body')).toHaveValue('')

  // ···: a sheet from the bottom with 屏蔽 / 关闭对话 / 举报.
  await page.getByTestId('conversation-more').click()
  const menu = page.getByTestId('conversation-menu')
  await expect(menu.getByRole('button')).toHaveText(['屏蔽云岭茶舍（样板）', '关闭对话', '举报'])
  await expectAccessible(page, 'app conversation ㉒ menu')
  await shots(page, '㉒ Conversation ···', 'ConversationMenu')
})

test('boards ㉑+ ㉑+b ㉑+c: the Sponsor\'s questions saved, seen again saved, cleared from a sheet', async ({
  page, request }) => {
  test.setTimeout(300_000)
  const { sponsor, handle } = await sponsorWithPage(request)
  await run(request, sponsor.token, 'QB_SPONSOR_CRITERION_SAVE', { answerKind: 'NUMBER', name: { zh: '每周喝茶' },
    question: { zh: '每周喝几次茶？' }, unit: { zh: '次' }, options: [], min: 0, max: 30 })
  const shop = await run(request, sponsor.token, 'QB_SPONSOR_CRITERION_SAVE', { answerKind: 'SINGLE',
    name: { zh: '买茶' }, question: { zh: '平时在哪里买茶？' }, options: [{ code: null, name: { zh: '茶叶店' } },
      { code: null, name: { zh: '网店' } }] })
  // A quiz for those who buy at a tea shop (the item's first option): the answer opens it (㉑+'s "要用到", ㉑+b's "多了").
  const shopQuiz = await livePublication(request, sponsor, '茶叶店里的门道', {}, { language: 'zh' },
    undefined, [{ key: shop.criterionKey, options: ['o1'], min: null, max: null }])
  // Live once a 学者 who buys at a tea shop can start it.
  const other = await taker(request, '周')
  await run(request, other.token, 'QB_CRITERION_ANSWERS_SAVE', { handle, customAnswers: [
    { key: shop.criterionKey, options: ['o1'], number: null }] })
  await untilLive(request, other.token, shopQuiz)
  const me = await taker(request, '林')

  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/questions/s/${handle}`)
  const form = page.getByTestId('questions-form')
  await expect(form).toContainText('0 到 30 之间')
  // ㉑+: no bottom menu over 保存; 保存 is black (the board), pinned at the bottom.
  await expect(page.getByTestId('bottom-menu')).toBeHidden()
  await expect(page.getByTestId('questions-save')).toHaveText('保存')
  const shopQuestion = page.getByTestId('custom-question').filter({ hasText: '平时在哪里买茶？' })
  await expect(shopQuestion.getByTestId('questions-opens')).toHaveText('1 个可挑战的知识问答要用到')
  // The line sits right under its question's heading (the board), and only there.
  await expect(page.getByTestId('questions-opens')).toHaveCount(1)
  const heading = (await shopQuestion.getByTestId('custom-question-text').boundingBox())!
  const line = (await shopQuestion.getByTestId('questions-opens').boundingBox())!
  expect(line.y).toBeGreaterThan(heading.y + heading.height - 1)
  expect(line.y - (heading.y + heading.height)).toBeLessThan(12)
  await shots(page, '㉑+ SponsorAsk (a question a quiz needs)', 'SponsorAskNeeds')
  // With an answer, 保存 is the solid black button (the board).
  await shopQuestion.getByText('茶叶店').click()
  await expect(page.getByTestId('questions-save')).toBeEnabled()
  await expect(page.getByTestId('questions-state')).toHaveText('还有 1 个问题没答 · 没答的也可以先保存')
  await expectAccessible(page, 'app questions ㉑+')
  await shots(page, '㉑+ SponsorAsk', 'SponsorAsk')
  await page.getByTestId('questions-save').click()
  await expect(page.getByTestId('questions-saved')).toHaveText('已保存 · 多了 1 个可挑战的知识问答')
  await expect(page.getByTestId('questions-home')).toHaveText('去首页挑战')
  await shots(page, '㉑+b SponsorAskSaved (right after saving)', 'SponsorAskSavedNow')

  // ㉑+b: coming back shows the answers saved, as right after saving.
  await page.goto(`/taker/s/${handle}`)
  await page.goto(`/taker/questions/s/${handle}`)
  await expect(page.getByTestId('questions-state')).toContainText('已保存')
  await expect(page.getByTestId('questions-home')).toBeVisible()
  await expect(page.getByTestId('questions-save')).toHaveCount(0)
  // The buttons sit at the bottom of the screen, though the form is short.
  const clear = (await page.getByTestId('questions-clear').boundingBox())!
  expect(clear.y + clear.height).toBeGreaterThan(780)
  await expectAccessible(page, 'app questions ㉑+b')
  await shots(page, '㉑+b SponsorAskSaved', 'SponsorAskSaved')

  // ㉑+c: clearing asks in a sheet from the bottom, 清掉 over 保留.
  await page.getByTestId('questions-clear').click()
  const sheet = page.getByTestId('questions-clear-sheet')
  await expect(sheet.getByRole('heading')).toHaveText('清掉给云岭茶舍（样板）的回答？')
  await expect(sheet.getByRole('button')).toHaveText(['清掉', '保留'])
  await expect(sheet).toContainText('要用到这些回答的知识问答将不再显示给你，现在是 1 个。随时可以再答。')
  await expectAccessible(page, 'app questions ㉑+c')
  await shots(page, '㉑+c SponsorAskClear', 'SponsorAskClear')
  await sheet.getByTestId('questions-clear-confirm').click()
  await expect(page.getByTestId('questions-state')).toContainText('清掉')
})
