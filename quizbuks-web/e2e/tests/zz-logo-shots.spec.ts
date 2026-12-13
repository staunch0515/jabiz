// TEMPORARY (not committed): screenshots of the new logo for the pull request.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { approvedSponsor } from './publishing'
import { taker } from './play'
import { expect, prepareQuizbuks, setDark, signIn, test } from './support'

const OUT = '/private/tmp/claude-501/s/847260585165/scratchpad/logo-shots'
const ROOT = resolve(__dirname, '../../..')

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

async function both(page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }) {
  await page.mouse.move(0, 0)
  for (const dark of [false, true]) {
    await setDark(page, dark)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(OUT, `${name}-${dark ? 'dark' : 'light'}.png`), clip })
  }
  await setDark(page, false)
}

test.describe('the logo', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('taker sign-in and home header', async ({ page, request }) => {
    test.setTimeout(240_000)
    await page.goto('/taker/login')
    await expect(page.locator('[data-slot="entry-brand-row"]')).toBeVisible()
    await both(page, 'taker-signin-390')
    const me = await taker(request, 'Lin')
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.waitForTimeout(1000)
    await both(page, 'taker-home-header-390', { x: 0, y: 0, width: 390, height: 120 })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.waitForTimeout(800)
    await both(page, 'taker-home-1280', { x: 0, y: 0, width: 1280, height: 300 })
  })

  test('sponsor header', async ({ page, request }) => {
    test.setTimeout(240_000)
    const made = await approvedSponsor(request, 'Logo')
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page, '/sponsor/', made.email)
    await page.waitForTimeout(1500)
    await both(page, 'sponsor-header-1280', { x: 0, y: 0, width: 1280, height: 120 })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(800)
    await both(page, 'sponsor-header-390', { x: 0, y: 0, width: 390, height: 120 })
  })

  test('tab icons and home-screen icons', async ({ page }) => {
    const icons: Record<string, string> = {}
    for (const base of ['/admin/', '/taker/', '/sponsor/']) {
      await page.goto(`${base}login`)
      const href = await page.evaluate(() => {
        const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')]
        return (links.find((l) => l.type === 'image/svg+xml') ?? links.at(-1))?.href ?? ''
      })
      const body = await page.request.get(href)
      icons[base] = href.startsWith('data:') ? href
        : `data:${body.headers()['content-type']};base64,${(await body.body()).toString('base64')}`
    }
    const tab = (theme: 'light' | 'dark') => {
      const [strip, fg, active] = theme === 'light' ? ['#dee1e6', '#1f1f1f', '#ffffff'] : ['#202124', '#e8eaed', '#35363a']
      const cell = (label: string, src: string) => `<div style="display:flex;align-items:center;gap:8px;background:${active};
        border-radius:8px 8px 0 0;padding:8px 14px;width:220px;font:13px system-ui;color:${fg}">
        <img src="${src}" width="16" height="16"><span>${label}</span></div>`
      return `<div style="background:${strip};display:flex;gap:4px;padding:8px 8px 0">${cell('Admin · QuizBuks', icons['/admin/'])}
        ${cell('好好学习吧', icons['/taker/'])}${cell('QuizBuks for Sponsors', icons['/sponsor/'])}</div>`
    }
    await page.setViewportSize({ width: 740, height: 44 })
    for (const theme of ['light', 'dark'] as const) {
      await page.setContent(`<body style="margin:0">${tab(theme)}</body>`)
      await page.screenshot({ path: join(OUT, `tab-icons-${theme}.png`) })
    }
    const file = (path: string) => `data:image/png;base64,${readFileSync(join(ROOT, path)).toString('base64')}`
    const ios = file('quizbuks-mobile/ios/xcode/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
    const android = file('quizbuks-mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_maskable.png')
    const pwa = file('quizbuks-web/brands/quizbuks/public/icon-maskable-512.png')
    const touch = file('quizbuks-web/brands/quizbuks/public/apple-touch-icon.png')
    const phone = (theme: 'light' | 'dark') => {
      const [bg, fg] = theme === 'light' ? ['linear-gradient(#c9e4f5,#f3e7d3)', '#111'] : ['linear-gradient(#0b1a2b,#1c1c1e)', '#fff']
      const app = (label: string, src: string, radius: string) => `<div style="display:flex;flex-direction:column;
        align-items:center;gap:6px;width:76px;font:12px system-ui;color:${fg}"><img src="${src}" width="60" height="60"
        style="border-radius:${radius}"><span>${label}</span></div>`
      return `<div style="background:${bg};width:390px;height:220px;display:flex;gap:16px;justify-content:center;
        align-items:center">${app('iOS App', ios, '13px')}${app('iOS 网页', touch, '13px')}${app('Android', android, '50%')}
        ${app('PWA', pwa, '50%')}</div>`
    }
    await page.setViewportSize({ width: 390, height: 220 })
    for (const theme of ['light', 'dark'] as const) {
      await page.setContent(`<body style="margin:0">${phone(theme)}</body>`)
      await page.screenshot({ path: join(OUT, `phone-icons-${theme}.png`) })
    }
  })
})
