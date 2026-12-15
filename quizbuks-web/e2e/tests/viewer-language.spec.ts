import type { APIRequestContext } from '@playwright/test'
import { boardShot } from './boards'
import { fundedSponsor, taker, untilLive } from './play'
import { publishedPage, savedBasics } from './sponsor-pages'
import { adminToken, expect, prepareQuizbuks, run, signIn, test } from './support'

/*
 * The three languages, package 1 (2026-12-14): what a taker reads is in their interface language, else in its author's
 * original, never in a fixed order of languages. The Sponsor page's 往来 shows it: a publication written in Chinese
 * and translated into English is named in English to an English reader, one in Chinese only stays Chinese; a Japanese
 * reader, with no Japanese for either, reads both in Chinese (the original), not in English.
 */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A live publication of a one-question quiz written in Chinese, offered in English too when `english` is given. */
async function chinesePublication(request: APIRequestContext, sponsor: { token: string; balance: number },
  name: string, english: { name: string } | null) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: name, language: 'zh',
    timeLimitSec: 300 })
  const quizId = String(quiz.quizId)
  const question = await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: '哪一个对？', points: 1,
    options: [{ text: '对', correct: true }, { text: '不对' }] })
  if (english) {
    const [right, wrong] = question.partIds as string[]
    await run(request, sponsor.token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['en'] })
    await run(request, sponsor.token, 'QB_TRANSLATION_SAVE', { quizId, language: 'en', entries: [
      { key: 'quiz.title', text: english.name },
      { key: `question:${question.itemId}.stem`, text: 'Which is right?' },
      { key: `option:${right}.text`, text: 'Right' },
      { key: `option:${wrong}.text`, text: 'Wrong' }] })
  }
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }],
    languages: english ? ['zh', 'en'] : ['zh'],
    ...(english ? { translations: { en: { name: english.name } } } : {}),
  })
  const publicationId = String(saved.publicationId)
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

/** The taker answers the one question right. */
async function pass(request: APIRequestContext, token: string, publicationId: string) {
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const submitted = await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
    answers: questions.map((q) => ({ questionNo: q.no,
      selected: q.options.filter((o) => ['对', 'Right'].includes(o.text)).map((o) => o.no) })) })
  expect(submitted.passed).toBe(true)
}

test('the 往来 name each publication in the taker\'s interface language, else in its original', async ({
  page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await savedBasics(request, sponsor.token, { displayName: '林', company: '云岭茶舍（样板）', intro: '做茶十二年。',
    avatar: null })
  const handle = await publishedPage(request, sponsor.token, '山头的味道，寄到你手上。')
  const both = await chinesePublication(request, sponsor, '怎样推荐朋友', { name: 'How to refer a friend' })
  const chineseOnly = await chinesePublication(request, sponsor, '只有中文的问答', null)
  const me = await taker(request, 'Lin')
  await untilLive(request, me.token, both)
  await untilLive(request, me.token, chineseOnly)
  await pass(request, me.token, both)
  await pass(request, me.token, chineseOnly)

  await signIn(page, '/taker/', me.email)
  for (const [language, named] of [['en', ['How to refer a friend', '只有中文的问答']],
    ['ja', ['怎样推荐朋友', '只有中文的问答']]] as const) {
    // The account's language is the interface's (D99): set it as the language switch does, then open the page.
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${me.token}` },
      data: { locale: language } })
    expect(saved.ok(), await saved.text()).toBe(true)
    await page.goto(`/taker/s/${handle}?tab=record`)
    const site = page.getByTestId('sponsor-page')
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    for (const name of named) {
      await expect(site.getByTestId('site-event').filter({ hasText: name })).toHaveCount(1)
    }
    if (language === 'en') {
      await expect(site.getByTestId('site-event').filter({ hasText: '怎样推荐朋友' })).toHaveCount(0)
    } else {
      await expect(site.getByTestId('site-event').filter({ hasText: 'How to refer a friend' })).toHaveCount(0)
    }
    await boardShot(page, `Record (${language})`, `Record-${language}-390.png`, { fullPage: true })
  }
})

test('the answered list and the publication page name the company in the taker\'s language, else as written '
  + '(package 3)', async ({ page, request }) => {
  test.setTimeout(300_000)
  // A Chinese sponsor whose company has English but no Japanese: English readers see the English, Japanese readers the
  // Chinese original (no fixed order of languages), Chinese readers the original.
  const company = `云岭茶舍${Date.now() % 100_000}`
  const sponsor = await fundedSponsor(request, company, { language: 'zh',
    companyNames: { en: { text: `Yunling Teahouse ${company.slice(4)}` } } })
  const both = await chinesePublication(request, sponsor, '云岭的茶', { name: 'Yunling tea' })
  const me = await taker(request, 'Lin')
  await untilLive(request, me.token, both)
  await pass(request, me.token, both)

  await signIn(page, '/taker/', me.email)
  for (const [language, name, named] of [['en', 'Yunling tea', `Yunling Teahouse ${company.slice(4)}`],
    ['ja', '云岭的茶', company], ['zh', '云岭的茶', company]] as const) {
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${me.token}` },
      data: { locale: language } })
    expect(saved.ok(), await saved.text()).toBe(true)
    await page.goto('/taker/history')
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    const row = page.getByTestId('history-row').filter({ hasText: name })
    await expect(row).toHaveCount(1)
    await expect(row.getByTestId('history-meta')).toContainText(named)
    await boardShot(page, `History (${language})`, `History-${language}-390.png`)
    await page.goto(`/taker/p/${both}`)
    await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
    await expect(page.getByText(named, { exact: false }).first()).toBeVisible()
    await boardShot(page, `Publication (${language})`, `Publication-${language}-390.png`)
  }
})

test('the app settings have no switch for other languages\' quizzes (2026-12-15)', async ({ page, request }) => {
  test.setTimeout(120_000)
  await prepareQuizbuks(request)
  const me = await taker(request, 'Settings')
  await page.setViewportSize({ width: 393, height: 852 })
  await signIn(page, '/taker/', me.email)
  await page.goto('/taker/account/preferences')
  await expect(page.getByTestId('prefs-currency')).toBeVisible()
  await expect(page.getByTestId('prefs-sound')).toBeVisible()
  await expect(page.getByTestId('prefs-others')).toHaveCount(0)
  await boardShot(page, '㉜ SetApp (no Quiz languages switch)', 'Settings-preferences-393.png')
})
