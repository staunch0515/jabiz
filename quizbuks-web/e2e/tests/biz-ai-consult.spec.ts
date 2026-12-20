import type { Page } from '@playwright/test'
import { aiReady } from './ai'
import { expect, expectAccessible, prepareQuizbuks, setAppearance, setControlledParam, test } from './support'

/**
 * The business site's AI consultation for visitors (boards B11, Ai, AiStates, AiPhone; platform decision D100): no
 * sign-in, five free answers, the provider answered by the local stub. A visitor answers the home page's question,
 * the drawer opens and the AI asks until the plan; the answers are used up. Screenshots at 1280 and 390 are kept for
 * the pull request's table. The site draws only the light appearance (B0); axe runs on both all the same.
 */
let ready = false

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
  await aiReady(request)
  if (!ready) {
    await setControlledParam(request, 'qb.ai.consult.enabled', 'true')
    await setControlledParam(request, 'qb.ai.consult.visitor-daily', '200')
    ready = true
  }
})

async function shot(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

/** Answers the question the drawer asks now with its first option, and waits for the next turn. */
async function answerFirst(page: Page, asked: number) {
  const drawer = page.locator('[data-ai-drawer]')
  const options = drawer.locator('.ai-opts[role="group"] button.ai-opt')
  await expect(options.first()).toBeEnabled({ timeout: 60_000 })
  await options.first().click()
  await expect(drawer.locator('.ai-me')).toHaveCount(asked)
}

for (const [width, height] of [[1280, 900], [390, 844]] as const) {
  test(`a visitor answers five times free and gets a plan (${width})`, async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' })
    const page = await context.newPage()
    await page.goto('/biz/zh/')

    // Board Ai: the section and its card with the opening question; the button at the bottom right of every page.
    const home = page.locator('[data-ai-home]')
    await expect(home).toBeVisible()
    await expect(home).toContainText('说说你的生意，AI 告诉你怎么用')
    const card = home.locator('[data-ai-card]')
    await expect(card).toContainText('我会问你 5 个问题，然后给你一份方案。')
    await expect(card).toContainText('你做什么行业？')
    await expect(card).toContainText('还可以回答 5 次 · 免费')
    await expect(card).toContainText('不用注册。')
    await expect(card.getByRole('link', { name: 'AI 使用说明' })).toHaveAttribute('href', '/biz/zh/legal/ai/')
    // The launcher steps aside while a link or button is in its corner (the hero's CTA may be there at the top).
    await expect(page.locator('[data-ai-launch]')).toBeAttached()
    await card.scrollIntoViewIfNeeded()
    await shot(page, `Ai-home-${width}`)
    await expectAccessible(page, `biz AI home ${width}px`)

    // "Other industry (write below)" asks to write: the box takes the focus, nothing is sent.
    await card.getByRole('button', { name: '其他行业（在下面写）' }).click()
    await expect(card.locator('textarea')).toBeFocused()
    await expect(page.locator('[data-ai-drawer]')).toBeHidden()

    // ①–③: the chosen industry starts the round in the drawer; the count goes down at once.
    await card.getByRole('button', { name: '零售与自有品牌' }).click()
    const drawer = page.locator('[data-ai-drawer]')
    await expect(drawer).toBeVisible()
    await expect(drawer).toContainText('你好，我是')
    await expect(drawer.locator('.ai-opt.on')).toHaveText('零售与自有品牌')
    await expect(drawer.locator('[data-ai-chip]')).toHaveText('还可以回答 4 次 · 免费')
    await shot(page, `AiStates-3-${width}`)

    // ② the AI's question; ④ after three more, the last free answer in orange.
    await answerFirst(page, 2)
    await answerFirst(page, 3)
    await answerFirst(page, 4)
    await expect(drawer.locator('.ai-opts[role="group"] button.ai-opt').first()).toBeEnabled({ timeout: 60_000 })
    await expect(drawer.locator('[data-ai-chip]')).toHaveText('还可以回答 1 次 · 免费')
    await expect(drawer.locator('[data-ai-chip]')).toHaveClass(/last/)
    await expect(drawer.locator('.ai-last')).toHaveText('这是最后一次免费回答；回答后 AI 给出方案。')
    await shot(page, `AiStates-4-${width}`)
    await expectAccessible(page, `biz AI drawer ${width}px`)
    await answerFirst(page, 5)

    // ⑤ the plan: the cases page's cases, the steps, the page's own fees, then "Become a Sponsor"; nothing more to ask.
    const plan = drawer.locator('[data-ai-plan]')
    await expect(plan).toBeVisible({ timeout: 60_000 })
    await expect(plan).toContainText('你的方案')
    await expect(plan.getByRole('link', { name: /茶与农产品/ })).toHaveAttribute('href', /\/biz\/zh\/cases\/#/)
    await expect(plan).toContainText('产区、采摘与冲泡')
    await expect(plan).toContainText('具体做法')
    await expect(plan).toContainText('没有月费。')
    await expect(plan.getByRole('link', { name: '费用说明' })).toHaveAttribute('href', '/biz/zh/pricing/')
    await expect(drawer.locator('[data-ai-chip]')).toHaveText('免费的 5 次回答已用完')
    await expect(drawer.locator('textarea')).toHaveCount(0)
    await expect(drawer).toContainText('方案给好了，免费的 5 次回答也用完了。')
    await expect(drawer.locator('.ai-foot').getByRole('link', { name: '成为发起方' })).toHaveAttribute('href', '/biz/zh/sponsors/#become')
    await plan.evaluate((node) => node.scrollIntoView({ block: 'start' }))
    await shot(page, `AiStates-5-${width}`)
    // ⑤'s foot: the fees with 费用说明 (board check of B11).
    await plan.getByRole('link', { name: '费用说明' }).scrollIntoViewIfNeeded()
    await shot(page, `AiStates-5-fees-${width}`)
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await expectAccessible(page, `biz AI plan ${width}px (${appearance})`)
    }

    // The round is kept: another page reads it again; × closes and gives the focus back.
    await page.goto('/biz/zh/cases/')
    // At the bottom of a page the footer keeps the corner clear, so the launcher is there.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    await page.locator('[data-ai-launch]').click()
    await expect(page.locator('[data-ai-plan]')).toBeVisible()
    await page.getByRole('button', { name: '关闭' }).click()
    await expect(page.locator('[data-ai-drawer]')).toBeHidden()
    await expect(page.locator('[data-ai-launch]')).toBeFocused()
    await context.close()
  })
}

// Nothing is ever under the launcher (#1176 × #1177, #1180: a taller hero in CI's fonts put a CTA under it). On every
// page of the site (the sitemap: three languages): wherever the launcher shows, no link, button or field meets its box,
// and at the bottom it shows (the footer keeps the corner clear); elsewhere it steps aside (site.js keepCornerClear).
// At 375 and 1280 eight scroll positions where something meets the corner (an element of the launcher's column
// brought level with it), spread down the page; at 390, 1024 and 1440 the top and the bottom. The widths and
// languages run side by side, so the test takes about a minute (CI's e2e shards have no room for more).
test('no link or button is ever under the AI launcher on any /biz/ page', async ({ browser, request }) => {
  test.setTimeout(300_000)
  const sitemap = await (await request.get('/biz/sitemap.xml')).text()
  const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/biz\/[^<]*)<\/loc>/g)].map(([, path]) => path)
  expect(paths.length).toBeGreaterThan(40)
  const widths = [[375, 812, true], [1280, 900, true], [390, 844, false], [1024, 768, false], [1440, 900, false]] as const
  const runs = widths.flatMap((size) => (['en', 'zh', 'ja'] as const).map((language) => [...size, language] as const))
  const under = (await Promise.all(runs.map(async ([width, height, walk, language]) => {
    const found: string[] = []
    {
      const context = await browser.newContext({ viewport: { width, height },
        locale: { en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' }[language] })
      const page = await context.newPage()
      const own = paths.filter((path) => (language === 'en' ? !/^\/biz\/(zh|ja)\//.test(path) : path.startsWith(`/biz/${language}/`)))
      for (const path of own) {
        await page.goto(path)
        await expect(page.locator('[data-ai-launch]'), path).toBeAttached()
        await expect(page.locator('html')).toHaveClass(/\bai-on\b/)
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
        const problems = await page.evaluate(async (walk) => {
          await document.fonts.ready
          const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const launcher = document.querySelector('[data-ai-launch]')!
          const box = launcher.getBoundingClientRect()
          const selector = 'a[href], button, input, select, textarea, summary, [role="button"], [tabindex]'
          const others = () => [...document.querySelectorAll(selector)]
            .filter((node) => node !== launcher && !launcher.contains(node) && node.checkVisibility({ visibilityProperty: true }))
          const end = document.documentElement.scrollHeight - innerHeight
          const tops = new Set([0, end])
          if (walk) {
            // Every place an element of the launcher's column comes level with it; eight of them, spread down the page.
            const level: number[] = []
            for (const node of others()) {
              const r = node.getBoundingClientRect()
              if (r.width === 0 || r.height === 0 || r.right < box.left - 8 || r.left > box.right + 8) continue
              const top = Math.round(Math.min(end, Math.max(0, r.top + scrollY + r.height / 2 - (box.top + box.height / 2))))
              if (top > 0 && top < end && !level.some((seen) => Math.abs(seen - top) < 24)) level.push(top)
            }
            level.sort((a, b) => a - b)
            const step = Math.max(1, level.length / 8)
            for (let i = 0; i < level.length; i += step) tops.add(level[Math.floor(i)])
          }
          const found: string[] = []
          for (const top of [...tops].sort((a, b) => a - b)) {
            window.scrollTo({ top, behavior: 'instant' })
            await frames()
            const shows = launcher.checkVisibility({ visibilityProperty: true })
            if (top === end && !shows) found.push('the launcher is not there at the bottom')
            if (!shows) continue
            const now = launcher.getBoundingClientRect()
            for (const node of others()) {
              const r = node.getBoundingClientRect()
              if (r.width > 0 && r.height > 0 && r.left < now.right && r.right > now.left && r.top < now.bottom && r.bottom > now.top) {
                found.push(`at ${top}: ${node.tagName.toLowerCase()}.${[...node.classList].join('.')} ${node.getAttribute('href') ?? node.textContent?.trim().slice(0, 30)}`)
              }
            }
          }
          return found
        }, walk)
        found.push(...problems.map((problem) => `${width}px ${path}: ${problem}`))
      }
      await context.close()
    }
    return found
  }))).flat()
  expect(under).toEqual([])
})
