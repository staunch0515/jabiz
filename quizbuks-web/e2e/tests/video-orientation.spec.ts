import type { APIRequestContext } from '@playwright/test'
import { boardShot } from './boards'
import { contentAdmin } from './legal'
import { operatorWithLead } from './operators'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { boundPublicationOf } from './tree'
import { adminToken, expect, PASSWORD, prepareQuizbuks, run, setControlledParam, signIn, test, tokenOf,
  unique } from './support'
import { UPRIGHT_VIDEO_FILE, videoServer } from './video-server'

/*
 * 2026-12-24 (the requester: 「让所有的视频播放的地方都读取视频的方向」): every place that plays a video file lays it out
 * in the file's own shape, read from its metadata (`qb/videoShape.ts`), whatever the card's `videoVertical` says: an
 * upright file the Sponsor never marked (staging's official quiz) filled a 16:9 box with black above and below in the
 * video mode, and stood as a narrow strip on 成为学者. Outside the video mode an upright video is the home's 9:16, at
 * most 287 px across, at the left (the start page keeps its own board, Q114 D1/M14); in the video mode it fills
 * the screen. Nothing jumps: the page waits for the shape.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

const GATE = 'qb.tree.gate.scholar-node'
const GATE_KIND = { type: 'text', maxLength: 73 }

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
  await setControlledParam(request, GATE, '', GATE_KIND)
})

/** A live publication of the Sponsor's whose quiz's video is `video`, not marked vertical. */
async function unmarked(request: APIRequestContext, sponsor: { token: string; balance: number }, name: string,
  video: string) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: `${name} quiz`, timeLimitSec: 300,
    language: 'zh' })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: 'Upright', url: video })
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'What did it show?', points: 1,
    options: [{ text: 'A song', correct: true }, { text: 'A map' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId, name,
    regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }] })
  expect(saved.problems).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

test('an upright file the Sponsor did not mark: 9:16 at the left on the home, the board box on the start page, the '
  + 'whole screen in the video mode', async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const base = unique('Upright run ')
  const publicationId = await unmarked(request, sponsor, `${base} one`, UPRIGHT_VIDEO_FILE)
  const me = await taker(request, 'Tate')
  await untilLive(request, me.token, publicationId)

  await signIn(page, '/taker/', me.email)
  await searchHome(page, base)
  const post = page.getByTestId('feed-card')
  await expect(post).toHaveCount(1)
  // The home (its first posts' shapes read before they are drawn): the vertical box, at most 287 px, at the left.
  const box = post.locator('.aspect-\\[9\\/16\\]')
  await expect(box).toHaveCount(1)
  const card = (await box.boundingBox())!
  expect(Math.round(card.width)).toBeLessThanOrEqual(287)
  expect(Math.round(card.height)).toBeGreaterThan(Math.round(card.width * 1.7))
  await boardShot(page, 'home, an upright file not marked vertical', 'orientation-home-390.png')

  // The video mode: the page fills the screen (not a 16:9 band with black above and below).
  await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${publicationId}`)
  const current = page.getByTestId('shorts-viewer').locator('[data-current]')
  await expect(current.getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'vertical')
  const stage = (await current.getByTestId('shorts-stage').boundingBox())!
  const video = (await current.getByTestId('shorts-video-box').boundingBox())!
  expect(Math.round(video.height)).toBe(Math.round(stage.height))
  await page.waitForTimeout(800)
  await boardShot(page, 'video mode, an upright file not marked vertical', 'orientation-video-mode-390.png')

  // The start page keeps its confirmed board (Q114 D1, M14): 9:16, at most 70 % of the screen high, centred.
  await page.goto(`/taker/p/${publicationId}`)
  const hero = page.getByTestId('detail-hero')
  await expect(hero).toHaveAttribute('data-vertical', 'true')
  const heroBox = (await hero.boundingBox())!
  const content = (await page.getByTestId('detail').boundingBox())!
  expect(heroBox.height).toBeLessThanOrEqual(844 * 0.7 + 1)
  expect(Math.round(heroBox.height)).toBeGreaterThan(Math.round(heroBox.width * 1.7))
  expect(Math.abs((heroBox.x + heroBox.width / 2) - (content.x + content.width / 2))).toBeLessThanOrEqual(1)
  await boardShot(page, 'start page, an upright file', 'orientation-start-page-390.png')
})

/** The platform's map for Takers with 成为学者 only (as scholar-gate-real.spec.ts makes it). */
async function scholarMap(request: APIRequestContext) {
  const writer = await tokenOf(request, await contentAdmin(request, 'Maps'), PASSWORD, 'admin')
  const name = { zh: unique('好好学习吧技能图 '), en: unique('Platform skills ') }
  const tree = await run(request, writer, 'QB_TREE_CREATE', { ownerKind: 'PLATFORM', subjectKind: 'TAKER', name })
  const saved = await run(request, writer, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name, nodes: [{ key: 'scholar', name: { zh: '成为学者', en: 'Become a scholar' },
      condition: { op: 'ALL', items: [{ passed: true }] } }] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, writer, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
    decision: 'APPROVE' })
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.admin.trees', { headers: { Authorization: `Bearer ${writer}` },
      data: { params: {}, sorts: [{ field: 'treeId', asc: false }], limit: 100 } })
    expect(response.status(), await response.text()).toBe(200)
    return (((await response.json()).items ?? []) as Record<string, unknown>[])
      .find((row) => row.treeId === tree.treeId)?.currentVersionId ?? null
  }, { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), scholar: (saved.nodeIds as Record<string, string>).scholar }
}

test('成为学者 (㊹2) plays an upright file 9:16 at the left, not a strip in a 16:9 box', async ({ page, request }) => {
  test.setTimeout(400_000)
  await videoServer(page)
  const map = await scholarMap(request)
  const operator = await operatorWithLead(request, 'Official')
  await boundPublicationOf(request, operator.sponsorToken, map.treeId, map.scholar, '怎样成为学者',
    { questions: 1, endInMs: 300 * 86_400_000, video: UPRIGHT_VIDEO_FILE })
  const me = await taker(request, '竖')
  try {
    await setControlledParam(request, GATE, `${map.treeId}/${map.scholar}`, GATE_KIND)
    await signIn(page, '/taker/', me.email)
    await page.goto('/taker/become-scholar')
    const video = page.getByTestId('scholar-intro-video')
    await expect(video).toHaveAttribute('data-vertical', 'true')
    const box = (await video.boundingBox())!
    const page390 = (await page.getByTestId('scholar-intro').boundingBox())!
    expect(Math.round(box.width)).toBeLessThanOrEqual(287)
    expect(Math.round(box.height)).toBeGreaterThan(Math.round(box.width * 1.7))
    expect(Math.abs(box.x - page390.x)).toBeLessThanOrEqual(1)
    await page.waitForTimeout(800)
    await boardShot(page, '㊹2 with an upright file', 'orientation-scholar-intro-390.png', { fullPage: true })
  } finally {
    await setControlledParam(request, GATE, '', GATE_KIND)
  }
})
