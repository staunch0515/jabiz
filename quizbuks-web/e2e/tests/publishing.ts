import type { APIRequestContext, Page } from '@playwright/test'
import { query, sponsor } from './content'
import { contentAdmin } from './legal'
import { expect, PASSWORD, rows, run, tokenOf } from './support'
import { reviewerFor } from './operators'

/*
 * Publishing for the end-to-end tests (docs/quizbuks/plans/Q4-publishing.md): an approved sponsor, a publication's
 * review decided by a member of the Sponsor's operator as the Operator Management System's review queue would, and the times the wizard's fields take.
 */

const SPONSOR_DATASET = 'urn:jabiz:dataset:sponsor:QbSponsor'
const PUBLICATIONS = 'urn:jabiz:dataset:sponsor:QbPublication'

/** A sponsor whose onboarding their operator approved (F-S1): they may submit publications. */
export async function approvedSponsor(request: APIRequestContext, name = 'Pia') {
  const made = await sponsor(request, name)
  const applied = await run(request, made.token, 'QB_SPONSOR_APPLY', { displayName: name,
    company: `${name} Co`, acceptTerms: true })
  if (applied.approval === 'PENDING') {
    await run(request, await reviewerFor(request, made.token), 'APPROVAL_DECIDE', { requestId: applied.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => (await rows(request, made.token, SPONSOR_DATASET, []))[0]?.attributes.reviewStatus,
    { message: 'the Sponsor is approved', timeout: 30_000 }).toBe('APPROVED')
  return made
}

/**
 * What the Sponsor may pay a reward with (Q22): a content administrator sets the methods (allowing them asks for a
 * verified address, which the first administrator has not).
 */
export async function allowRewardMethods(request: APIRequestContext, sponsorToken: string, methods: string[]) {
  const userId = (await rows(request, sponsorToken, SPONSOR_DATASET, []))[0].attributes.userId as string
  const allower = await tokenOf(request, await contentAdmin(request, 'Rin'), PASSWORD, 'admin')
  await run(request, allower, 'QB_SPONSOR_REWARD_METHODS_SET', { userId, methods, note: 'e2e' })
}

/** A publication of the sponsor's as their dataset has it now. */
export async function publicationOf(request: APIRequestContext, token: string, publicationId: string) {
  const response = await request.get(`/api/datasets/${encodeURIComponent(PUBLICATIONS)}/entities/${publicationId}`,
    { headers: { Authorization: `Bearer ${token}` } })
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()).attributes as Record<string, unknown>
}

/**
 * A member of the Sponsor's operator decides the publication's review (F-S1), as the operator's review queue does:
 * the request the publication waits for, approved or sent back with a reason.
 */
export async function decideReview(request: APIRequestContext, token: string, publicationId: string,
  decision: 'APPROVE' | 'REJECT', reason?: string) {
  const publication = await publicationOf(request, token, publicationId)
  expect(publication.status).toBe('PENDING_REVIEW')
  await run(request, await reviewerFor(request, token), 'APPROVAL_DECIDE', { requestId: publication.approvalRequestId,
    decision, reason: reason ?? null })
}

/**
 * A live publication of the quiz's newest version made through the API as the wizard makes it (for tests about what
 * comes after): open to everyone from a minute ago for a week, two tiers, submitted and approved. The top tier ends at
 * the version's full score (`fullScore`, 2 by default: two questions of a point each), as the server requires.
 */
export async function livePublication(request: APIRequestContext, token: string, quizId: string, name: string,
  fullScore = 2) {
  const versionId = (await query(request, token, 'qb.sponsor.quiz-versions', { quizId }))[0].versionId
  const now = Date.now()
  const saved = await run(request, token, 'QB_PUBLICATION_SAVE', { versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    passScore: 1, budgetCap: 500, maxWinners: 5,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: fullScore, reward: 20 }] })
  const publicationId = saved.publicationId as string
  await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  await decideReview(request, token, publicationId, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, token, publicationId)).status,
    { message: 'the publication is live', timeout: 30_000 }).toBe('LIVE')
  return publicationId
}

/** The publication's key in the page's address (`/sponsor/publications/<id>`). */
export function publicationIdIn(page: Page): string {
  const match = /\/publications\/([^/?]+)/.exec(new URL(page.url()).pathname)
  expect(match, page.url()).not.toBeNull()
  return decodeURIComponent(match![1])
}

/** The sections of a draft (Q119c, S11), in order; a challenge has no `share` or `fees`. */
export type DraftSection = 'quiz' | 'name' | 'time' | 'reward' | 'gain' | 'audience' | 'share' | 'fees' | 'check'

/**
 * Opens a closed section of the draft by its heading (what was typed in the open one is saved quietly first) and
 * waits until it is the open one.
 */
export async function openSection(page: Page, section: DraftSection) {
  const wizard = page.getByTestId('publication-wizard')
  await expect(wizard).toBeVisible()
  if (await wizard.getAttribute('data-section') !== section) await page.getByTestId(`tab-${section}`).click()
  await expect(wizard).toHaveAttribute('data-section', section)
}

/**
 * Saves the draft as it stands and opens its check: the open section's next saves first and moves on only once the
 * save is through, so the check shows what the server found.
 */
export async function saveAndCheck(page: Page) {
  const wizard = page.getByTestId('publication-wizard')
  await expect(wizard).toBeVisible()
  const open = await wizard.getAttribute('data-section')
  if (!open || open === 'check') await openSection(page, 'quiz')
  const from = await wizard.getAttribute('data-section')
  await page.getByTestId('publication-next').click()
  await expect(wizard).not.toHaveAttribute('data-section', from ?? '')
  await openSection(page, 'check')
}

/** A point in time as the date and time fields take it typed: `YYYY-MM-DD HH:mm:ss` in the browser's time zone. */
export function typedTime(at: Date, timeZone = 'Asia/Tokyo'): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at)
}

/** Types a time into a date and time field and leaves it, which reads what was typed. */
export async function typeTime(page: Page, testId: string, at: Date) {
  const field = page.getByTestId(testId)
  await field.fill(typedTime(at))
  await field.press('Tab')
}
