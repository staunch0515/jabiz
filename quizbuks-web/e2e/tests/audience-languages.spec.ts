import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { fundedSponsor } from './play'
import { allowRewardMethods, livePublication } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'

/*
 * 需求方 2026-12-15 (canvas 1797262083-2dc2: S11 PubEdit, S11c PubEditCheck, S12 PubLive): the home lists a publication only
 * to Takers using a language it offers, so who can see and answer it names its languages, and a grey line says who
 * does not see it and how they would — while editing, by adding the language to the quiz when its version lacks it
 * (no switch at the top then); once submitted, by copying it. On the real application, a quiz in Chinese only. Screenshots at 1440 and 390 for the pull request's table.
 */
/** (a): the quiz version has no Japanese or English, so the page has no switch at the top: add them to the quiz. */
const A_QUIZ_LINE = '用日文、英文的学者看不到：所用的知识问答还没有这两种语言。先在知识问答里加上（知识问答编辑器顶上切到日本語、English），再在「知识问答」一节换成新的版本，就能看到。'

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A quiz of two one-point questions, in Chinese only, with its first version. */
async function chineseQuiz(request: APIRequestContext, token: string, title: string) {
  const made = await run(request, token, 'QB_QUIZ_SAVE', { title, intro: '茶山的知识。', language: 'zh', timeLimitSec: 300,
    shuffleQuestions: false })
  const quizId = made.quizId as string
  for (let no = 1; no <= 2; no++) {
    await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 1,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  return { quizId, versionId: version.versionId as string }
}

async function shots(page: Page, name: string, ready: () => Promise<void>) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    await ready()
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.mouse.move(0, 0)
    await animationsSettled(page)
    const path = test.info().outputPath(`${name}-${width}.png`)
    await page.screenshot({ path, fullPage: true })
    await test.info().attach(`${name}-${width}.png`, { path, contentType: 'image/png' })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
}

test.describe('the audience names the languages offered (zh)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } })

  test('S11, S11c and S12 for a publication in Chinese only', async ({ page, request }) => {
    test.setTimeout(300_000)
    const sponsor = await fundedSponsor(request, '云岭茶舍（语言）')
    await allowRewardMethods(request, sponsor.token, ['PLATFORM'])
    const base = unique('L ')
    const made = await chineseQuiz(request, sponsor.token, `${base}一片叶子背后的山`)
    const now = Date.now()
    const draft = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: made.versionId,
      name: `${base}遮阴树与生物多样性`, regions: ['JP', 'CN'], startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 7 * 86_400_000).toISOString(), passScore: 1, budgetCap: 500, maxWinners: 5,
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 2, reward: 20 }] })
    const liveId = await livePublication(request, sponsor.token, made.quizId, `${base}一片叶子背后的山`)
    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page).not.toHaveURL(/\/login/)

    // S11: the hint, the green panel's count and the grey line under it.
    await page.goto(`/sponsor/publications/${draft.publicationId as string}?section=audience`)
    // S0i: the hint is behind the section title's ⓘ.
    await page.getByTestId('section-audience-tip').hover()
    await expect(page.getByTestId('section-audience-tip-bubble')).toContainText(
      '满足下面全部条件、并且用这个发布所提供的语言的学者，首页上才看得到这个发布，也才能答。没有条件就是用这些语言的所有学者。')
    await expect(page.getByTestId('audience-count')).toContainText('现在满足条件、用中文的学者', { timeout: 30_000 })
    await expect(page.getByTestId('audience-languages-unseen'))
      .toHaveText(A_QUIZ_LINE)
    await expectAccessible(page, 'sponsor audience languages S11')
    await shots(page, 'S11-audience', async () => {
      await expect(page.getByTestId('audience-languages-unseen')).toBeVisible()
    })

    // S11c: who can answer in the check, with the same grey line under it.
    await page.goto(`/sponsor/publications/${draft.publicationId as string}?section=check`)
    const row = page.locator('[data-testid="check-recap-row"][data-section="audience"]')
    await expect(row.getByTestId('check-recap-row-text')).toHaveText('所有用中文的学者 · 居住的国家或地区：日本、中国',
      { timeout: 30_000 })
    await expect(row.getByTestId('check-recap-row-note'))
      .toHaveText(A_QUIZ_LINE)
    await expectAccessible(page, 'sponsor audience languages S11c')
    await shots(page, 'S11c-check', async () => {
      await expect(row.getByTestId('check-recap-row-note')).toBeVisible()
    })

    // S12: the live publication's line, and the grey line sending to 「···」.
    await page.goto(`/sponsor/publications/${liveId}`)
    await expect(page.getByTestId('publication-summary-audience')).toHaveText('所有用中文的学者', { timeout: 30_000 })
    await expect(page.getByTestId('audience-languages-unseen'))
      .toHaveText('用日文、英文的学者看不到：在「···」里复制成新发布，加上这两种语言的版本就能看到。')
    await expectAccessible(page, 'sponsor audience languages S12')
    await shots(page, 'S12-live', async () => {
      await expect(page.getByTestId('audience-languages-unseen')).toBeVisible()
    })
  })
})
