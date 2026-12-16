import type { Page } from '@playwright/test'
import { completeQuiz } from './content'
import { approvedSponsor, decideReview, openSection, publicationIdIn, publicationOf, saveAndCheck, typeTime } from './publishing'
import { expect, openArea, prepareQuizbuks, searchPublications, signIn, test, unique } from './support'

/**
 * Publishing in the sponsor console (docs/quizbuks/plans/QP-pages.md, QP3b): an approved sponsor's quiz version through
 * the draft's sections, every problem listed before submitting, the review sent back with a reason and submitted
 * again, withdrawn and submitted again, approved by the administrator and live; then paused, resumed, copied and the
 * copy deleted. Amounts are Kudos throughout.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** Waits until the page shows the publication in a state, reloading as the server moves it (approval events). */
async function untilStatus(page: Page, status: string) {
  await expect.poll(async () => {
    await page.reload()
    const shown = page.getByTestId('publication-view').or(page.getByTestId('publication-wizard'))
    await expect(shown).toBeVisible()
    // Q119p (S11): a draft's head says 「草稿 · 已自动保存」, not a state badge; the page itself is the draft's.
    if (await page.getByTestId('publication-wizard').isVisible()) return 'DRAFT'
    return page.getByTestId('publication-view').getAttribute('data-status')
  }, { message: `the publication is ${status}`, timeout: 30_000 }).toBe(status)
}

/** Submits the draft from its check, confirming. */
async function submit(page: Page) {
  await expect(page.getByTestId('publication-ready')).toBeVisible()
  await page.getByTestId('publication-submit').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click()
  await expect(page.getByTestId('publication-view')).toHaveAttribute('data-status', 'PENDING_REVIEW')
}

test('a Sponsor publishes a quiz version through review and runs the publication', async ({ page, request }) => {
  const { email, token } = await approvedSponsor(request, 'Penny')
  const quiz = await completeQuiz(request, token, { title: unique('Publish me '), questions: 2 })
  const name = unique('Spring run ')

  await signIn(page, '/sponsor/', email)
  await expect(page.getByTestId('today-status')).toBeVisible()
  await openArea(page, 'publications')
  await expect(page.getByTestId('publication-list')).toBeVisible()
  // S8e: no publication yet: the empty card's button (the head has no 新建发布 then).
  await page.getByTestId('new-publication').or(page.getByTestId('publications-empty-new')).click()

  // 1. The quiz version: the newest is chosen with the quiz; a pass mark of 2.
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'quiz')
  await page.getByTestId('publication-quiz').click()
  await page.getByPlaceholder('Search your quizzes').fill(quiz.title)
  await page.getByRole('option', { name: new RegExp(quiz.title) }).click()
  await expect(page.getByTestId('publication-version')).toContainText(`Version ${quiz.versionNo}: 2 questions, full score 2`)
  await page.getByTestId('publication-pass-score').fill('2')
  // Q119p (S11): the draft saves by itself; the first save opens it at its own address.
  await expect(page).toHaveURL(/\/sponsor\/publications\/[^/?]+\?section=/, { timeout: 10_000 })
  const publicationId = publicationIdIn(page)
  await openSection(page, 'name')
  await page.getByTestId('publication-name').fill(name)

  // 2. From a minute ago for a week.
  await openSection(page, 'time')
  await typeTime(page, 'publication-start', new Date(Date.now() - 60_000))
  await typeTime(page, 'publication-end', new Date(Date.now() + 7 * 86_400_000))

  // 3. Tiers with a gap at score 1.
  await openSection(page, 'reward')
  await page.getByTestId('tier-add').click()
  const tiers = page.getByTestId('tier')
  await tiers.nth(0).getByTestId('tier-to').fill('0')
  await tiers.nth(0).getByTestId('tier-reward').fill('0')
  await page.getByTestId('tier-add').click()
  await expect(tiers.nth(1).getByTestId('tier-from')).toHaveValue('1')
  await tiers.nth(1).getByTestId('tier-from').fill('2')
  await tiers.nth(1).getByTestId('tier-reward').fill('50')
  await page.getByTestId('publication-budget').fill('1000')
  await page.getByTestId('publication-max-winners').fill('10')

  // 4. Everyone, with no matching conditions (Q47).
  await openSection(page, 'audience')
  // Q119p (S11): the regions are a condition row, added from 「＋ 加条件」 and ticked from its chip.
  await page.getByTestId('audience-regions-on').click()
  await page.getByTestId('audience-regions-values').click()
  await page.getByTestId('publication-regions').getByRole('checkbox', { name: 'Global' }).click()
  await page.keyboard.press('Escape')

  // 5. Every problem at once (here: the gap), and no submitting until it is gone.
  await saveAndCheck(page)
  await expect(page.getByTestId('publication-problems')).toContainText('No tier covers the scores 1 to 1')
  // Q119p (S11): 「提交审核」 with something still to do opens the check rather than submitting.
  await expect(page.getByTestId('publication-ready')).toHaveCount(0)
  await page.getByTestId('publication-submit').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'check')
  await openSection(page, 'reward')
  await tiers.nth(0).getByTestId('tier-to').fill('1')
  await saveAndCheck(page)
  await expect(page.getByTestId('publication-ready')).toBeVisible()
  // P29b (S11c): at most 10 winners of 50 Kudos is set aside, within the budget of 1,000 the reward's line names.
  await expect(page.locator('[data-testid="check-reserve-row"][data-kind="reward"]')).toContainText('500 Kudos')
  await expect(page.locator('[data-testid="check-recap-row"][data-section="reward"]')).toContainText('1,000 Kudos')
  await expect(page.getByTestId('publication-check')).not.toContainText('JPY')
  await submit(page)

  // Sent back with a reason: a draft again, the reason shown in the list and on the draft.
  await decideReview(request, token, publicationId, 'REJECT', 'Please name the brand in the title.')
  await untilStatus(page, 'DRAFT')
  await expect(page.getByTestId('publication-sent-back-reason')).toContainText('Please name the brand in the title.')
  await page.getByRole('link', { name: 'Publications' }).first().click()
  const row = page.getByTestId('publication-row').filter({ hasText: name })
  await expect(row.getByTestId('publication-sent-back')).toBeVisible()
  await row.getByTestId('publication-link').click()
  await openSection(page, 'name')
  await page.getByTestId('publication-name').fill(`${name} by Penny Co`)
  await saveAndCheck(page)
  await submit(page)

  // Withdrawn from review (asked first): a draft again, then submitted once more.
  await page.getByTestId('publication-withdraw').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click()
  await expect(page.getByTestId('publication-wizard')).toBeVisible()
  await saveAndCheck(page)
  await submit(page)

  // Approved by the administrator: it started a minute ago, so it is live.
  await decideReview(request, token, publicationId, 'APPROVE')
  await untilStatus(page, 'LIVE')
  // S0i (PubLive): that it is frozen is behind the title's ⓘ.
  await page.getByTestId('publication-frozen-note').hover()
  await expect(page.getByTestId('publication-frozen-note-bubble')).toContainText('Once submitted, the content no longer changes')
  await page.mouse.move(0, 0)
  expect((await publicationOf(request, token, publicationId)).status).toBe('LIVE')

  // Paused and resumed, each asked first.
  await page.getByTestId('publication-pause').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByTestId('publication-view')).toHaveAttribute('data-status', 'PAUSED')
  await page.getByTestId('publication-resume').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByTestId('publication-view')).toHaveAttribute('data-status', 'LIVE')

  // The list (Q119a: under "Running"): nobody has answered yet, every prize left.
  await page.getByRole('link', { name: 'Publications' }).first().click()
  const live = page.getByTestId('publication-group-live').getByTestId('publication-row').filter({ hasText: name })
  await expect(live).toHaveAttribute('data-status', 'LIVE')
  await expect(live).toContainText(quiz.title)
  await expect(live.getByTestId('publication-answered')).toContainText('Nobody has passed yet')
  await expect(live.getByTestId('publication-left')).toContainText('1,000 / 1,000 Kudos budget left')

  // A copy is a new draft with the same policy; deleting it (asked first) leaves the original.
  await live.getByTestId('publication-link').click()
  // Q102: it opens on its check, from the next hour for as many days as the original.
  // S-4 (S12): 「复制成新发布」 is in the head's 「···」; the version is named by its number.
  await page.getByTestId('publication-more').click()
  // The dialog takes the next hour when it opens: after this moment (not after "now" at the end: the hour may turn
  // meanwhile, and the start is then this hour, already begun).
  const beforeCopy = Date.now()
  await page.getByTestId('publication-copy').click()
  await expect(page.getByTestId('transfer-version')).toContainText(`Version ${quiz.versionNo}`)
  await page.getByTestId('transfer-name').fill(`${name} again`)
  await page.getByTestId('publication-copy-confirm').click()
  await expect(page.getByTestId('publication-wizard')).toContainText(`${name} again`)
  const copyId = publicationIdIn(page)
  expect(copyId).not.toBe(publicationId)
  const copy = await publicationOf(request, token, copyId)
  expect(copy.status).toBe('DRAFT')
  expect(Number(copy.passScore)).toBe(2)
  const copyStart = Date.parse(String(copy.startAt))
  const HOUR = 60 * 60 * 1000
  expect(copyStart % HOUR).toBe(0)
  expect(copyStart).toBeGreaterThan(beforeCopy)
  expect(copyStart).toBeLessThanOrEqual(Math.floor(Date.now() / HOUR) * HOUR + HOUR)
  // Q119p (S10): a draft is deleted from its row's 「···」 on the list.
  await page.goto('/sponsor/publications')
  await searchPublications(page, `${name} again`)
  await expect(page.getByTestId('publication-row')).toHaveCount(1)
  const copyRow = page.locator(`[data-testid="publication-row"][data-publication="${copyId}"]`)
  await copyRow.getByTestId('publication-menu').click()
  await page.getByTestId('publication-menu-delete').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(copyRow).toHaveCount(0)
  await searchPublications(page, name)
  await expect(page.getByTestId('publication-row')).toHaveCount(1)
  await expect(page.getByTestId('publication-row')).toHaveAttribute('data-publication', publicationId)

  // Q102: its settings export to a file (importing them was removed with Q119g, as no board has it).
  await page.getByTestId('publication-row').getByTestId('publication-link').click()
  const downloading = page.waitForEvent('download')
  await page.getByTestId('publication-more').click()
  await page.getByTestId('publication-export').click()
  expect((await downloading).suggestedFilename()).toMatch(/\.json$/)
})
