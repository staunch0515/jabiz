import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** The Sponsor pages' look, boards S0–S38 (the owner, 12-11): its tokens meet WCAG AA in both looks (jsdom's axe sees no colours). */
const css = readFileSync(resolve(process.cwd(), 'src/desk.css'), 'utf8')

function tokens(block: string): Record<string, string> {
  const body = new RegExp(`${block.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)![1]
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `fg` at `alpha` over `bg`, as a colour with opacity is drawn. */
function blend(fg: string, bg: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map((i) => Math.round(channel(fg, i) * alpha + channel(bg, i) * (1 - alpha))
    .toString(16).padStart(2, '0')).join('')}`
}

/** Text on its background: every pair the pages use. */
const PAIRS: [string, string][] = [
  ['foreground', 'background'], ['foreground', 'card'], ['foreground', 'popover'],
  ['muted-foreground', 'background'], ['muted-foreground', 'card'], ['muted-foreground', 'muted'],
  ['primary', 'background'], ['primary', 'card'], ['primary-foreground', 'primary'],
  ['background', 'foreground'], ['secondary-foreground', 'secondary'], ['accent-foreground', 'accent'],
  ['qb-desk-avatar-foreground', 'qb-desk-avatar'], ['qb-desk-bar-foreground', 'qb-desk-bar'],
  ['primary-foreground', 'qb-desk-primary-hover'], ['success-foreground', 'success'], ['warning', 'card'],
  ['warning-foreground', 'warning'], ['qb-desk-ok-foreground', 'qb-desk-ok'], ['qb-desk-warn-foreground', 'qb-desk-warn'],
  ['qb-desk-bad-foreground', 'qb-desk-bad'],
  ['qb-desk-alert-foreground', 'qb-desk-alert'], ['qb-desk-alert-text', 'background'], ['qb-desk-alert-text', 'card'],
  ['qb-desk-chip-foreground', 'secondary'], ['qb-desk-medal-foreground', 'qb-desk-medal'],
  ['entry-panel-foreground', 'entry-panel'], ['entry-warn-foreground', 'entry-warn'],
  ['qb-desk-tip-foreground', 'qb-desk-tip'], ['qb-desk-tip-icon', 'background'], ['qb-desk-tip-icon', 'card'],
  ['qb-desk-tip-active', 'qb-desk-tip-active-bg'],
  ['foreground', 'qb-desk-choice'], ['primary', 'qb-desk-choice'], ['qb-desk-ai-foreground', 'qb-desk-ai'],
  ['qb-desk-caution-foreground', 'qb-desk-caution'],
]

describe('the Sponsor theme (boards S0–S38)', () => {
  it.each([':root', '.dark'])('%s: every text pair is at least 4.5:1', (block) => {
    const t = tokens(block)
    for (const [text, back] of PAIRS) {
      expect(t[text], `${block} --${text}`).toBeDefined()
      expect(contrast(t[text], t[back]), `${block} ${text} on ${back}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each([':root', '.dark'])('%s: the primary\'s hover (90 %%) and its 10 %% tint keep 4.5:1', (block) => {
    const t = tokens(block)
    // White (or ink) on the default button at hover, over a card; the primary on its tint over the accent (a pill).
    expect(contrast(t['primary-foreground'], blend(t.primary, t.card, 0.9))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.primary, blend(t.primary, t.accent, 0.1))).toBeGreaterThanOrEqual(4.5)
  })

  it.each([':root', '.dark'])('%s: S14\'s head and the phones stay dark (darker than the page in the dark look too)',
    (block) => {
      const t = tokens(block)
      for (const dark of ['qb-desk-bar', 'qb-device-frame']) {
        expect(luminance(t[dark]), `${block} --${dark}`).toBeLessThan(0.02)
        expect(luminance(t[dark]), `${block} --${dark}`).toBeLessThanOrEqual(luminance(t.background))
      }
    })

  it('is the boards\': the page, the cards, the text, the green, the chips and lines, the alert and the avatar', () => {
    expect(tokens(':root')).toMatchObject({ background: '#faf8f4', card: '#ffffff', foreground: '#14201c',
      'muted-foreground': '#5f6b66', secondary: '#eee8dc', border: '#ebe6dc', 'qb-outline': '#ddd6c8', input: '#ddd6c8',
      primary: '#0f6b5c', 'qb-desk-primary-hover': '#0a4f44', 'qb-desk-alert': '#c2410c', 'qb-desk-ok': '#e8f1ee',
      'qb-desk-ok-foreground': '#0f4f43', 'qb-desk-warn': '#fbe9d6', 'qb-desk-warn-foreground': '#8a3b00',
      'qb-desk-bad': '#fdecea', 'qb-desk-bad-foreground': '#9b1c1c',
      'qb-desk-avatar': '#2f4f43', 'qb-desk-avatar-foreground': '#ffffff',
      'qb-desk-choice': '#eaf3f1', 'qb-desk-ai': '#e0efe9', 'qb-desk-ai-foreground': '#0f6b5c',
      'qb-desk-caution': '#fbe9d6', 'qb-desk-caution-foreground': '#5a2a00' })
    // The dark look (the boards have none; the main session's set).
    expect(tokens('.dark')).toMatchObject({ background: '#151816', card: '#1c201e', secondary: '#2b2a25',
      primary: '#4fbfa3', 'primary-foreground': '#06231d' })
  })

  it('drops direction A: no serif, and the boards\' shapes (16 px cards, 10 px inputs, pill buttons, 32 / 800 titles)', () => {
    expect(css).not.toMatch(/serif|terracotta|#964622/i)
    expect(css).toMatch(/--radius-md: 10px;[\s\S]*--radius-xl: 16px;/)
    expect(css).toMatch(/\[data-variant='default'\][^{]*\{\s*border-radius: 9999px/)
    expect(css).toMatch(/\[data-slot='page-title'\] \{\s*font-size: 2rem;[^}]*font-weight: 800/)
    expect(css).toMatch(/\[data-slot='input'\][^{]*\{\s*border-radius: 0.625rem/)
    // A combobox is a select, not a pill button (S11's 知识问答 beside its version, P32b1).
    expect(css).toMatch(/\[data-slot='combobox'\] \[role='combobox'\]\[data-variant\] \{\s*border-radius: 0.625rem/)
    // A search field is a pill unless it opts out (S3 帮助 is 10 px).
    expect(css).toMatch(/\[data-slot='input'\]\[type='search'\]:not\(\[data-shape='box'\]\) \{\s*border-radius: 9999px/)
  })
})

describe('the phones drawn on the Sponsor pages (S9, S11/S12, S14, S33)', () => {
  // A phone stands for a device: dark in both looks, from the fixed token, never the ink that turns light in the dark.
  it.each([
    'src/content/EditorPhone.tsx', 'src/publishing/StartPagePanel.tsx', 'src/preview/PreviewPage.tsx',
    'src/page/PagePreview.tsx', 'src/scholars/notices/NoticePreview.tsx', 'src/criteria/CustomItemsPage.tsx',
    'src/shell/Placeholder.tsx',
  ])('%s frames its phone with --qb-device-frame', (file) => {
    const source = readFileSync(resolve(process.cwd(), file), 'utf8')
    expect(source).toMatch(/(bg|border)-qb-device-frame/)
    expect(source).not.toMatch(/border-(\[\d+px\]|8) border-foreground|border-foreground[^']*border-(\[\d+px\]|8)/)
  })

  // The phone's own buttons are the Taker app's ink (boards S9, S11, S12, S14: 开始挑战 / 下一题 #0f1a17), not the green.
  it.each(['src/content/EditorPhone.tsx', 'src/publishing/StartPagePanel.tsx', 'src/preview/PreviewPage.tsx'])(
    '%s draws the phone\'s buttons in the Learner app\'s ink', (file) => {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8')
      expect(source).toMatch(/bg-foreground text-background/)
      expect(source).not.toMatch(/bg-primary text-primary-foreground block rounded-full/)
    })
})

describe('the ⓘ on a dark bar (S0i, 8199)', () => {
  it('is the dark set, in both appearances', () => {
    const tip = (set: Record<string, string>) => Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('qb-desk-tip')))
    expect(tip(tokens("\\[data-tip-tone='dark'\\]"))).toEqual(tip(tokens('.dark')))
    expect(tip(tokens('.dark'))).toMatchObject({ 'qb-desk-tip-ring': '#7d8a85', 'qb-desk-tip': '#eef3f1' })
  })
})
