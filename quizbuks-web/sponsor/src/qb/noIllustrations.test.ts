import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as marks from './BrandMark'

/*
 * No illustrations (the requester on 2026-12-16, docs/quizbuks/plans/Q32-visual-refresh.md): an empty list has a title,
 * a sentence and at most one button (⑦c), a missing cover is a still block of one colour (`CoverBlank`). The only
 * drawing left is the platform's mark. This file is the same in both SPAs (src/qb) and reads the SPA it is in.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')
const THIS = relative(SRC, fileURLToPath(import.meta.url))
const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.(tsx?|css)$/.test(path) && path !== THIS)
  .map((path) => [path, readFileSync(join(SRC, path), 'utf8')] as const)

describe('no illustrations', () => {
  it('keeps only the platform mark in qb/BrandMark', () => {
    expect(Object.keys(marks).sort()).toEqual(['BrandMark', 'Wordmark', 'markWithIds'])
  })

  it('has no illustration components or the file they were in', () => {
    const gone = /\b(EmptyArt|CoverPlaceholder|placeholderIndex|GrowthArt|PlanArt)\b|qb\/Illustrations|\.\.?\/Illustrations'/
    expect(sources.filter(([, text]) => gone.test(text)).map(([path]) => path)).toEqual([])
  })

  it('draws a missing cover as one still colour, never a moving placeholder', () => {
    const source = readFileSync(join(SRC, 'qb/view/CoverBlank.tsx'), 'utf8')
    const blank = source.slice(source.indexOf('export function'))
    expect(blank).toContain('bg-qb-cover-blank')
    expect(blank).not.toMatch(/<svg|animate-|Skeleton/)
  })
})
