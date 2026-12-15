import { boardShot } from './boards'
import { fundedSponsor, taker, untilLive } from './play'
import { adminToken, expect, prepareQuizbuks, run, signIn, test } from './support'

/*
 * 2026-12-16 (the requester, on a phone, staging): a quiz written in Chinese whose Japanese translation has its own
 * video of the material to watch. Shown in Japanese, the start page led with the Chinese video (the card's) and listed
 * the Japanese one under it: the same advert twice. It leads with the Japanese video, once; in Chinese with the
 * Chinese one, once, as before.
 */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const ZH_VIDEO = 'dQw4w9WgXcQ'
const JA_VIDEO = 'M7lc1UVf-VE'

test('the start page plays the material\'s video once, in the language shown', async ({ page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request, '株式会社サンプル')
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: '吹风机知识小测', language: 'zh',
    timeLimitSec: 300 })
  const quizId = String(quiz.quizId)
  const base = await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: '中文版',
    url: `https://www.youtube.com/watch?v=${ZH_VIDEO}`, watchToAnswer: true, durationSec: 189 })
  const question = await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: '哪一个对？', points: 1,
    options: [{ text: '对', correct: true }, { text: '不对' }] })
  const [right, wrong] = question.partIds as string[]
  await run(request, sponsor.token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['ja'] })
  await run(request, sponsor.token, 'QB_TRANSLATION_SAVE', { quizId, language: 'ja', entries: [
    { key: 'quiz.title', text: 'ドライヤー知識ミニクイズ' },
    { key: `question:${question.itemId}.stem`, text: 'どれが正しい？' },
    { key: `option:${right}.text`, text: '正しい' },
    { key: `option:${wrong}.text`, text: '正しくない' }] })
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: '日本語版',
    url: `https://www.youtube.com/watch?v=${JA_VIDEO}`, variantOf: base.itemId, language: 'ja' })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name: '吹风机知识小测', regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }],
    languages: ['zh', 'ja'], translations: { ja: { name: 'ドライヤー知識ミニクイズ' } },
  })
  const publicationId = String(saved.publicationId)
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  const me = await taker(request, 'Aoi')
  await untilLive(request, me.token, publicationId)

  await signIn(page, '/taker/', me.email)
  for (const [language, shown, other, title] of [['ja', JA_VIDEO, ZH_VIDEO, '日本語版'],
    ['zh', ZH_VIDEO, JA_VIDEO, '中文版']] as const) {
    // The account's language is the interface's (D99): set it as the language switch does, then open the page.
    const locale = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${me.token}` },
      data: { locale: language } })
    expect(locale.ok(), await locale.text()).toBe(true)
    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    // The language shown's video leads, with its title under it; the materials do not list a video again.
    const hero = page.getByTestId('detail-hero')
    await expect(hero).toHaveAttribute('data-video', 'true')
    await expect(page.getByTestId('detail-hero-title')).toHaveText(title)
    await expect(page.getByTestId('material').and(page.locator('[data-kind="VIDEO_LINK"]'))).toHaveCount(0)
    await expect(page.locator(`iframe[src*="${shown}"]`)).toHaveCount(1)
    await expect(page.locator(`iframe[src*="${other}"]`)).toHaveCount(0)
    await boardShot(page, `Start page (${language})`, `start-video-${language}-390.png`)
  }
})
