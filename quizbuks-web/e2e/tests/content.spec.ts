import type { Locator, Page } from '@playwright/test'
import { PDF, png, PNG, POLICY, query, sponsor, upload } from './content'
import { expect, openArea, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * The sponsor console's content workshop (docs/quizbuks/plans/QP-pages.md, QP3a; M-20 – M-24, M-27, M-28) against the
 * packaged server: a quiz made, edited with images and materials, reordered, saved as versions, viewed, copied and
 * deleted; an edit of a quiz changed elsewhere asks to reload; uploads go through the content policies.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const image = (name = 'photo.png', size?: number) =>
  ({ name, mimeType: 'image/png', buffer: size ? png(size) : PNG })

/**
 * QB3: writes a new question in the bank page's panel with the stem and options given (the `correct` ones marked); the
 * panel saves each field as it is left, and the blank options it starts with are removed. The panel stays open.
 */
async function addQuestion(page: Page, stem: string, options: { text: string; correct?: boolean }[]): Promise<Locator> {
  await page.getByTestId('bank-add').click()
  const panel = page.getByTestId('bank-panel')
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('New question')
  await panel.getByTestId('bank-panel-stem').fill(stem)
  for (let i = 0; i < options.length; i++) {
    if (i >= 4) await panel.getByTestId('bank-panel-option-add').click()
    await panel.getByTestId('bank-panel-option-text').nth(i).fill(options[i].text)
    if (options[i].correct) await panel.getByTestId('bank-panel-correct').nth(i).click()
  }
  await panel.getByTestId('bank-panel-option-text').nth(options.length - 1).blur()
  for (let i = (await panel.getByTestId('bank-panel-option-text').count()) - 1; i >= options.length; i--) {
    await panel.getByTestId('bank-panel-option-remove').nth(i).click()
  }
  await expect(panel.getByTestId('bank-panel-option-text')).toHaveCount(options.length)
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(/^Question \d+$/)
  await expect(panel.getByTestId('bank-panel-saved')).toHaveText(/^Saved/)
  return panel
}

async function saveDialog(page: Page, dialog: string, button: string) {
  await page.getByTestId(dialog).getByTestId(button).click()
  await expect(page.getByTestId(dialog)).toBeHidden()
}

test('a Sponsor makes a quiz with questions, images and materials, and saves versions', async ({ page, request }) => {
  const { email, token } = await sponsor(request)
  const title = unique('Coffee ')
  await signIn(page, '/sponsor/', email)
  // Not approved yet: the onboarding, but the quizzes are open (editing needs no approval).
  // Q119h (board S5): not approved yet, the console leads to the application.
  await expect(page).toHaveURL(/\/sponsor\/apply$/)
  // Its narrow header has no areas: the hub's basics, as before, for what follows.
  await page.goto('/sponsor/company/basics')
  await openArea(page, 'quizzes')
  await expect(page.getByTestId('quiz-list')).toBeVisible()

  // S8e: no quiz yet, the empty card's own button (the head keeps only 导入).
  await expect(page.getByTestId('quizzes-empty')).toBeVisible()
  await expect(page.getByTestId('new-quiz')).toHaveCount(0)
  await page.getByTestId('quizzes-empty-new').click()
  await page.getByTestId('new-quiz-title').fill(title)
  await page.getByTestId('new-quiz-create').click()
  await expect(page).toHaveURL(/\/sponsor\/quizzes\/[0-9a-f-]{36}$/)
  const quizId = page.url().split('/').pop()!
  await expect(page.getByTestId('editor-title')).toHaveText(title)

  // The heading: a Markdown introduction (previewed as takers see it), a cover and a time limit. S-2 (board S9): the
  // editor opens on the questions; the heading is a line until opened, and "收起" saves it.
  await page.getByTestId('tab-quiz').click()
  await page.getByTestId('heading-intro').fill('Learn your **beans**.')
  await page.getByTestId('heading-intro-preview-toggle').click()
  await expect(page.getByTestId('heading-intro-preview').locator('strong')).toHaveText('beans')
  await page.getByTestId('heading-cover-upload').setInputFiles(image('cover.png', 700))
  await expect(page.getByTestId('heading-cover-current').getByRole('img')).toBeVisible()
  await page.getByTestId('heading-time-limit').fill('120')
  await page.getByTestId('heading-save').click()
  await expect(page.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false')

  // A file the image policy refuses by its content, whatever its name says.
  await page.getByTestId('tab-quiz').click()
  await page.getByTestId('heading-cover-upload').setInputFiles({ name: 'fake.png', mimeType: 'image/png',
    buffer: Buffer.from('not an image at all') })
  await expect(page.getByTestId('heading-cover').getByRole('alert')).toBeVisible()

  // Two questions on the bank page (QB1–QB3); the first with images on itself and on an option. One section is open at
  // a time: the questions' summary is opened first.
  await page.getByTestId('tab-questions').click()
  await page.getByTestId('bank-manage').click()
  await expect(page).toHaveURL(new RegExp(`/sponsor/quizzes/${quizId}/questions$`))
  // The panel saves as each field is left; an option's image is behind its "···".
  let panel = await addQuestion(page, 'Which is a coffee bean?', [{ text: 'Arabica', correct: true },
    { text: 'Granite' }])
  await panel.getByTestId('bank-panel-image-open').click()
  await panel.getByTestId('bank-panel-image-upload').setInputFiles(image())
  await expect(panel.getByTestId('bank-panel-image-current')).toBeVisible()
  await panel.getByTestId('bank-panel-option-more').nth(1).click()
  await panel.getByTestId('bank-panel-option-image-upload').setInputFiles(image('granite.png'))
  await expect(panel.getByTestId('bank-panel-option-image-current')).toHaveCount(1)
  await expect(panel.getByTestId('bank-panel-saved')).toHaveText(/^Saved/)
  await panel.getByTestId('bank-panel-close').click()
  await addQuestion(page, 'Pick a tea', [{ text: 'Espresso' }, { text: 'Sencha', correct: true }, { text: 'Latte' }])
  await page.getByTestId('bank-panel-close').click()
  await expect(page.getByTestId('bank-count-text')).toHaveText('2 questions')
  await expect(page.getByTestId('bank-row-2').getByTestId('bank-row-selection')).toHaveText('Single choice')

  // Rows of their first line; the panel's "Move to question N…" puts one at a place (`QB_QUESTION_MOVE`), the order
  // the server's (read again).
  await expect(page.getByTestId('bank-row-2').getByTestId('bank-row-stem')).toHaveText('Pick a tea')
  await page.getByTestId('bank-row-2').getByTestId('bank-row-stem').click()
  panel = page.getByTestId('bank-panel')
  await panel.getByTestId('bank-panel-move-to').click()
  await page.getByTestId('question-move-place-input').fill('1')
  await page.getByTestId('question-move-confirm').click()
  await expect(page.getByTestId('bank-row-1').getByTestId('bank-row-stem')).toHaveText('Pick a tea')
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Question 1')
  await panel.getByTestId('bank-panel-close').click()
  await page.getByTestId('bank-back').click()
  await expect(page.getByTestId('editor-title')).toHaveText(title)

  // Materials: an article, an image group with a caption, a PDF, a link.
  await page.getByTestId('tab-materials').click()
  await page.getByTestId('material-add').click()
  const dialog = page.getByTestId('material-dialog')
  await dialog.getByRole('radio', { name: 'Article' }).click()
  await dialog.getByTestId('material-title').fill('Bean guide')
  await dialog.getByTestId('material-body').fill('# Beans\n\nArabica and *robusta*.')
  await saveDialog(page, 'material-dialog', 'material-save')
  await page.getByTestId('material-add').click()
  await dialog.getByRole('radio', { name: 'Images' }).click()
  await dialog.getByTestId('material-title').fill('Gallery')
  await dialog.getByTestId('material-image-add-upload').setInputFiles(image('bean.png'))
  await dialog.getByTestId('material-image-caption').fill('A roasted bean')
  await saveDialog(page, 'material-dialog', 'material-save')
  await page.getByTestId('material-add').click()
  await dialog.getByRole('radio', { name: 'PDF' }).click()
  await dialog.getByTestId('material-title').fill('Price list')
  await dialog.getByTestId('material-pdf-upload').setInputFiles({ name: 'prices.pdf', mimeType: 'application/pdf',
    buffer: PDF })
  await expect(dialog.getByTestId('material-pdf-current')).toBeVisible()
  await saveDialog(page, 'material-dialog', 'material-save')
  await page.getByTestId('material-add').click()
  await dialog.getByRole('radio', { name: 'Link', exact: true }).click()
  await dialog.getByTestId('material-title').fill('Origins')
  await dialog.getByTestId('material-url').fill('https://example.com/origins')
  await saveDialog(page, 'material-dialog', 'material-save')
  const materials = page.getByTestId('material')
  await expect(materials).toHaveCount(4)
  await expect(materials.nth(1).getByRole('img')).toBeVisible()
  // Board S9 (Q119v A7): the address is plain text, no link; the row's actions are 改 and 「···」.
  await expect(materials.nth(3).getByTestId('material-url')).toHaveText('https://example.com/origins')
  await expect(materials.nth(3).getByRole('link')).toHaveCount(0)
  await expect(materials.nth(3).getByTestId('material-edit')).toBeVisible()
  await expect(materials.nth(3).getByTestId('material-more')).toBeVisible()

  // Version 1.0, then a change and 1.1; the first stays as it was.
  await page.getByTestId('save-version').click()
  await expect(page.getByTestId('version-saved')).toContainText('v1.0')
  await expect(page.getByTestId('editor-state')).toHaveText('Version 1 in use')
  await expect(page.getByTestId('save-version')).toHaveText('Save as version 2')
  await page.goto(`/sponsor/quizzes/${quizId}/questions`)
  await page.getByTestId('bank-row-1').getByTestId('bank-row-stem').click()
  panel = page.getByTestId('bank-panel')
  await expect(panel.getByTestId('bank-panel-stem')).toHaveValue('Pick a tea')
  await panel.getByTestId('bank-panel-stem').fill('Pick a green tea')
  await panel.getByTestId('bank-panel-stem').blur()
  await expect(panel.getByTestId('bank-panel-saved')).toHaveText(/^Saved/)
  await page.getByTestId('bank-back').click()
  await page.getByTestId('save-version').click()
  await expect(page.getByTestId('version-saved')).toContainText('v1.1')
  // Nothing changed since: refused, with the server's reason.
  await page.getByTestId('save-version').click()
  await expect(page.getByTestId('version-problems')).toBeVisible()

  await page.getByTestId('tab-versions').click()
  const rows = page.getByTestId('version-row')
  await expect(rows).toHaveCount(2)
  await page.locator('[data-testid="version-row"][data-label="v1.0"]').getByTestId('version-view').click()
  const view = page.getByTestId('version-dialog')
  await expect(view.getByTestId('version-question')).toHaveCount(2)
  await expect(view.getByTestId('version-question').first()).toContainText('Pick a tea')
  await expect(view.getByTestId('version-question').first().locator('[data-correct="true"]')).toContainText('Sencha')
  await page.keyboard.press('Escape')
  await expect(view).toBeHidden()

  // Back through the breadcrumb, the list: found by its title, with its latest version.
  await page.getByTestId('quiz-editor').getByRole('link', { name: 'Quizzes' }).click()
  await page.getByTestId('quiz-search').fill(title)
  const row = page.locator(`[data-testid="quiz-row"][data-quiz="${quizId}"]`)
  await expect(row.getByTestId('quiz-state')).toContainText('Version 2 in use')
  await expect(page.getByTestId('quiz-row')).toHaveCount(1)

  // The server agrees with what the page showed.
  const versions = await query(request, token, 'qb.sponsor.quiz-versions', { quizId })
  expect(versions.map((v) => v.label)).toEqual(['v1.1', 'v1.0'])
})

test('a Sponsor copies a version into a new quiz and deletes the copy', async ({ page, request }) => {
  const { email, token } = await sponsor(request)
  const title = unique('Tea ')
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title })
  const quizId = quiz.quizId as string
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: 'Green?', options: [
    { text: 'Yes', correct: true }, { text: 'No', correct: false }] })
  await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: 'Black?', options: [
    { text: 'Yes', correct: true }, { text: 'No', correct: false }] })

  await signIn(page, '/sponsor/', email)
  // Q119h (board S5): not approved yet, the console leads to the application.
  await expect(page).toHaveURL(/\/sponsor\/apply$/)
  await page.goto(`/sponsor/quizzes/${quizId}`)
  await page.getByTestId('tab-versions').click()
  await page.getByTestId('version-copy').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Copy' }).click()
  await expect(page).not.toHaveURL(new RegExp(`${quizId}$`))
  await expect(page).toHaveURL(/\/sponsor\/quizzes\/[0-9a-f-]{36}$/)
  const copyId = page.url().split('/').pop()!
  // The copy has the version's one question, not the draft's two.
  // S-2 (board S9): the editor opens on the questions.
  await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
  await expect(page.getByTestId('questions-summary')).toHaveText(/^1 question(?!s)/)

  // Q119o (S8): copying and deleting are in the library row's "···".
  await page.goto('/sponsor/quizzes')
  await page.getByTestId('quiz-search').fill(title)
  await page.locator(`[data-testid="quiz-row"][data-quiz="${copyId}"]`).getByTestId('quiz-more').click()
  await page.getByTestId('quiz-delete').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator(`[data-testid="quiz-row"][data-quiz="${quizId}"]`)).toBeVisible()
  await expect(page.locator(`[data-testid="quiz-row"][data-quiz="${copyId}"]`)).toHaveCount(0)
  // Deleted for good: the editor of the copy says so.
  await page.goto(`/sponsor/quizzes/${copyId}`)
  await expect(page.getByText('This quiz does not exist or is no longer yours.')).toBeVisible()

  // The draft copy (not a version) keeps the draft's content under the title chosen.
  await page.goto('/sponsor/quizzes')
  await page.getByTestId('quiz-search').fill(title)
  await page.locator(`[data-testid="quiz-row"][data-quiz="${quizId}"]`).getByTestId('quiz-more').click()
  await page.getByTestId('quiz-copy').click()
  await page.getByTestId('copy-title').fill(`${title} (2)`)
  await page.getByTestId('copy-confirm').click()
  await expect(page.getByTestId('editor-title')).toHaveText(`${title} (2)`)
  // S-2 (board S9): the editor opens on the questions.
  await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
  await expect(page.getByTestId('questions-summary')).toHaveText(/^2 questions/)
})

test('an edit of a quiz changed elsewhere asks to reload first', async ({ page, request }) => {
  const { email, token } = await sponsor(request)
  const title = unique('Shared ')
  const cover = await upload(request, token, POLICY.image, 'cover.png', 'image/png', PNG)
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title, cover })
  const quizId = quiz.quizId as string
  await signIn(page, '/sponsor/', email)
  // Q119h (board S5): not approved yet, the console leads to the application.
  await expect(page).toHaveURL(/\/sponsor\/apply$/)
  await page.goto(`/sponsor/quizzes/${quizId}`)
  await page.getByTestId('tab-quiz').click()
  await expect(page.getByTestId('heading-title')).toHaveValue(title)

  // Another window renames it.
  await run(request, token, 'QB_QUIZ_SAVE', { quizId, title: `${title} renamed`, cover })
  await page.getByTestId('heading-intro').fill('Mine')
  await page.getByTestId('heading-save').click()
  await expect(page.getByTestId('stale')).toBeVisible()
  await expect(page.getByTestId('stale')).toBeFocused()
  await expect(page.getByTestId('heading-save')).toBeDisabled()
  await page.getByTestId('reload').click()
  await expect(page.getByTestId('stale')).toBeHidden()
  await expect(page.getByTestId('heading-title')).toHaveValue(`${title} renamed`)
  await page.getByTestId('heading-intro').fill('Mine, after reading theirs')
  await page.getByTestId('heading-save').click()
  await expect(page.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false')

  // Another sponsor's quiz is not found.
  const other = await sponsor(request, 'Olga')
  const theirs = await run(request, other.token, 'QB_QUIZ_SAVE', { title: unique('Theirs ') })
  await page.goto(`/sponsor/quizzes/${theirs.quizId as string}`)
  await expect(page.getByText('This quiz does not exist or is no longer yours.')).toBeVisible()
})
