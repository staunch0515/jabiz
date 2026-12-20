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

/*
 * The whole page, not a few hand-picked elements (需求方 2026-12-20: "the heading kept its place" is not enough; a block
 * that pops in or out is a jump, and so is a card whose height changes). `expectSamePage` measures every block of the
 * page before and after a state change and fails when any block moves, changes size, appears or disappears, except
 * inside the parts named as the ones that genuinely change (whose own box must still stay the same).
 */

/** One block of the page: where it is, and whether it shows (an element kept with `visibility: hidden` does not). */
export interface Block {
  key: string
  box: Box
  visible: boolean
  /** A loading placeholder (a skeleton, a `…-placeholder` / `…-loading` element): replaced by the content in its frame. */
  placeholder: boolean
  /** A list that may grow downwards from where it is (`growing`): what comes after it is not compared. */
  growing: boolean
  /**
   * Whether its box can be seen (a background, a border, a shadow; a picture, a field, a button): a card whose height
   * changes is a jump; a column without an edge that gets longer is only the page getting longer (what is under it
   * moving is the jump, and is reported as such).
   */
  painted: boolean
  /** Out of the flow (absolute or fixed): a badge or a pill over the page, which moves nothing when it comes. */
  floating: boolean
  /** One of the parts named as genuinely changing (`changing`). */
  changing?: boolean
  /** A picture or a field's value: it fills a box sized for it (a cover, a select), which is compared instead. */
  filling?: boolean
  /** A known jump left for a decision (`left`). */
  left?: boolean
}

export interface SamePageOptions {
  /** Where to look (default `#root`, the SPA's mount; overlays in portals are outside it). */
  root?: string
  /**
   * The parts that genuinely change: their own box is compared, what is inside them is not; one that comes or goes (a
   * tab's own content in place of another's) is that part changing, what is around it is compared as ever.
   */
  changing?: string[]
  /**
   * Lists whose length is the content's (a page of rows after three placeholder rows): their top, left and width are
   * compared, not their height; what is inside them and what comes after them is not.
   */
  growing?: string[]
  /** Parts left out altogether (a toast, a video's moving picture). */
  ignore?: string[]
  /**
   * Known jumps left for a decision, each named in the audit (docs/quizbuks/reviews/layout-jump-audit-2026-12-20.md,
   * "Left"): a notice that comes above what was drawn. Its coming and what is below it are not compared; remove the
   * entry with the fix.
   */
  left?: string[]
  /**
   * One name for what is the same place in both states though drawn by another element (the tab pages of one area,
   * each its own component; 「下一题」 that becomes 「提交」): selector → name.
   */
  alias?: Record<string, string>
  /** How deep under the root to look (default 14). */
  depth?: number
  tolerance?: number
  /** A directory for the before/after pictures of a failing change (default: env LAYOUT_SHOTS). */
  shots?: string
}

export interface BlockChange {
  key: string
  kind: 'moved' | 'resized' | 'appeared' | 'disappeared'
  dx?: number
  dy?: number
  dw?: number
  dh?: number
}

/** What a placeholder is called in the apps and on the site (⑦d's `Loading`, `Skeleton`, `RowsLoading`, `.ph`). */
const PLACEHOLDER = '[data-slot=skeleton], [data-testid*=placeholder], [data-testid$=-loading], [data-testid=loading], [data-testid=rows-loading], [role=status][aria-busy=true], .ph, .ph-line'

/** Every block under the root, keyed by its path (test ids and slots where there are, else tag and place). */
export async function blocksOf(page: Page, options: SamePageOptions = {}): Promise<Record<string, Block>> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await animationsSettled(page)
  return page.evaluate(({ root, changing, growing, ignore, alias, depth, placeholder, left }) => {
    const blocks: Record<string, Block> = {}
    const top = document.querySelector(root)
    if (!top) return blocks
    const matches = (element: Element, selectors: string[]) => selectors.some((selector) => element.matches(selector))
    const segment = (element: Element) => {
      const named = Object.entries(alias).find(([selector]) => element.matches(selector))
      if (named) return `[${named[1]}]`
      const id = element.getAttribute('data-testid')
      const tag = element.tagName.toLowerCase()
      let index = 0
      for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.tagName === element.tagName && sibling.getAttribute('data-testid') === id) index++
      }
      if (id) return `[${id}]${index ? `:${index}` : ''}`
      const slot = element.getAttribute('data-slot')
      return slot ? `${tag}{${slot}}${index ? `:${index}` : ''}` : `${tag}:${index}`
    }
    // A placeholder, or an element holding nothing but placeholders (a line's box around its grey bar).
    const greyOnly = (element: Element): boolean => element.matches(placeholder) || (element.children.length > 0
      && !Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      && Array.from(element.children).every(greyOnly))
    const walk = (element: Element, path: string, level: number, shown: boolean, inPlaceholder: boolean, inFloating: boolean) => {
      for (const child of Array.from(element.children)) {
        const tag = child.tagName.toLowerCase()
        if (['script', 'style', 'template', 'noscript', 'link', 'meta', 'br', 'wbr'].includes(tag)) continue
        if (matches(child, ignore)) continue
        const style = getComputedStyle(child)
        const key = `${path}/${segment(child)}`
        if (style.display === 'none') continue
        const isPlaceholder = inPlaceholder || greyOnly(child)
        if (style.display === 'contents') {
          walk(child, key, level, shown, isPlaceholder, inFloating)
          continue
        }
        const rect = child.getBoundingClientRect()
        // What a closed <details> holds besides its summary is not drawn, though the browser gives it a box.
        const folded = child.parentElement?.matches('details:not([open])') === true && tag !== 'summary'
        const visible = shown && !folded && style.visibility !== 'hidden' && Number(style.opacity) > 0 && rect.width > 0 && rect.height > 0
        // Inline text (a word in bold, a link in a sentence) is part of its line; the line is the block.
        const inline = style.display === 'inline' && !['img', 'svg', 'video', 'iframe', 'canvas', 'input', 'select', 'textarea', 'button'].includes(tag)
        const isGrowing = matches(child, growing)
        if (!inline) {
          let x = rect.x + window.scrollX
          let y = rect.y + window.scrollY
          for (let parent = child.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
            x += parent.scrollLeft
            y += parent.scrollTop
          }
          const clear = (colour: string) => colour === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(colour)
          const sides = ['Top', 'Right', 'Bottom', 'Left'] as const
          const painted = !clear(style.backgroundColor) || style.backgroundImage !== 'none' || style.boxShadow !== 'none'
            || sides.some((side) => parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0
              && !clear(style.getPropertyValue(`border-${side.toLowerCase()}-color`)))
            || ['img', 'svg', 'video', 'iframe', 'canvas', 'input', 'select', 'textarea', 'button'].includes(tag)
          // A pill kept in a sticky place of no height (`TopPill`) floats as much as an absolute badge.
          const floating = inFloating || style.position === 'absolute' || style.position === 'fixed'
            || (style.position === 'sticky' && rect.height === 0)
          blocks[key] = { key, box: { x, y, width: rect.width, height: rect.height }, visible, placeholder: isPlaceholder,
            growing: isGrowing, painted, floating, changing: matches(child, changing),
            filling: ['img', 'picture', 'video', 'canvas'].includes(tag) || child.matches('[data-slot=select-value]'),
            left: matches(child, left) }
        }
        if (tag === 'svg' || isGrowing || isPlaceholder || matches(child, changing) || level + 1 >= depth || inline) continue
        walk(child, key, level + 1, shown && Number(style.opacity) > 0, false,
          inFloating || style.position === 'absolute' || style.position === 'fixed' || (style.position === 'sticky' && rect.height === 0))
      }
    }
    walk(top, '', 0, true, false, false)
    // Where the first screen ends, in the page's coordinates: a change wholly below it is not seen as it happens.
    blocks['#screen'] = { key: '#screen', box: { x: 0, y: window.scrollY, width: window.innerWidth, height: window.innerHeight },
      visible: false, placeholder: false, growing: false, painted: false, floating: false }
    return blocks
  }, { root: options.root ?? '#root', changing: options.changing ?? [], growing: options.growing ?? [], ignore: options.ignore ?? [],
    alias: options.alias ?? {}, depth: options.depth ?? 14, placeholder: PLACEHOLDER, left: options.left ?? [] })
}

const parentOf = (key: string) => key.slice(0, key.lastIndexOf('/'))

/**
 * What differs between two measurements of the whole page: blocks moved, resized, appeared or gone (outermost only).
 * A placeholder that gives way to the content in the same frame (its parent kept its box) is not a change; neither is a
 * growing list's height, nor what comes after it.
 */
export function blockChanges(before: Record<string, Block>, after: Record<string, Block>, tolerance = LAYOUT_TOLERANCE): BlockChange[] {
  // Same place, and the same size where the size can be seen.
  const kept = (key: string) => {
    const a = before[key]
    const b = after[key]
    if (!a?.visible || !b?.visible) return false
    const deltas = [a.box.x - b.box.x, a.box.y - b.box.y]
    if (a.painted && !a.growing) deltas.push(a.box.width - b.box.width)
    // Its height counts unless its foot is below the first screen both times (the page got longer out of sight).
    const screen = before['#screen']?.box
    const footsBelow = screen && Math.min(a.box.y + a.box.height, b.box.y + b.box.height) >= screen.y + screen.height - tolerance
    if (a.painted && !a.growing && !footsBelow) deltas.push(a.box.height - b.box.height)
    return deltas.every((d) => Math.abs(d) <= tolerance)
  }
  const shown = (blocks: Record<string, Block>, key: string) => blocks[key]?.visible === true
  // The bottoms of the growing lists, before and after: what starts below them is the rest of the page after a list.
  const growing = Object.values(before).filter((b) => b.growing && b.visible && after[b.key]?.visible)
  const afterAList = (key: string) => growing.some((list) => !key.startsWith(`${list.key}/`) && key !== list.key
    && (before[key] ? before[key].box.y >= list.box.y + list.box.height - tolerance : true)
    && (after[key] ? after[key].box.y >= after[list.key].box.y + after[list.key].box.height - tolerance : true))
  // A known jump left for a decision: the notice that came, and what starts below its top.
  const lefts = Object.values(after).filter((b) => b.left && b.visible && !before[b.key]?.visible)
  const belowALeft = (key: string) => lefts.some((note) => key === note.key || key.startsWith(`${note.key}/`)
    || (after[key] ? after[key].box.y >= note.box.y - tolerance : false))
  // Parents that held a placeholder before and kept their box: their children are the content that replaced it.
  const filledFrames = new Set<string>()
  for (const block of Object.values(before)) {
    // A placeholder kept unseen for its first moments (⑦d's `Loading` draws nothing for 0.3 s) holds its place too.
    if (!block.placeholder || !(block.box.width > 0 && block.box.height > 0)) continue
    for (let key = parentOf(block.key); key; key = parentOf(key)) {
      if (kept(key) || (before[key]?.growing && after[key]?.visible)) { filledFrames.add(key); break }
      if (!before[key]?.placeholder) break
    }
  }
  const boxKeptFor = (key: string) => {
    for (let parent = parentOf(key); parent; parent = parentOf(parent)) {
      if (before[parent]?.painted || after[parent]?.painted) return kept(parent)
    }
    return false
  }
  const inFilledFrame = (key: string) => {
    for (let parent = parentOf(key); parent; parent = parentOf(parent)) if (filledFrames.has(parent)) return true
    return false
  }
  const changes: BlockChange[] = []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    const a = shown(before, key)
    const b = shown(after, key)
    if (!a && !b) continue
    if (afterAList(key) || belowALeft(key)) continue
    if (!a || !b) {
      if (inFilledFrame(key)) continue
      // Shown in a place that was kept for it (`invisible`), or hidden leaving its place: nothing else can move.
      if (before[key] && after[key] && ['x', 'y', 'width', 'height'].every((side) =>
        Math.abs(before[key].box[side as 'x'] - after[key].box[side as 'x']) <= tolerance)) continue
      // A badge or a pill over the page: it covers, it moves nothing.
      if ((a ? before : after)[key].floating) continue
      // The part that changes, drawn by another element in the other state.
      if ((a ? before : after)[key].changing) continue
      // A picture or a value coming into the painted box kept for it (a cover's frame, a select's field).
      if ((a ? before : after)[key].filling && boxKeptFor(key)) continue
      changes.push({ key, kind: a ? 'disappeared' : 'appeared' })
      continue
    }
    const p = before[key].box
    const q = after[key].box
    const d = { dx: round(q.x - p.x), dy: round(q.y - p.y), dw: round(q.width - p.width), dh: round(q.height - p.height) }
    if (before[key].growing) d.dh = 0
    // A box around a growing list whose height changed by the list's: the list's length, seen from outside.
    if (d.dh && Math.abs(d.dx) <= tolerance && Math.abs(d.dy) <= tolerance && Math.abs(d.dw) <= tolerance
      && growing.some((list) => list.key.startsWith(`${key}/`)
        && Math.abs((after[list.key].box.height - list.box.height) - d.dh) <= tolerance)) d.dh = 0
    if (!before[key].painted || !after[key].painted) {
      d.dw = 0
      d.dh = 0
    }
    // Only its height, and its foot below the screen before and after: the page got longer out of sight.
    const screen = before['#screen']?.box
    if (screen && d.dh && Math.abs(d.dx) <= tolerance && Math.abs(d.dy) <= tolerance && Math.abs(d.dw) <= tolerance
      && Math.min(p.y + p.height, q.y + q.height) >= screen.y + screen.height - tolerance) d.dh = 0
    if (Math.abs(d.dw) > tolerance || Math.abs(d.dh) > tolerance) changes.push({ key, kind: 'resized', ...d })
    else if (Math.abs(d.dx) > tolerance || Math.abs(d.dy) > tolerance) changes.push({ key, kind: 'moved', ...d })
  }
  // Only the outermost of each change: a block inside one that appeared, or that moved with its moved parent, is the
  // same change.
  const byKey = new Map(changes.map((c) => [c.key, c]))
  return changes.filter((change) => {
    for (let key = parentOf(change.key); key; key = parentOf(key)) {
      const parent = byKey.get(key)
      if (!parent) continue
      if (parent.kind === 'appeared' || parent.kind === 'disappeared') return false
      if (change.kind === 'moved' && Math.abs((parent.dx ?? 0) - (change.dx ?? 0)) <= tolerance
        && Math.abs((parent.dy ?? 0) - (change.dy ?? 0)) <= tolerance) return false
    }
    return true
  })
}

export function describeChange(change: BlockChange) {
  if (change.kind === 'appeared' || change.kind === 'disappeared') return `${change.key} ${change.kind}`
  return `${change.key} ${change.kind} ${change.dx},${change.dy} ${change.dw}×${change.dh}`
}

let shotCounter = 0

/**
 * Measures every block of the page, makes the change (which waits for the new state itself), measures again, and
 * expects the two states to be the same page: no block moved, changed size, appeared or disappeared beyond 1 px, other
 * than inside `changing` and a placeholder giving way to its content in the same frame. A failing change leaves its
 * before/after pictures in `shots` (or env LAYOUT_SHOTS).
 */
export async function expectSamePage(page: Page, label: string, change: () => Promise<void>, options: SamePageOptions = {}) {
  const directory = options.shots ?? process.env.LAYOUT_SHOTS
  const before = await blocksOf(page, options)
  const picture = directory ? await page.screenshot({ fullPage: false }) : undefined
  await change()
  const after = await blocksOf(page, options)
  const changes = blockChanges(before, after, options.tolerance)
  const width = page.viewportSize()?.width
  if (process.env.LAYOUT_REPORT) console.log(`SAMEPAGE ${label} @${width}: ${changes.length} ${JSON.stringify(changes.slice(0, 12).map(describeChange))}`)
  // LAYOUT_SHOTS_ALL also keeps the pictures of the switches that pass (the audit's pictures after a fix).
  if ((changes.length || process.env.LAYOUT_SHOTS_ALL) && directory && picture) {
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(directory, { recursive: true })
    const name = `${String(++shotCounter).padStart(3, '0')}-${label.replace(/[^\p{L}\p{N}]+/gu, '-')}-${width}`
    writeFileSync(`${directory}/${name}-before.png`, picture)
    writeFileSync(`${directory}/${name}-after.png`, await page.screenshot({ fullPage: false }))
  }
  expect.soft(changes.map(describeChange), `${label} at ${width}px is the same page`).toEqual([])
  return changes
}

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
