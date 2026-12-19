import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { expect, type Locator, type Page } from '@playwright/test'

/*
 * Layout stability (需求方 2026-12-19: no element may jump or change size when a page's content changes state). A
 * state change (a tab, a step, a notice appearing, a countdown present or not, a placeholder turning into content, a
 * button busy, another language) is checked by measuring the watched elements before and after it: each keeps its
 * place and, unless said otherwise, its size, within 1 px (backend/quizbuks/CLAUDE.md §6, "布局稳定").
 */

/**
 * What is compared for a watched element: its place and size (`box`, the default); its top-left corner and width only
 * (`top`: a box whose content may grow downwards, nothing above or beside it moving); its top-left corner only (`place`);
 * its top and height only (`vertical`: a centred line of text in another language, whose width is the text's own); or
 * its top only (`y`: the first thing of a list, a placeholder before and a post or an empty list after).
 */
export type Watch = Locator | { locator: Locator; compare: 'box' | 'top' | 'place' | 'vertical' | 'y' }

/** An element's box in page coordinates (scrolling does not count as a move). */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface LayoutChange {
  name: string
  dx: number
  dy: number
  dw: number
  dh: number
}

/** The tolerance: 1 px (sub-pixel rounding of fonts and borders). */
export const LAYOUT_TOLERANCE = 1

function normalise(watch: Watch) {
  return 'locator' in watch && 'compare' in watch ? watch : { locator: watch as Locator, compare: 'box' as const }
}

/** The page's boxes of the watched elements, after fonts and animations have settled. */
export async function boxesOf(page: Page, watched: Record<string, Watch>): Promise<Record<string, Box>> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await animationsSettled(page)
  const boxes: Record<string, Box> = {}
  for (const [name, watch] of Object.entries(watched)) {
    const { locator } = normalise(watch)
    // Attached, not necessarily visible: a line kept empty (visibility: hidden) keeps its box.
    await expect(locator, `${name} is on the page`).toBeAttached()
    boxes[name] = await locator.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      // Places in the page's content, not on the screen: a scroll (the window's, or a column's that scrolls on its own)
      // moves no element in it.
      let x = rect.x + window.scrollX
      let y = rect.y + window.scrollY
      for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
        x += parent.scrollLeft
        y += parent.scrollTop
      }
      return { x, y, width: rect.width, height: rect.height }
    })
  }
  return boxes
}

/** The differences between two measurements beyond the tolerance (for a report as well as the check). */
export function changesBetween(watched: Record<string, Watch>, before: Record<string, Box>, after: Record<string, Box>,
  tolerance = LAYOUT_TOLERANCE): LayoutChange[] {
  const changes: LayoutChange[] = []
  for (const [name, watch] of Object.entries(watched)) {
    const { compare } = normalise(watch)
    const a = before[name]
    const b = after[name]
    const d = { name, dx: round(b.x - a.x), dy: round(b.y - a.y), dw: round(b.width - a.width), dh: round(b.height - a.height) }
    if (compare === 'top') d.dh = 0
    if (compare === 'y') {
      d.dx = 0
      d.dw = 0
      d.dh = 0
    }
    if (compare === 'vertical') {
      d.dx = 0
      d.dw = 0
    }
    if (compare === 'place') {
      d.dw = 0
      d.dh = 0
    }
    if ([d.dx, d.dy, d.dw, d.dh].some((v) => Math.abs(v) > tolerance)) changes.push(d)
  }
  return changes
}

function round(value: number) {
  return Math.round(value * 10) / 10
}

/**
 * Measures the watched elements, makes the change (which waits for the new state itself), measures again and expects
 * no element moved or changed size by more than 1 px. Returns what changed (empty when it passes).
 */
export async function expectNoLayoutShift(page: Page, label: string, watched: Record<string, Watch>,
  change: () => Promise<void>, options: { tolerance?: number } = {}) {
  const before = await boxesOf(page, watched)
  await change()
  const after = await boxesOf(page, watched)
  const changes = changesBetween(watched, before, after, options.tolerance)
  if (process.env.LAYOUT_REPORT) console.log(`LAYOUT ${label} @${page.viewportSize()?.width}: ${JSON.stringify(changes)}`)
  const width = page.viewportSize()?.width
  // Soft: one run reports every state that moves, not only the first.
  expect.soft(changes, `${label} at ${width}px: ${changes.map((c) =>
    `${c.name} moved ${c.dx},${c.dy} and grew ${c.dw}×${c.dh}`).join('; ')}`).toEqual([])
  return changes
}

/** The two widths every check runs at: a phone and a desktop. */
export const LAYOUT_WIDTHS = [
  { name: 'phone', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
] as const

/**
 * The blocks the entry page's dark column shows, top to bottom (its visible children, by their slot or testid and
 * text): two tabs of one page show the same column, not merely blocks in the same places (需求方 2026-12-20).
 */
export async function visiblePanelBlocks(page: Page): Promise<string[]> {
  return page.locator('[data-slot=entry-panel]').evaluate((panel) => {
    const blocks: string[] = []
    const visit = (element: Element) => {
      for (const child of Array.from(element.children)) {
        const style = getComputedStyle(child)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        const name = child.getAttribute('data-slot') ?? child.getAttribute('data-testid')
        // The column's own wrappers have no name: their children are its blocks.
        if (!name) {
          visit(child)
          continue
        }
        blocks.push(`${name}: ${(child.textContent ?? '').replace(/\s+/g, ' ').trim()}`)
      }
    }
    visit(panel)
    return blocks
  })
}
