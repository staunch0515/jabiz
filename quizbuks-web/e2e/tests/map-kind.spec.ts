import { approvedSponsor } from './publishing'
import { accessibleInBoth, expect, openArea, prepareQuizbuks, signIn, test, unique } from './support'

/*
 * Board S13c (「技能与成就 · 再建一张图」, docs/quizbuks/prototypes-sponsor.md): 「＋ 再建一张图」 asks which kind the map
 * is and its name; a 层级树 is made as a draft with 「第 1 层」 and adds layers; the draft's head changes the kind,
 * saved with the draft (the review and the version in effect are MapKindIT's).
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor makes a level tree: choose the kind, name it, and its draft starts with layer 1', async ({ page, request }) => {
  test.setTimeout(120_000)
  const sponsor = await approvedSponsor(request, 'Mika')
  const name = unique('Tea levels ')
  await signIn(page, '/sponsor/', sponsor.email)
  await openArea(page, 'skills')

  await page.getByTestId('skill-map-create').click()
  const card = page.getByTestId('new-map-card')
  await expect(card.getByRole('heading')).toHaveText('Another map')
  await expect(page.getByTestId('new-map-kind-KNOWLEDGE')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('new-map-create')).toBeDisabled()
  await page.getByTestId('new-map-kind-TIERS').click()
  await expect(page.getByTestId('new-map-kind-TIERS')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('new-map-name').fill(name)
  await expect(page.getByTestId('new-map-create')).toHaveText('Create this Level tree')
  await accessibleInBoth(page, 'skills, another map')
  await page.getByTestId('new-map-create').click()

  // The draft: its pill says the kind, its head chooses it, and its first layer is there.
  await expect(card).toHaveCount(0)
  const pill = page.getByTestId('skill-map-tab').filter({ hasText: name })
  await expect(pill).toHaveText(`${name} · Level tree · 1 node`)
  const head = page.getByTestId('skill-kind-head')
  await expect(head.getByRole('radio', { name: 'Level tree' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('skill-status')).toContainText('version 1 draft')
  // A ladder: 「第 1 层」 is its place; its name and condition are the Sponsor's to write.
  const levels = page.getByTestId('skill-level')
  await expect(levels).toHaveCount(1)
  await expect(levels.first().getByTestId('skill-level-label')).toHaveText('Layer 1')
  await expect(levels.first()).toContainText('No condition to light it yet')
  await expect(page.getByTestId('skill-node-name')).toHaveValue('')
  await expect(page.getByTestId('skill-condition-unset')).toBeVisible()
  // Held back from review from the start, with what is missing said, as after any save.
  await expect(page.getByTestId('skill-submit')).toBeDisabled()
  await expect(page.getByTestId('skill-node-problems')).toContainText('Write this layer’s name.')
  await page.getByTestId('skill-add-node-card').click()
  await expect(levels).toHaveCount(2)
  await expect(levels.nth(1).getByTestId('skill-level-label')).toHaveText('Layer 2')
  // Layer 2 is drawn above layer 1, and the add button above both.
  const [one, two, add] = await Promise.all([levels.nth(0).boundingBox(), levels.nth(1).boundingBox(),
    page.getByTestId('skill-add-node-card').boundingBox()])
  expect(two!.y).toBeLessThan(one!.y)
  expect(add!.y).toBeLessThan(two!.y)
  // The pill's count follows the saved draft.
  await expect(pill).toHaveText(`${name} · Level tree · 2 nodes`, { timeout: 15_000 })
  await page.getByTestId('skill-node-name').fill('Tea novice')
  await expect(levels.nth(1).getByTestId('skill-level-label')).toHaveText('Layer 2 · Tea novice')
  await accessibleInBoth(page, 'skills, a level tree draft')

  // Changed to a knowledge tree on the head: saved with the draft, as the list reads it again.
  await head.getByRole('radio', { name: 'Knowledge tree' }).click()
  await expect(pill).toContainText(`${name} · Knowledge tree · `, { timeout: 15_000 })
  await page.reload()
  await expect(page.getByTestId('skill-map-tab').filter({ hasText: name })).toHaveText(`${name} · Knowledge tree · 2 nodes`)
  await expect(page.getByTestId('skill-kind-head').getByRole('radio', { name: 'Knowledge tree' }))
    .toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('skill-add-node-card')).toHaveText('+ Add a node')
})
