import { describe, expect, it } from 'vitest'
import { videoSiteName } from '../qb/video'
import { clock, missingLanguages, noteOf, placePath, spokenDuration, titleLanguages, usesOf } from './library'
import type { AssetStats } from './usage'

const stats = (over: Partial<AssetStats>) => ({ uses: 0, staleUses: 0, publicationUses: 0, ...over }) as AssetStats

describe('the asset library’s rows (Q119i, board S29)', () => {
  it('count the places, a prize card’s in publications', () => {
    expect(usesOf({ kind: 'VIDEO_LINK' }, undefined)).toEqual({ key: 'unused' })
    expect(usesOf({ kind: 'VIDEO_LINK' }, stats({ uses: 3 }))).toEqual({ key: 'usedIn', count: 3 })
    expect(usesOf({ kind: 'PRIZE' }, stats({ uses: 4, publicationUses: 2 })))
      .toEqual({ key: 'usedInPublications', count: 2 })
  })

  it('know the languages of a title and those the page misses', () => {
    const asset = { language: 'zh', translations: { ja: { name: '葉' }, en: { name: ' ' } } } as never
    expect(titleLanguages(asset)).toEqual(['zh', 'ja'])
    expect(missingLanguages(asset, ['zh', 'en', 'ja'])).toEqual(['en'])
    expect(missingLanguages(asset, [])).toEqual([])
  })

  it('note the older copies first, then the missing translations', () => {
    const asset = { language: 'zh', translations: {} } as never
    expect(noteOf(asset, stats({ uses: 2, staleUses: 1 }), ['zh', 'ja'])).toEqual({ key: 'staleNote', count: 1 })
    expect(noteOf(asset, stats({ uses: 2 }), ['zh', 'ja'])).toEqual({ key: 'untranslated', languages: ['ja'] })
    expect(noteOf(asset, stats({ uses: 2 }), ['zh'])).toBeNull()
  })

  it('lead a place to its publication or quiz, and a removed quiz nowhere', () => {
    expect(placePath({ quizId: 'q1', publicationId: 'pub1' })).toContain('pub1')
    expect(placePath({ quizId: 'q1', publicationId: null })).toContain('q1')
    expect(placePath({ quizId: null, publicationId: null } as never)).toBeNull()
  })

  it('write a duration as a clock', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(272.4)).toBe('4:32')
    expect(clock(3725)).toBe('1:02:05')
  })

  it('say a duration in words and name the video site (the panel, board S29)', () => {
    const t = (key: string, v: Record<string, number>) => `${key.split('.').at(-1)}:${Object.values(v).join(',')}`
    expect(spokenDuration(380, t)).toBe('durationMs:6,20')
    expect(spokenDuration(45, t)).toBe('durationS:45')
    expect(spokenDuration(3725, t)).toBe('durationHms:1,2,5')
    expect(videoSiteName('https://www.youtube.com/watch?v=abc')).toBe('YouTube')
    expect(videoSiteName('https://youtu.be/abc')).toBe('YouTube')
    expect(videoSiteName('https://cdn.example.com/a.mp4')).toBe('cdn.example.com')
    expect(videoSiteName(null)).toBeNull()
  })
})
