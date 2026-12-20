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
    await expect(page.locator('[data-ai-launch]')).toBeVisible()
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
    await page.locator('[data-ai-launch]').click()
    await expect(page.locator('[data-ai-plan]')).toBeVisible()
    await page.getByRole('button', { name: '关闭' }).click()
    await expect(page.locator('[data-ai-drawer]')).toBeHidden()
    await expect(page.locator('[data-ai-launch]')).toBeFocused()
    await context.close()
  })
}

// Nothing sits under the launcher (#1176 × #1177: it covered a button of the home page): on every page of the site
// (the sitemap: three languages), at every width the site is drawn for, scrolled to the bottom, no link or button
// meets the launcher's box. The footer keeps the launcher's height free below its last row while it shows (site.css).
test('no link or button is under the AI launcher at the bottom of any /biz/ page', async ({ browser, request }) => {
  test.setTimeout(600_000)
  const sitemap = await (await request.get('/biz/sitemap.xml')).text()
  const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/biz\/[^<]*)<\/loc>/g)].map(([, path]) => path)
  expect(paths.length).toBeGreaterThan(40)
  const under: string[] = []
  for (const [width, height] of [[390, 844], [1024, 768], [1280, 900], [1440, 900]] as const) {
    for (const language of ['en', 'zh', 'ja'] as const) {
      const context = await browser.newContext({ viewport: { width, height },
        locale: { en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' }[language] })
      const page = await context.newPage()
      const own = paths.filter((path) => (language === 'en' ? !/^\/biz\/(zh|ja)\//.test(path) : path.startsWith(`/biz/${language}/`)))
      for (const path of own) {
        await page.goto(path)
        const launch = page.locator('[data-ai-launch]')
        await expect(launch, path).toBeVisible()
        await expect(page.locator('html')).toHaveClass(/\bai-on\b/)
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
        const found = await page.evaluate(async () => {
          await document.fonts.ready
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const launcher = document.querySelector('[data-ai-launch]')!
          const box = launcher.getBoundingClientRect()
          return [...document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [tabindex]')]
            .filter((node) => node !== launcher && !launcher.contains(node) && node.checkVisibility({ visibilityProperty: true }))
            .filter((node) => {
              const r = node.getBoundingClientRect()
              return r.width > 0 && r.height > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top
            })
            .map((node) => `${node.tagName.toLowerCase()}.${[...node.classList].join('.')} ${node.getAttribute('href') ?? node.textContent?.trim().slice(0, 30)}`)
        })
        under.push(...found.map((node) => `${width}px ${path}: ${node}`))
      }
      await context.close()
    }
  }
  expect(under).toEqual([])
})
