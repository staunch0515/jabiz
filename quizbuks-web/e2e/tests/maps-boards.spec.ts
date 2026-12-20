import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { reviewerFor } from './operators'
import { fundedSponsor, taker } from './play'
import { allowRewardMethods } from './publishing'
import { boundPublicationOf, operatorTree, pass, type BoundOptions } from './tree'
import { accessibleInBoth, expect, prepareQuizbuks, regionOfLocale, run, setDark, signIn, test } from './support'
import { boardShot } from './boards'

/*
 * Q122d-1 (boards ⑱ Skills, ⑱b SkillsEmpty, ⑱c SkillCenter, ⑱c2 SkillCenterFirst, ⑱c3 SkillCenterLocked): the Taker's
 * skills at 390 px in Chinese, for the pull request's table. The map is the boards' "茶山" of 云岭茶舍, made through the
 * API: the starts 古树茶 土壤 茶农的一天 passed (海拔与气候 and 采摘季节 light with 古树茶), 台地茶 and 山头与产区 open.
 * Only this map is in the answer of `qb.app.trees` (the other tests' maps would add tabs). 压饼 asks for 盖碗 rather
 * than the boards' medal: achievements as conditions come with Q118a2-2.
 * T2 (⑱d ⑱d2 ⑱e ⑱f ⑱g): the same map whole, across and down, the marks behind "?", and a tap back to the centre.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const zh = (text: string) => ({ zh: text })
const pass1 = { passed: true }
const node = (key: string, beforeAnswer = false) => (beforeAnswer ? { node: key, beforeAnswer } : { node: key })
const all = (...items: object[]) => ({ op: 'ALL', items })

/** The boards' map, in effect, with its node ids by key. */
async function teaMountain(request: APIRequestContext, token: string) {
  const seeker = await run(request, token, 'QB_ACHIEVEMENT_SAVE', { name: zh('古树茶寻访者'), description: zh('走过一座茶山') })
  const half = await run(request, token, 'QB_ACHIEVEMENT_SAVE', { name: zh('茶园半熟人'), description: zh('认得一座茶园') })
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: zh('茶山') })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: zh('茶山'), nodes: [
      { key: 'gt', name: zh('古树茶'), condition: all(pass1), achievementId: seeker.achievementId },
      { key: 'tr', name: zh('土壤'), condition: all(pass1) },
      { key: 'nt', name: zh('茶农的一天'), condition: all(pass1) },
      { key: 'gw', name: zh('盖碗'), condition: all(pass1) },
      { key: 'yb', name: zh('压饼'), condition: all(node('gw'), pass1) },
      { key: 'hb', name: zh('海拔与气候'), condition: all(node('gt')) },
      { key: 'cz', name: zh('采摘季节'), condition: all(node('gt')) },
      { key: 'zy', name: zh('遮阴树与生物多样性'), condition: all(node('tr'), pass1) },
      { key: 'td', name: zh('台地茶'), condition: all(node('hb', true), pass1) },
      { key: 'sc', name: zh('山头与产区'), condition: all(node('cz', true),
        { op: 'AT_LEAST', n: 2, items: [node('gt'), node('tr'), node('nt')] }, pass1) },
      { key: 'gn', name: zh('古树茶的年份'), condition: all(node('sc', true), pass1) },
      { key: 'bz', name: zh('茶园半熟人'), condition: all(node('gt'), node('tr'), node('sc'), node('td')),
        achievementId: half.achievementId },
    ] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), ids: saved.nodeIds as Record<string, string> }
}

/** A screenshot kept under the name of the pull request's table, light and dark (`boardShot`), and attached. */
async function shot(page: Page, name: string, file: string) {
  // Nothing caught half-way (the "已点亮" arrow turning, a sheet sliding in).
  await animationsSettled(page)
  // #924 round 2: nor the whole map half-way through a pull-out or a change of direction (⑱d2).
  await expect(page.locator('[data-testid="global-view"][data-state="moving"]')).toHaveCount(0)
  // Light and dark (`boardShot`); a page already dark (`darkShot`) is kept as it is.
  await boardShot(page, name, file)
}

/** The same screen in the dark appearance, for the pull request's table (T2: light and dark). */
async function darkShot(page: Page, name: string, file: string) {
  await setDark(page, true)
  await shot(page, `${name} (dark)`, file)
  await setDark(page, false)
}

const TREES = '**/api/queries/qb.app.trees*'

test.describe('the skills boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('⑱ the list, ⑱c the centre view, ⑱c3 a locked one, ⑱c2 the first look, ⑱b none yet', async ({ page, browser, request }) => {
    test.setTimeout(420_000)
    const tea = await fundedSponsor(request, '云岭茶舍（样板）')
    await allowRewardMethods(request, tea.token, ['PLATFORM', 'OFFLINE_REDEEM'])
    const { treeId, ids } = await teaMountain(request, tea.token)
    // Chinese quizzes, as the boards: a map offers only the taker's shown languages, as home does (T3).
    const live = async (key: string, name: string, options: BoundOptions = {}) =>
      (await boundPublicationOf(request, tea.token, treeId, ids[key], name, { ...options, quiz: { language: 'zh' } }))
        .publicationId
    // What passing pays, as the boards: 古树茶 a prize at the counter worth 100 (⑱c2), 山头与产区 up to 60 (⑱c).
    const gt = await live('gt', '一片叶子背后的山', { reward: 100,
      prize: { method: 'OFFLINE_REDEEM', description: '古树普洱试饮装 1 份\n到柜台出示领取。' } })
    const tr = await live('tr', '茶园的土')
    const nt = await live('nt', '茶农的一天')
    await live('td', '饮茶习惯与选茶指南', { reward: 60 })
    await live('sc', '台地茶和古树茶，喝得出来吗', { reward: 60 })

    // Only the boards' map in the maps' answer.
    await page.route(TREES, async (route) => {
      const response = await route.fetch()
      const body = await response.json() as { items?: { treeId?: string }[] }
      body.items = (body.items ?? []).filter((item) => item.treeId === treeId)
      await route.fulfill({ response, json: body })
    })

    const me = await taker(request, 'Board')
    for (const publication of [gt, tr, nt]) await pass(request, me.token, publication)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto(`/taker/maps/${treeId}`)
    const rowOf = (key: string) => page.locator(`[data-testid="node-row"][data-node="${ids[key]}"]`)
    // The lighting follows the answering by an event.
    await expect.poll(async () => {
      await page.reload()
      return (await page.getByTestId('map-tab').first().textContent({ timeout: 5_000 }).catch(() => '')) ?? ''
    }, { message: 'five lit', timeout: 60_000 }).toBe('茶山 5/12')

    // ⑱: the groups in the boards' order, then 已点亮 folded.
    await expect(page.getByTestId('map-progress')).toHaveText('点亮 5 个，还差 7 个')
    await expect(page.getByTestId('node-group')).toHaveCount(5)
    await expect(rowOf('sc')).toHaveAttribute('data-state', 'CAN_ANSWER')
    await expect(rowOf('td')).toHaveAttribute('data-state', 'CAN_ANSWER')
    await expect(rowOf('gn')).toHaveAttribute('data-state', 'LOCKED')
    await expect(rowOf('bz')).toHaveAttribute('data-state', 'MISSING')
    await expect(rowOf('gw')).toHaveAttribute('data-state', 'WAITING')
    await shot(page, '⑱ Skills', 'Skills-390.png')
    await page.getByTestId('node-lit-toggle').click()
    await page.getByTestId('node-lit-toggle').scrollIntoViewIfNeeded()
    await shot(page, '⑱ 已点亮展开', 'Skills-lit-390.png')

    // ⑱c: 山头与产区 in the middle.
    // ⑱ (v290): a row opens its conditions in place; 「在图上看」 puts it in the middle.
    await rowOf('sc').getByTestId('node-row-toggle').click()
    await rowOf('sc').getByTestId('node-on-map').click()
    await expect(page.getByTestId('center-view')).toHaveAttribute('data-center', ids.sc)
    await expect(page.getByTestId('center-path')).toHaveText('茶山 · 第 3 层，共 4 层')
    await shot(page, '⑱c SkillCenter', 'SkillCenter-390.png')
    await expect(page.getByTestId('node-publication-reward')).toHaveText(/^最高\s*60\s*学分$/)
    await page.getByTestId('node-detail').scrollIntoViewIfNeeded()
    await shot(page, '⑱c 条件与点亮后', 'SkillCenter-detail-390.png')

    // ⑱c3: 古树茶的年份, locked on 山头与产区.
    await page.locator(`[data-testid="center-node"][data-node="${ids.gn}"]`).click()
    await expect(page.getByTestId('center-view')).toHaveAttribute('data-center', ids.gn)
    await expect(page.getByTestId('node-publication')).toContainText('台地茶和古树茶，喝得出来吗')
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot(page, '⑱c3 SkillCenterLocked', 'SkillCenterLocked-390.png')
    await page.getByTestId('node-detail').scrollIntoViewIfNeeded()
    await shot(page, '⑱c3 卡片', 'SkillCenterLocked-card-390.png')

    // ⑱e: "?" beside the view switch opens the marks.
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole('button', { name: '图上的记号是什么意思' }).click()
    await expect(page.getByTestId('marks-row')).toHaveCount(12)
    await shot(page, '⑱e MapsHelp', 'MapsHelp-390.png')
    await darkShot(page, '⑱e MapsHelp', 'MapsHelp-dark-390.png')
    await accessibleInBoth(page, 'skills: the marks')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('marks-help')).toHaveCount(0)

    // ⑱d: the whole map, across.
    await page.getByRole('radio', { name: '全局' }).click()
    await expect(page).toHaveURL(/\?mode=global$/)
    await expect(page.getByTestId('global-summary')).toHaveText('茶山 · 点亮 5 / 12')
    await expect(page.getByRole('group', { name: '茶山的全局技能图：点亮 5 个，共 12 个，可以拖动和缩放' })).toBeVisible()
    await expect(page.getByTestId('global-node')).toHaveCount(12)
    await expect(page.getByTestId('global-badge')).toHaveText(['至少2'])
    // #924: zoom buttons (+ / % / − / fit) and the minimap; the whole page with the legend and the hint.
    await expect(page.getByTestId('global-zoom-controls')).toBeVisible()
    await expect(page.getByTestId('global-minimap')).toBeVisible()
    // The view opens pushed in on the centre view's skill and pulls out to the fit: read the scale once it is still.
    await expect(page.getByTestId('global-view')).toHaveAttribute('data-state', 'still')
    const zoom = await page.getByTestId('global-zoom').textContent()
    await page.getByTestId('global-zoom-in').click()
    await expect(page.getByTestId('global-zoom')).not.toHaveText(zoom!)
    await page.getByTestId('global-fit').click()
    await expect(page.getByTestId('global-zoom')).toHaveText(zoom!)
    await shot(page, '⑱d MapsBranch', 'MapsBranch-390.png')
    await animationsSettled(page)
    const full = test.info().outputPath('MapsBranch-full-390.png')
    await page.screenshot({ path: full, fullPage: true })
    await test.info().attach('⑱d MapsBranch (full page)', { path: full, contentType: 'image/png' })
    await darkShot(page, '⑱d MapsBranch', 'MapsBranch-dark-390.png')
    await accessibleInBoth(page, 'skills: the whole map')

    // Dragging moves the map; a drag is not a tap.
    const graph = page.getByTestId('global-graph')
    const box = (await graph.boundingBox())!
    const before = await page.locator('[data-testid="global-graph"] svg > g').getAttribute('transform')
    await page.mouse.move(box.x + 300, box.y + 400)
    await page.mouse.down()
    await page.mouse.move(box.x + 200, box.y + 350, { steps: 5 })
    await page.mouse.up()
    expect(await page.locator('[data-testid="global-graph"] svg > g').getAttribute('transform')).not.toBe(before)
    await expect(page.getByTestId('global-view')).toBeVisible()

    // ⑱d2: down.
    await page.getByRole('radio', { name: '纵向' }).click()
    await expect(page.getByTestId('global-view')).toHaveAttribute('data-direction', 'down')
    await expect(page.getByTestId('global-view')).toHaveAttribute('data-state', 'still')
    await shot(page, '⑱d2 MapsGlobalV', 'MapsGlobalV-390.png')
    await darkShot(page, '⑱d2 MapsGlobalV', 'MapsGlobalV-dark-390.png')

    // ⑱f ⑱g: a tap on 山头与产区 pushes in and centres on it; back returns to the whole map.
    await page.getByRole('link', { name: '山头与产区：可挑战' }).click()
    await expect(page.getByTestId('center-view')).toHaveAttribute('data-center', ids.sc)
    await expect(page.getByRole('radio', { name: '以山头与产区为中心' })).toHaveAttribute('aria-checked', 'true')
    await shot(page, '⑱f MapsLive', 'MapsLive-390.png')
    await darkShot(page, '⑱f MapsLive', 'MapsLive-dark-390.png')
    await page.goBack()
    await expect(page.getByTestId('global-view')).toBeVisible()
    await page.getByRole('radio', { name: '以山头与产区为中心' }).click()
    await expect(page.getByTestId('center-view')).toBeVisible()

    // ⑱c2: a Taker who has only begun one of the starts; the centre view starts at 古树茶.
    const first = await taker(request, 'First')
    await run(request, first.token, 'QB_ATTEMPT_START', { publicationId: gt })
    const other = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'zh-CN',
      viewport: { width: 390, height: 844 }, hasTouch: true })
    await regionOfLocale(other, 'zh-CN')
    const fresh = await other.newPage()
    try {
      await fresh.route(TREES, async (route) => {
        const response = await route.fetch()
        const body = await response.json() as { items?: { treeId?: string }[] }
        body.items = (body.items ?? []).filter((item) => item.treeId === treeId)
        await route.fulfill({ response, json: body })
      })
      await signIn(fresh, '/taker/', first.email)
      await expect(fresh.getByTestId('home')).toBeVisible()
      await fresh.goto(`/taker/maps/${treeId}`)
      await fresh.getByTestId('map-view-tree').click()
      await expect(fresh.getByTestId('center-view')).toHaveAttribute('data-center', ids.gt)
      await expect(fresh.getByTestId('map-progress')).toHaveText('还没有点亮，共 12 个')
      await expect(fresh.getByTestId('node-publication-reward')).toHaveText(/^古树普洱试饮装 1 份（值\s*100\s*学分）$/)
      await shot(fresh, '⑱c2 SkillCenterFirst', 'SkillCenterFirst-390.png')
      await fresh.getByTestId('node-detail').scrollIntoViewIfNeeded()
      await shot(fresh, '⑱c2 点亮后', 'SkillCenterFirst-detail-390.png')

      // ⑱b: no maps.
      await fresh.unroute(TREES)
      await fresh.route(TREES, async (route) => {
        const response = await route.fetch()
        await route.fulfill({ response, json: { ...(await response.json() as object), items: [] } })
      })
      await fresh.goto('/taker/maps')
      await expect(fresh.getByTestId('maps-empty')).toBeVisible()
      await shot(fresh, '⑱b SkillsEmpty', 'SkillsEmpty-390.png')
    } finally {
      await other.close()
    }
  })
})
