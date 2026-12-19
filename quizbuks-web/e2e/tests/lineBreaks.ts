import type { Locator } from '@playwright/test'
import { Parser, jaModel, jaWordModel, zhHansModel } from 'budoux'
import { loadBrand } from '../../brands/brand.mjs'
import { CJK_CHAR, linePhrases, phraseBoundaries, phraseLanguage } from '../../phrases/phrases.mjs'

/*
 * Where Chinese and Japanese short lines break (需求方 2026-12-19: 「わかりにく／い良い製品」「愿／意来店」): the lines a
 * browser drew, measured character by character, against the phrases of the shared rules (quizbuks-web/phrases with
 * BudouX, as the pages use them). A break between two Chinese or Japanese characters must fall on a phrase boundary,
 * and no line may hold one such character alone.
 */

/** One element's text and the lines the browser drew it in. */
export interface DrawnLines {
  text: string
  /** Offsets in `text` where a new line starts. */
  breaks: number[]
  /** Offsets where the element's own structure (an <em>, a <br>; not a <wbr>) separates two text nodes. */
  structure: number[]
}

/** The drawn lines of every element `locator` matches (visible ones only). */
export async function drawnLines(locator: Locator): Promise<DrawnLines[]> {
  // Visible ones only: not hidden, and not the screen readers' (a box of 1 px, clipped), whose characters stand one a
  // line without anybody seeing them.
  return locator.evaluateAll((elements) => elements.filter((e) => {
    const box = e.getBoundingClientRect()
    if (box.width < 8 || box.height < 8) return false
    for (let n: Element | null = e; n; n = n.parentElement) {
      const style = getComputedStyle(n)
      if (style.visibility === 'hidden' || style.display === 'none' || style.clipPath.startsWith('inset(50%') || style.clip.startsWith('rect(0')) return false
    }
    return true
  }).map((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let text = ''
    const structure: number[] = []
    const tops: { at: number; top: number }[] = []
    let previous: Text | null = null
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      // Two text nodes with an element other than <wbr> between them: the author's own break or emphasis.
      if (previous && text.length > 0) {
        let onlyWbr = true
        for (let n: ChildNode | null = previous.nextSibling; n && n !== node; n = n.nextSibling) {
          if (!(n instanceof HTMLElement && n.tagName === 'WBR')) onlyWbr = false
        }
        if (previous.nextSibling === null || !onlyWbr) structure.push(text.length)
      }
      const value = node.data
      for (let k = 0; k < value.length; k++) {
        if (/\s/.test(value[k])) continue
        const range = document.createRange()
        range.setStart(node, k)
        range.setEnd(node, k + 1)
        const rects = range.getClientRects()
        if (rects.length > 0) tops.push({ at: text.length + k, top: rects[rects.length - 1].top })
      }
      text += value
      previous = node
    }
    const breaks: number[] = []
    for (let k = 1; k < tops.length; k++) {
      if (tops[k].top > tops[k - 1].top + 4) breaks.push(tops[k].at)
    }
    return { text, breaks, structure }
  }))
}

const parsers = { ja: new Parser(jaModel), zh: new Parser(zhHansModel) }
const wordParsers = { ja: new Parser(jaWordModel), zh: undefined }

/** The brand's names in every language (the profile the pages are built with, QB_BRAND). */
export const BRAND_NAMES: string[] = Object.values(loadBrand().names)

/**
 * What is wrong with how `lines` were broken in `language`, as readable lines (none when all is well). `fine` is
 * whether the page cut long phrases into words (the business site, built in Node; the apps do not).
 */
export function lineBreakProblems(lines: DrawnLines, language: string, fine = false): string[] {
  const lang = phraseLanguage(language)
  if (!lang) return []
  const { text, breaks, structure } = lines
  const allowed = new Set([...structure, ...phraseBoundaries(linePhrases(parsers[lang].parse(text), lang, BRAND_NAMES, fine ? wordParsers[lang] : undefined))])
  const drawn = [0, ...breaks, text.length]
  const shown = drawn.slice(0, -1).map((start, k) => text.slice(start, drawn[k + 1]).trim()).join('／')
  const problems: string[] = []
  for (const at of breaks) {
    if (CJK_CHAR.test(text[at - 1] ?? '') && CJK_CHAR.test(text[at] ?? '') && !allowed.has(at)) problems.push(`inside a word at ${at}: ${shown}`)
  }
  for (let k = 0; k + 1 < drawn.length; k++) {
    const line = text.slice(drawn[k], drawn[k + 1])
    const letters = [...line].filter((c) => /[\p{L}\p{N}]/u.test(c))
    if (drawn.length > 2 && letters.length === 1 && CJK_CHAR.test(letters[0])) problems.push(`one character on a line: ${shown}`)
  }
  return problems
}

/** The problems of every element `locator` matches, each prefixed by `where`. */
export async function lineBreakProblemsOf(locator: Locator, language: string, where: string, fine = false): Promise<string[]> {
  return (await drawnLines(locator)).flatMap((lines) => lineBreakProblems(lines, language, fine).map((p) => `${where}: ${p}`))
}
