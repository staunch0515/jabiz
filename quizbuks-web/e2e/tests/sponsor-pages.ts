import type { APIRequestContext } from '@playwright/test'
import { adminToken, expect, rows, run, unique } from './support'
import { reviewerFor } from './operators'

/*
 * A sponsor's published page (Q60a) and a live publication of theirs, for the tests of the start page's and the
 * result's sponsor row and of the page itself (2026-11-28).
 */

/**
 * Q119k (board S33): an approved Sponsor's name, logo and introduction, saved and, when they change, approved by the
 * operator's reviewer; returns once Takers see them (the approval's result runs after the decision).
 */
export async function savedBasics(request: APIRequestContext, token: string, input: Record<string, unknown>) {
  const saved = await run(request, token, 'QB_SPONSOR_PROFILE_SAVE', input)
  if (saved.approval !== 'PENDING') return
  await run(request, await reviewerFor(request, token), 'APPROVAL_DECIDE', { requestId: saved.approvalRequestId,
    decision: 'APPROVE' })
  await expect.poll(async () => {
    const [own] = await rows(request, token, 'urn:jabiz:dataset:sponsor:QbSponsor', [])
    return own?.attributes.changeStatus ?? null
  }, { message: 'the change is in effect', timeout: 30_000 }).toBeNull()
}

/** The sponsor's page, published through its review, with the given slogan; returns its handle. */
export async function publishedPage(request: APIRequestContext, token: string, slogan: string) {
  const handle = `row-${unique('').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-20)}`
  await run(request, token, 'QB_SPONSOR_PAGE_SAVE', { handle, language: 'en', headline: slogan,
    website: 'https://example.com/shop' })
  const submitted = await run(request, token, 'QB_SPONSOR_PAGE_SUBMIT', {})
  if (submitted.status === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => (await request.get(`/api/public/queries/qb.public.sponsor-page?p.handle=${handle}`))
    .json().then((body) => (body.items ?? []).length), { message: 'the page is published', timeout: 30_000 }).toBe(1)
  return handle
}

/**
 * Waits until the page's public list of quizzes open now (`qb.public.sponsor-page-publications`, what the mini site
 * reads) has every one of the named publications. `livePublication` returns once the review is decided; the card goes
 * live when the approval's result runs after it, so a page opened at once could say "No quiz is open now" (seen in
 * CI on #852, #857 and #865). The server answers the template afresh each time (its 60 seconds are only `max-age`).
 */
export async function untilOnPage(request: APIRequestContext, handle: string, names: readonly string[]) {
  await expect.poll(async () => {
    const response = await request.get('/api/public/queries/qb.public.sponsor-page-publications',
      { params: { 'p.handle': handle, limit: '50', count: 'false' } })
    if (!response.ok()) return []
    const listed = ((await response.json()).items ?? []).map((row: { name?: string }) => row.name)
    return names.filter((name) => !listed.includes(name))
  }, { message: 'the publications are on the page', timeout: 60_000 }).toEqual([])
}

/** A live publication of a one-question quiz of the sponsor's. */
/**
 * A live public publication of the sponsor's; `extra` adds to its save (Q115: its own `cover`), `quizExtra` to its
 * quiz's (Q121c: `language: 'zh'`, for a feed read in Chinese); `video` a video link of the quiz's (Q122a2: the search
 * row's length, which the card keeps only for a video to watch before answering, `watchToAnswer`).
 */
export async function livePublication(request: APIRequestContext, sponsor: { token: string; balance: number }, name: string,
  extra: Record<string, unknown> = {}, quizExtra: Record<string, unknown> = {}, video?: { url: string; durationSec: number; watchToAnswer?: boolean },
  audience?: Record<string, unknown>[]) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: `${name} quiz`, timeLimitSec: 300, ...quizExtra })
  const quizId = quiz.quizId as string
  if (video) {
    await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: name, ...video })
  }
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which bread?', points: 1,
    options: [{ text: 'Rye', correct: true }, { text: 'None' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }],
    ...extra,
  })
  const publicationId = saved.publicationId as string
  // Who may see it (Q47, Q119d): the conditions, set on the draft before it is submitted.
  if (audience) await run(request, sponsor.token, 'QB_PUBLICATION_AUDIENCE_SAVE', { publicationId, criteria: audience })
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}
