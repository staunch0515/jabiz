import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** The Sponsor pages' look, direction A (S1): its tokens meet WCAG AA in both appearances (jsdom's axe sees no colours). */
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
  ['qb-desk-avatar-foreground', 'qb-desk-avatar'],
]

describe('the Sponsor theme (S1, direction A)', () => {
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

  it('is the board\'s: paper, terracotta, ink and the avatar\'s colours', () => {
    expect(tokens(':root')).toMatchObject({ background: '#f7f5f0', primary: '#964622', foreground: '#1f1d1a',
      'qb-desk-avatar': '#d9cbb4', 'qb-desk-avatar-foreground': '#5a4630' })
    // Latin, digits and "·" from a Latin serif before the Chinese one (no full-width "·" in "要你处理的 · 3 件").
    expect(css).toMatch(/--qb-desk-serif: "QB Desk Latin Serif", "Noto Serif SC"/)
    expect(css).toMatch(/unicode-range: U\+0020-007E, U\+00A0, U\+00B7/)
  })
})
