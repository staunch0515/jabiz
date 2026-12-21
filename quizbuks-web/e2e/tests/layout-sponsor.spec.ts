import { completeQuiz, query } from './content'
import { expectSamePage } from './layout'
import { AUDIT_LANGUAGES, AUDIT_WIDTHS, chooseLanguage, expectLoadsInPlace, serveLocalBuilds, settled } from './layoutWorld'
import { approvedSponsor, livePublication } from './publishing'
import { expect, prepareQuizbuks, run, signIn, test } from './support'

/*
 * The Sponsor's pages keep still (需求方 2026-12-19, 2026-12-20; audit docs/quizbuks/reviews/
 * layout-jump-audit-2026-12-20.md): every console page as it first paints and once its answers are in, and the
 * switches on them (filters, sections, the language of an editor, the AI consultation's drawer), at three widths, in
 * the three languages. Every block is compared (`expectSamePage`). The entry pages (sign-in, sign-up, the mailed
 * links) are layout-stability.spec's.
 */

/** The lists whose length is the content's. */
const LISTS = ['[data-testid=quiz-rows]', '[data-testid=publication-rows]', '[data-testid=publication-groups]',
  '[data-testid=prize-queue]', '[data-testid=conv-list]', '[data-testid=notices-table]', '[data-testid=assets-list]',
  '[data-testid=staff-list]', '[data-slot=data-table]', '[data-testid=questions-list]', '[data-testid=todo-rows]',
  '[data-testid=today-live-rows]', '[data-testid=company-methods-rows]', '[data-testid=bank-list]',
  '[data-testid=money-bills]', '[data-testid=live-hardest]',
  '[data-testid=invited-pubs]', '[data-testid=account-devices]',
  // A row a day: the range's length.
  '[data-testid=trend-table]',
  // The public page's preview is a picture of the taker's page: its height is its content's.
  '[data-testid=s33-preview]']
/**
 * Left for a decision (the audit's "Left"): notices that come above the figures once the server has answered, the
 * money area's 「学分钱包可能不够」 (S25) and the AI credit's low / tax-rate notes. Fixing them changes the boards.
 * (That the AI is free is no longer one: it takes 购买's place in the glance's row, which keeps its height.)
 */
const LEFT = ['[data-testid=money-short-note]',
  '[data-testid=ai-credit-low], [data-testid=ai-credit-tax-unset]']
/** One place drawn by either of two elements: the AI button, on or paused. */
const ALIAS = { '[data-testid=ai-generate], button[data-testid=ai-off]': 'ai-button' }

test.beforeEach(async ({ page, request }) => {
  await serveLocalBuilds(page)
  await prepareQuizbuks(request)
})

async function sponsorWorld(request: Parameters<typeof approvedSponsor>[0]) {
  const made = await approvedSponsor(request, 'Lay')
  const quiz = await completeQuiz(request, made.token, { questions: 2 })
  const live = await livePublication(request, made.token, quiz.quizId, `一片叶子背后的山 ${Date.now() % 10_000}`)
  const versionId = (await query(request, made.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
  const draft = (await run(request, made.token, 'QB_PUBLICATION_SAVE', { versionId, name: `草稿 ${Date.now() % 10_000}`,
    regions: ['GLOBAL'] })).publicationId as string
  return { ...made, quizId: quiz.quizId, live, draft }
}

function pagesOf(world: { quizId: string; live: string; draft: string }) {
  return [
    ['home', '/sponsor/home', 'today'],
    ['quizzes', '/sponsor/quizzes', 'quiz-list'],
    ['quiz editor', `/sponsor/quizzes/${world.quizId}`, 'quiz-editor'],
    // QB2 (boards 1797821444-da09): the question bank page.
    ['question bank', `/sponsor/quizzes/${world.quizId}/questions`, 'bank-list'],
    ['quiz preview', `/sponsor/quizzes/${world.quizId}/preview`, null],
    ['products', '/sponsor/quizzes/products', null],
    ['publications', '/sponsor/publications', 'publication-list'],
    ['live publication', `/sponsor/publications/${world.live}`, 'publication-view'],
    ['draft publication', `/sponsor/publications/${world.draft}`, 'publication-wizard'],
    ['analytics', `/sponsor/publications/${world.live}/analytics`, null],
    ['skills', '/sponsor/skills', 'skills-page'],
    ['achievements', '/sponsor/skills/achievements', null],
    ['prizes', '/sponsor/scholars/prizes', 'prizes-page'],
    ['prizes done', '/sponsor/scholars/prizes/done', null],
    ['conversations', '/sponsor/scholars/conversations', 'conv-page'],
    ['notices', '/sponsor/scholars/notices', 'notices-page'],
    ['invitations', '/sponsor/scholars/invitations', 'invitations-page'],
    ['custom items', '/sponsor/scholars/custom-items', 'custom-items'],
    ['money accounts', '/sponsor/money/accounts', 'money-accounts'],
    ['transactions', '/sponsor/money/transactions', 'money-transactions'],
    ['fee account', '/sponsor/money/account', null],
    ['ai credit', '/sponsor/money/ai', null],
    ['company', '/sponsor/company', null],
    ['public page', '/sponsor/company/page', null],
    ['page stats', '/sponsor/company/page/stats', null],
    ['staff', '/sponsor/company/staff', null],
    ['verification', '/sponsor/company/verification', null],
    ['mail server', '/sponsor/company/mail-server', null],
    ['library', '/sponsor/company/library', 'assets-page'],
    ['inbox', '/sponsor/company/inbox', null],
    ['account', '/sponsor/account', 'account'],
    ['help', '/sponsor/help', null],
  ] as const
}

for (const { name: width, viewport } of AUDIT_WIDTHS) {
  test.describe(`sponsor pages at ${viewport.width}px`, () => {
    test.use({ viewport, locale: 'zh-CN' })
    // Every language at the widest (the console's own); the other widths in Chinese.
    const languages = viewport.width >= 1440 ? AUDIT_LANGUAGES : (['zh'] as const)

    for (const language of languages) {
      test(`${width} ${language}: every page loads in place`, async ({ page, request }) => {
        test.setTimeout(600_000)
        const world = await sponsorWorld(request)
        await chooseLanguage(page, language)
        await signIn(page, '/sponsor/', world.email)
        await settled(page)
        for (const [label, path, ready] of pagesOf(world)) {
          await expectLoadsInPlace(page, `sponsor ${language} ${label}`, path, async () => {
            if (ready) await expect(page.getByTestId(ready).first()).toBeVisible()
            // A section's mark is a disc of its own size, grey, ✓ or ! as the draft is checked.
            // The AI button's words (on, paused) change inside a button that keeps its size.
          }, { growing: LISTS, alias: ALIAS, changing: ['[data-mark]', ...Object.keys(ALIAS)], left: LEFT })
        }
      })
    }

    test(`${width}: the switches on the pages`, async ({ page, request }) => {
      test.setTimeout(600_000)
      const world = await sponsorWorld(request)
      await chooseLanguage(page, 'zh')
      await signIn(page, '/sponsor/', world.email)
      const options = { growing: LISTS, alias: ALIAS }
      // A filter's own content is the list or its 「没有…」 line, one in place of the other; the chips and the head stay.
      const RESULTS = ['[data-testid=publication-rows]', '[data-testid=publication-groups]',
        '[data-testid=publications-no-match]', '[data-testid=quiz-rows]', '[data-testid=quizzes-no-match]']
      // The publications' filters.
      await page.goto('/sponsor/publications')
      await settled(page)
      for (const chip of await page.locator('[data-testid^=publication-filter-]:not([data-testid$=-count]):not([data-testid$=-loading])').all()) {
        await expectSamePage(page, `publications filter ${await chip.getAttribute('data-testid')}`, async () => {
          await chip.click()
          await settled(page)
        }, { ...options, changing: RESULTS })
      }
      // The quizzes' filters.
      await page.goto('/sponsor/quizzes')
      await settled(page)
      for (const key of ['changed', 'unpublished', 'all']) {
        const chip = page.getByTestId(`quiz-filter-${key}`)
        if (!(await chip.count())) continue
        await expectSamePage(page, `quizzes filter ${key}`, async () => {
          await chip.click()
          await settled(page)
        }, { ...options, changing: RESULTS })
      }
      // The editor's sections: opening one keeps everything above it where it was; the section opens downwards (on a
      // phone what the taker sees is under the sections and moves with them: the opened section's own content).
      await page.goto(`/sponsor/quizzes/${world.quizId}`)
      await settled(page)
      for (const section of ['questions', 'materials', 'quiz']) {
        const tab = page.getByTestId(`tab-${section}`)
        if (!(await tab.count())) continue
        await expectSamePage(page, `editor open ${section}`, async () => {
          await tab.click()
          await settled(page)
        }, { ...options, changing: ['[data-testid=editor-sections]', '[data-testid=editor-outline] ~ *'],
          growing: [...LISTS, '[data-testid=editor-sections]'] })
      }
      // QB2–QB4: the question bank. Checking a row puts the batch bar in the count line's place; opening a question puts
      // its panel over the list (nothing under it moves); a filter changes only the count and the rows.
      await page.goto(`/sponsor/quizzes/${world.quizId}/questions`)
      await settled(page)
      // The bank page is desktop only (the Sponsor console has no phone version; the requester, 12-21): its switches
      // are checked at 1440 and 1024. It still loads in place at every width (the pages above).
      if (viewport.width >= 1024) {
        const bankRows = ['[data-testid=bank-list]', '[data-testid=bank-no-match]']
        const countLine = { '[data-testid=bank-count], [data-testid=bank-batch]': 'bank-count-line' }
        await expectSamePage(page, 'bank check a row', async () => {
          await page.getByTestId('bank-check-1').click()
          await settled(page)
        }, { ...options, alias: { ...ALIAS, ...countLine }, changing: ['[data-testid=bank-list]', ...Object.keys(countLine)] })
        await page.getByTestId('bank-batch-clear').click()
        await settled(page)
        await expectSamePage(page, 'bank open a question', async () => {
          await page.getByTestId('bank-row-1').click()
          await expect(page.getByTestId('bank-panel')).toBeVisible()
          await settled(page)
        }, { ...options, changing: ['[data-testid=bank-panel]', '[data-testid=bank-list]'] })
        await page.keyboard.press('Escape')
        await settled(page)
        await expectSamePage(page, 'bank filter unexplained', async () => {
          await page.getByTestId('bank-filter-unexplained').click()
          await settled(page)
        }, { ...options, changing: [...bankRows, '[data-testid=bank-count]', '[data-testid=bank-filter-unexplained]'] })
      }
      // The AI consultation opens over the page.
      const consult = page.getByTestId('consult-open')
      if (await consult.count()) {
        await expectSamePage(page, 'consult drawer open', async () => {
          await consult.click()
          await expect(page.getByTestId('consult-drawer')).toBeVisible()
          await settled(page)
        }, options)
        await page.keyboard.press('Escape')
      }
      // Money: the transactions' month and accounts.
      await page.goto('/sponsor/money/transactions')
      await settled(page)
      for (const chip of await page.locator('[data-testid^=ledger-account-]').all()) {
        await expectSamePage(page, `transactions account ${await chip.getAttribute('data-testid')}`, async () => {
          await chip.click()
          await settled(page)
        }, options)
      }
      // Analytics: the trend's range.
      await page.goto(`/sponsor/publications/${world.live}/analytics`)
      await settled(page)
      const ranges = page.getByTestId('trend-range').getByRole('radio')
      for (let index = 1; index < Math.min(await ranges.count(), 3); index++) {
        // In view first: the click's own scrolling is not the page's.
        await ranges.nth(index).scrollIntoViewIfNeeded()
        await expectSamePage(page, `analytics range ${index}`, async () => {
          await ranges.nth(index).click()
          await settled(page)
        }, options)
      }
      // S11q (PUB-LINK-ONLY): 「在哪里出现」 changes the dot and the rows' ground, and the green panel's first block says
      // other words in the same height; nothing else moves (the draft's save line says it saves, in its own box).
      await page.goto(`/sponsor/publications/${world.draft}?section=audience`)
      await expect(page.getByTestId('publication-placement')).toBeVisible()
      await settled(page)
      for (const placement of ['LINK_ONLY', 'FEED']) {
        await page.getByTestId(`publication-placement-${placement}`).scrollIntoViewIfNeeded()
        await expectSamePage(page, `publication placement ${placement}`, async () => {
          await page.getByTestId(`publication-placement-${placement}`).click()
          await settled(page)
        }, { ...options, changing: ['[data-testid=placement-count]', '[data-testid^=publication-placement-]',
          '[data-testid=publication-saved-at]', '[data-testid=publication-saved-at] ~ span'] })
      }
    })
  })
}
