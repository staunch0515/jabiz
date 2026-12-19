import { readFileSync } from 'node:fs'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { boardShot } from './boards'
import { query, upload } from './content'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { publicationOf } from './publishing'
import { publishedPage, savedBasics } from './sponsor-pages'
import { operatorTree } from './tree'
import { adminToken, expect, expectAccessible, prepareQuizbuks, rememberParams, run, setControlledParam, signIn,
  test } from './support'

/*
 * Q126 (operations.md §7.67): the official Sponsor's study quiz that gives nothing may be tried again after a fail. The
 * fail shows the count only (board ㉕+f with the quiz's name in place), the detail page offers 再挑战, and the pass shows
 * the explanations as any pass. In Chinese at 390 px, for the pull request's table.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

let restore: (() => Promise<void>) | undefined
test.afterEach(async () => {
  await restore?.()
  restore = undefined
})

const OFFICIAL_OWNER = 'qb.achievement.official-owner'
const NAME = '平台规则入门'
const EN_NAME = 'Platform rules: the basics'
const EN_VIDEO = 'The platform in three minutes'
const JA_NAME = 'プラットフォームのルール入門'

/** A map of one node, 平台规则入门, which passing the study quiz lights (a quiz bound to a node may give nothing). */
async function studyMap(request: APIRequestContext, token: string) {
  const name = { zh: '好好学习吧学习图', en: 'Platform study' }
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name, nodes: [{ key: 'rules', name: { zh: '平台规则入门', en: 'Platform rules' },
      condition: { op: 'ALL', items: [{ passed: true }] } }] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), nodeId: (saved.nodeIds as Record<string, string>).rules }
}

/**
 * Five questions of ten points, 40 of 50 to pass, a video to watch again, and no reward of any kind: every tier 0,
 * bound to the map's node (what passing gives); a budget is required but never spent.
 */
async function studyQuiz(request: APIRequestContext, token: string, english = false, japanese = false,
  vertical = false) {
  const map = await studyMap(request, token)
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title: NAME, language: 'zh',
    intro: '用五道题认识平台的基本规则：知识问答、学分与奖品。', timeLimitSec: 300, shuffleQuestions: false })
  const quizId = quiz.quizId as string
  const video = await run(request, token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: '三分钟看懂平台',
    url: vertical ? 'https://www.youtube.com/shorts/dQw4w9WgXcQ' : 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    durationSec: 185 })
  for (let no = 1; no <= 5; no++) {
    await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 10,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  if (english) {
    // Translated in full into English: the questions "Question N", the options True and False.
    await run(request, token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['en'] })
    const entries: { key: string; text: string }[] = [{ key: 'quiz.title', text: EN_NAME },
      { key: 'quiz.intro', text: 'Five questions on the platform\'s rules.' }]
    for (const row of await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'en' })) {
      entries.push({ key: `question:${String(row.questionId)}.stem`, text: `Question ${String(row.stem).replace(/\D/g, '')}` })
      const options = (typeof row.options === 'string' ? JSON.parse(row.options) : row.options) as { optionId: string }[]
      options.forEach((option, i) => entries.push({ key: `option:${option.optionId}.text`, text: i === 0 ? 'True' : 'False' }))
    }
    await run(request, token, 'QB_TRANSLATION_SAVE', { quizId, language: 'en', entries })
    // The video's English version (a material's language version, D-Q73-5).
    await run(request, token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: EN_VIDEO,
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', variantOf: video.itemId, language: 'en' })
  }
  if (japanese) {
    // Translated in full into Japanese too (the video falls back to the base's, D-Q73-5).
    await run(request, token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: english ? ['en', 'ja'] : ['ja'] })
    const entries: { key: string; text: string }[] = [{ key: 'quiz.title', text: JA_NAME },
      { key: 'quiz.intro', text: 'プラットフォームのルールを五問で。' }]
    for (const row of await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'ja' })) {
      entries.push({ key: `question:${String(row.questionId)}.stem`, text: `第${String(row.stem).replace(/\D/g, '')}問` })
      const options = (typeof row.options === 'string' ? JSON.parse(row.options) : row.options) as { optionId: string }[]
      options.forEach((option, i) => entries.push({ key: `option:${option.optionId}.text`, text: i === 0 ? '正' : '誤' }))
    }
    await run(request, token, 'QB_TRANSLATION_SAVE', { quizId, language: 'ja', entries })
  }
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId, name: NAME,
    ...(english && japanese ? { languages: ['zh', 'en', 'ja'], translations: { en: { name: EN_NAME }, ja: { name: JA_NAME } } }
      : english ? { languages: ['zh', 'en'], translations: { en: { name: EN_NAME } } } : {}),
    regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 30 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 40, budgetCap: 1_000,
    maxWinners: 100_000, treeId: map.treeId, treeNodeId: map.nodeId,
    tiers: [{ fromScore: 0, toScore: 50, reward: 0 }] })
  expect(saved.problems).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

/**
 * Which file the one picture in `scope` is, once loaded (`FileImage`'s `data-file-id`: each page fetches its own copy,
 * so the address differs): two pages show the official Sponsor's one avatar exactly when these are equal.
 */
async function pictureOf(scope: Locator) {
  const image = scope.locator('img[data-file-id]').first()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  return image.getAttribute('data-file-id')
}

/** Answers the five questions through the player, `right` of them right, and submits. */
async function answer(page: Page, right: number) {
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
  for (let no = 1; no <= 5; no++) {
    await expect(page.getByTestId('play-question')).toContainText(`第 ${no} 题`)
    await page.getByTestId('play-option').filter({ hasText: no <= right ? '对' : '错' }).click()
    if (no < 5) await page.getByTestId('play-next').click()
  }
  await page.getByTestId('play-submit').click()
  await page.getByTestId('play-confirm-submit').click()
  await expect(page).toHaveURL(/\/result\/[^/]+$/)
}

test.describe('the official study quiz tried again (Q126), at 390 px in Chinese', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('a fail shows the count only and offers 再挑战; the pass shows the explanations', async ({ page, request }) => {
    test.setTimeout(300_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const official = await fundedSponsor(request, '好好学习吧')
    const publicationId = await studyQuiz(request, official.token)
    // The publisher becomes the official Sponsor; put back afterwards (nobody's, when nobody was).
    restore = await rememberParams(request, [{ key: OFFICIAL_OWNER, absent: crypto.randomUUID() }])
    const owner = String((await publicationOf(request, official.token, publicationId)).publisherId)
    await setControlledParam(request, OFFICIAL_OWNER, owner, { type: 'text', maxLength: 36 })
    const me = await taker(request, 'Retake')
    await untilLive(request, me.token, publicationId)

    // No YouTube here: the player is a blank page (axe checks our page, not the player's).
    await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Player</title></html>' }))
    await signIn(page, '/taker/', me.email)
    await page.goto(`/taker/p/${publicationId}`)
    await page.getByTestId('detail-start').click()
    await answer(page, 3)

    // ㉕+f: the count, how far from the pass, 再挑战 and 重看视频; no answers, no explanations.
    await expect(page.getByTestId('result-score')).toHaveText('30 / 50 分 · 没合格')
    await expect(page.getByTestId('result-score-line')).toContainText('答对 3 题 · 40 分合格')
    await expect(page.getByTestId('result-retake')).toContainText('差 10 分合格')
    await expect(page.getByTestId('result-retake')).toContainText('可以重看视频，再挑战一次；次数不限')
    await expect(page.getByTestId('result-retake-start')).toHaveText('再挑战')
    await expect(page.getByTestId('result-retake-video')).toHaveText('重看视频')
    await expect(page.getByTestId('result-review')).toHaveCount(0)
    await expectAccessible(page, 'app result of a fail that may be retaken')
    await boardShot(page, '㉕+f 不合格（官方学习问答）', 'RetakeFail-390.png')

    // The detail page: 再挑战 in place of the result.
    await page.getByTestId('result-retake-video').click()
    await expect(page.getByTestId('detail-retake')).toHaveText('再挑战')
    await expect(page.getByTestId('detail-answered')).toHaveCount(0)
    await expect(page.getByTestId('detail-retake-note')).toHaveText('上次没合格，可以再挑战。')
    await expect(page.getByTestId('detail-rule-tries')).toContainText('没合格可以再挑战，次数不限')
    await expectAccessible(page, 'app detail of a fail that may be retaken')
    await boardShot(page, '详情页「再挑战」', 'RetakeDetail-390.png')

    // The next round, passed: the result and the explanations as any pass.
    await page.getByTestId('detail-retake').click()
    await answer(page, 5)
    await expect(page.getByTestId('result-score')).toHaveText('50 / 50 分 · 合格')
    await expect(page.getByTestId('result-retake')).toHaveCount(0)
    await expect(page.getByTestId('result-review')).toBeVisible()
    // What passing gives (③): the node lit, once the event is delivered.
    await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
    // Board ③: what the pass gave, without "这次没有奖励" above the lit skill point.
    await expect(page.getByTestId('result-reward-card')).not.toContainText('没有奖励')
    await boardShot(page, '合格（官方学习问答）', 'RetakePass-390.png')
    await page.getByTestId('result-review').click()
    await expect(page.getByTestId('review-question')).toHaveCount(5)
    await boardShot(page, '合格后的答案解析', 'RetakeReview-390.png')

    // Passed: no 再挑战 any more.
    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.getByTestId('detail-answered')).toBeVisible()
    await expect(page.getByTestId('detail-retake')).toHaveCount(0)
  })
})

/*
 * The requester's rule (main session 2026-12-15, found on staging): once the interface language is chosen, everything
 * follows it. A fail in Chinese, the interface switched to English: the page and the next round are in English, not in
 * the failed attempt's Chinese.
 */
test.describe('再挑战 in the language chosen since', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 393, height: 852 }, hasTouch: true })

  test('a retake is shown and started in the interface language now, not the failed attempt\'s', async ({ page, request }) => {
    test.setTimeout(300_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const official = await fundedSponsor(request, '好好学习吧')
    const publicationId = await studyQuiz(request, official.token, true)
    restore = await rememberParams(request, [{ key: OFFICIAL_OWNER, absent: crypto.randomUUID() }])
    const owner = String((await publicationOf(request, official.token, publicationId)).publisherId)
    await setControlledParam(request, OFFICIAL_OWNER, owner, { type: 'text', maxLength: 36 })
    const me = await taker(request, 'Retake language')
    await untilLive(request, me.token, publicationId)
    await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Player</title></html>' }))

    await signIn(page, '/taker/', me.email)
    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.getByText(NAME).first()).toBeVisible()
    await page.getByTestId('detail-start').click()
    await answer(page, 3)
    await expect(page.getByTestId('result-retake-start')).toHaveText('再挑战')

    // The interface in English from now on.
    await page.goto('/taker/account/language')
    await page.getByTestId('language-en').click()
    await expect(page.getByTestId('language-en')).toHaveAttribute('data-state', 'checked')

    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.getByTestId('detail-retake')).toHaveText('Challenge again')
    await expect(page.getByText(EN_NAME).first()).toBeVisible()
    await expect(page.getByText(NAME)).toHaveCount(0)
    await expect(page.getByText(EN_VIDEO).first()).toBeVisible()
    await expect(page.getByText('三分钟看懂平台')).toHaveCount(0)
    await boardShot(page, 'Retake in the language chosen since (393)', 'RetakeLanguage-393.png')

    await page.getByTestId('detail-retake').click()
    await expect(page).toHaveURL(/\/play\/[^/]+$/)
    await expect(page.getByTestId('play-question')).toContainText('Question 1')
  })
})

/*
 * The main session's two findings on staging (2026-12-15): the official Sponsor's quiz is headed with the platform's
 * mark on its answering page and its map as on its detail and result pages (one source, never a letter); and the
 * result of an attempt answered in Chinese, the interface switched since, names the quiz in the interface language.
 */
test.describe('the official quiz\'s picture and its result in the language chosen since', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 393, height: 852 }, hasTouch: true })

  test('the official Sponsor\'s avatar on every page, the result and 已答 in the interface language now', async ({
    page, request }) => {
    test.setTimeout(360_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const official = await fundedSponsor(request, '好好学习吧')
    // Two identities (the requester, 2026-12-15: 「平台用的保持方形。作为发起方用的使用圆形。」): the official Sponsor
    // is a Sponsor, its picture its avatar in a circle on every page, as any Sponsor's; the first launch writes it (the
    // mark drawn for a circle, the file used here). Only what the platform owns is the square mark.
    const avatar = await upload(request, official.token, 'qb.sponsor-avatar', 'avatar.jpg', 'image/jpeg', readFileSync(
      new URL('../../../docs/quizbuks/first-launch-sample/sponsors/official/images/avatar.jpg', import.meta.url)))
    await savedBasics(request, official.token, { displayName: '好好学习吧', company: '好好学习吧平台官方',
      intro: '用知识问答认识平台。', avatar })
    // A vertical video: the post is in the home's video mode too (the shorts page).
    const publicationId = await studyQuiz(request, official.token, true, true, true)
    restore = await rememberParams(request, [{ key: OFFICIAL_OWNER, absent: crypto.randomUUID() }])
    const owner = String((await publicationOf(request, official.token, publicationId)).publisherId)
    await setControlledParam(request, OFFICIAL_OWNER, owner, { type: 'text', maxLength: 36 })
    const handle = await publishedPage(request, official.token, '好好学习，天天向上。')
    const me = await taker(request, 'Official avatar')
    await untilLive(request, me.token, publicationId)
    await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Player</title></html>' }))

    await signIn(page, '/taker/', me.email)
    // ①: the home's post of the official Sponsor, headed with its avatar in a circle.
    await page.goto(`/taker/?q=${encodeURIComponent(NAME)}`)
    const post = page.getByTestId('feed-card').filter({ hasText: NAME }).first()
    const home = await pictureOf(post)
    expect(home).toBe(avatar)
    await expect(post.getByTestId('brand-mark')).toHaveCount(0)
    await post.scrollIntoViewIfNeeded()
    await boardShot(page, '① 首页的官方卡片（官方发起方的头像）', 'OfficialHome-zh-393.png')
    // ⑤: the video mode on it.
    await page.goto(`/taker/?q=${encodeURIComponent(NAME)}&video=${publicationId}`)
    const short = page.getByTestId('shorts-viewer').locator('[data-testid="shorts-screen"][data-current]')
    await expect(short).toHaveAttribute('data-publication', publicationId)
    expect(await pictureOf(short)).toBe(home)
    await expect(short.getByTestId('brand-mark')).toHaveCount(0)
    await boardShot(page, '⑤ 短视频页的官方（官方发起方的头像）', 'OfficialShorts-zh-393.png')

    // ㊹b: its detail page (a quiz of the platform's map): the publishing Sponsor's avatar, 「全部圆形（发起方）」.
    await page.goto(`/taker/p/${publicationId}`)
    const author = page.getByTestId('detail-author-row')
    expect(await pictureOf(author)).toBe(home)
    await expect(author.getByTestId('brand-mark')).toHaveCount(0)
    // v277: named by its company, as any Sponsor (no 「官方 · 」 before it).
    await expect(author.getByTestId('detail-sponsor')).toHaveText('好好学习吧平台官方')
    await boardShot(page, '㊹b 官方入门问答的详情（官方发起方的头像）', 'OfficialDetail-zh-393.png')
    await page.getByTestId('detail-start').click()
    await expect(page).toHaveURL(/\/play\/[^/]+$/)
    // ⑧: the answering page.
    const head = page.getByTestId('play-head')
    await expect(head.getByTestId('play-sponsor-name')).toBeVisible()
    expect(await pictureOf(head)).toBe(home)
    await expect(head.getByTestId('brand-mark')).toHaveCount(0)
    await boardShot(page, '⑧ 官方的答题页（官方发起方的头像）', 'OfficialPlay-zh-393.png')
    await answer(page, 5)
    await expect(page.getByTestId('result-name')).toHaveText(NAME)
    await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
    const result = page.url()
    // ㉕b (v289 ㊹c): the result's sponsor row under the top bar, the same avatar in a circle.
    const lead = page.getByTestId('result-sponsor-row')
    expect(await pictureOf(lead)).toBe(home)
    await expect(lead.locator('img[data-file-id]').first()).toHaveClass(/rounded-full/)
    await boardShot(page, '合格页（中文，官方发起方的头像）', 'OfficialResult-zh-393.png')

    // ㉑ the official Sponsor's own page (its mini site): the very same picture as on its post.
    await page.goto(`/taker/s/${handle}`)
    const site = page.getByTestId('sponsor-page').getByTestId('lead-avatar')
    expect(await pictureOf(site)).toBe(home)
    await expect(site.getByTestId('brand-mark')).toHaveCount(0)
    await boardShot(page, '㉑ 官方的迷你网站（官方发起方的头像）', 'OfficialSite-zh-393.png')

    // ⑱: the official Sponsor's own map is a Sponsor's (its avatar); the platform's own maps keep the square mark.
    await page.goto('/taker/maps')
    await page.getByTestId('map-tab').filter({ hasText: '好好学习吧学习图' }).click()
    expect(await pictureOf(page.getByTestId('map-owner'))).toBe(home)
    await expect(page.getByTestId('map-owner').getByTestId('brand-mark')).toHaveCount(0)
    await boardShot(page, '⑱ 官方发起方的知识图（官方发起方的头像）', 'OfficialMap-zh-393.png')

    // The interface in English, then Japanese: the result and 已答 name the quiz in it (answered in Chinese).
    for (const [language, name, file] of [['en', EN_NAME, 'en'], ['ja', JA_NAME, 'ja']] as const) {
      await page.goto('/taker/account/language')
      await page.getByTestId(`language-${language}`).click()
      await expect(page.getByTestId(`language-${language}`)).toHaveAttribute('data-state', 'checked')
      await page.goto(result)
      await expect(page.getByTestId('result-name')).toHaveText(name)
      await expect(page.getByText(NAME)).toHaveCount(0)
      await boardShot(page, `Result in ${language} (393)`, `OfficialResult-${file}-393.png`)
      await page.goto('/taker/history')
      await expect(page.getByTestId('history-name').filter({ hasText: name })).toBeVisible()
      await expect(page.getByTestId('history-name').filter({ hasText: NAME })).toHaveCount(0)
      await boardShot(page, `已答 in ${language} (393)`, `OfficialHistory-${file}-393.png`)
    }
  })
})
