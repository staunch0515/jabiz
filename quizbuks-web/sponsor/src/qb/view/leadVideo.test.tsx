import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Material, PublicationView, Tier } from '../play'
import { videoPlayer } from '../video'
import { leadVideo } from './Materials'
import { PublicationContent } from './PublicationContent'
import './messages'

afterEach(cleanup)

/**
 * 2026-12-16 (staging, the dryer's quiz): written in Chinese with a Japanese and an English translation, each language's
 * material 2 its own video file. The card froze the Chinese one; shown in Japanese the start page led with it and listed
 * the Japanese one under it: the same advert twice. The video leads in the language shown, once.
 */
const ZH = 'https://media.example.com/v/46cc73b02907432a.mp4'
const JA = 'https://media.example.com/v/5df3453e8406450b.mp4'
const SHARED = 'https://www.youtube.com/watch?v=abcdefghijk'

const material = (no: number, over: Partial<Material>): Material => ({
  no, kind: 'VIDEO_LINK', title: null, description: null, body: null, url: null, pdf: null, audio: null, images: [],
  watchToAnswer: false, durationSec: null, ...over,
})
const note = material(1, { kind: 'ARTICLE', title: '使い方', body: '乾かす前に' })
/** The materials as the template merges them for the language shown. */
const shownIn = (url: string, title: string) => [note, material(2, { url, title, watchToAnswer: true, durationSec: 189 })]

describe('leadVideo', () => {
  it('leads with the language shown\'s own video of the card\'s material, not the author\'s (not the shared video)', () => {
    const lead = leadVideo(shownIn(JA, '日语'), videoPlayer(ZH), false)
    expect(lead).toMatchObject({ player: videoPlayer(JA), card: true })
    expect(lead?.material?.no).toBe(2)
  })

  it('in the author\'s language leads with the card\'s video, its material, as before', () => {
    const lead = leadVideo(shownIn(ZH, '中文'), videoPlayer(ZH), false)
    expect(lead).toMatchObject({ player: videoPlayer(ZH), card: true })
    expect(lead?.material?.no).toBe(2)
    // An older server (no flag) picks the same.
    expect(leadVideo(shownIn(ZH, '中文'), videoPlayer(ZH))).toMatchObject({ player: videoPlayer(ZH), card: true })
  })

  it('leads with the shared video, which is no material, in any language (F-S12)', () => {
    const materials = [note, material(2, { url: JA, title: '日语' })]
    expect(leadVideo(materials, videoPlayer(SHARED), true)).toEqual({ material: null, player: videoPlayer(SHARED), card: true })
    // An older server (no flag): a card video that is no material is the shared one, as before.
    expect(leadVideo(materials, videoPlayer(SHARED))).toEqual({ material: null, player: videoPlayer(SHARED), card: true })
  })

  it('with the card\'s video already the language shown\'s (the queries choose it, later 2026-12-16), leads with it as the card\'s', () => {
    const lead = leadVideo(shownIn(JA, '日语'), videoPlayer(JA), false)
    expect(lead).toMatchObject({ player: videoPlayer(JA), card: true })
    expect(lead?.material?.no).toBe(2)
  })

  it('without a card video leads with the materials\' first, not as the card\'s', () => {
    expect(leadVideo(shownIn(JA, '日语'), null, false)).toMatchObject({ player: videoPlayer(JA), card: false })
  })
})

const VIEW = {
  publicationId: 'p1', name: 'KINUJO Silk Premium Dryer 知識ミニクイズ', quizTitle: 'ドライヤー', cover: null,
  watchRequired: true, videoDurationSec: 189, kind: 'QUIZ', intro: null, status: 'LIVE',
  startAt: '2026-12-10T00:00:00Z', endAt: '2026-12-25T15:00:00Z', timeLimitSec: 300, questionCount: 5, pickCount: null,
  fullScore: 100, passScore: 60, maxReward: '0', rewardMethod: 'OFFLINE_REDEEM', sponsorName: 'K', sponsorCompany: '株式会社KINUJO',
  completions: 0, passes: 0, audience: 'PUBLIC', entryFee: 0, videoVertical: false,
} as unknown as PublicationView

function page(view: Partial<PublicationView>) {
  return render(<PublicationContent publication={{ ...VIEW, ...view }} tiers={[] as Tier[]} now={Date.parse('2026-12-16T05:00:00Z')}
    video={(player, _title, { card }) => <div data-testid="video" data-player={player} data-card={card} />} />)
}

/** Every video the page plays: the leading one (the App's place) and the materials' players. */
const players = () => [
  ...screen.queryAllByTestId('video').map((el) => el.dataset.player),
  ...screen.queryAllByTestId('material').filter((el) => el.dataset.kind === 'VIDEO_LINK').map(() => 'material'),
]

describe('the start page\'s video (2026-12-16)', () => {
  it('with the Japanese video from the query, plays it once as the card\'s (the home played the same)', () => {
    page({ video: videoPlayer(JA), videoShared: false, materials: shownIn(JA, '日语') })
    expect(within(screen.getByTestId('detail-hero')).getByTestId('video')).toHaveAttribute('data-card', 'true')
    expect(players()).toEqual([videoPlayer(JA)])
  })

  it('shown in Japanese, leads with the Japanese video once and does not list it again', () => {
    page({ video: videoPlayer(ZH), videoShared: false, materials: shownIn(JA, '日语') })
    const hero = screen.getByTestId('detail-hero')
    expect(within(hero).getByTestId('video')).toHaveAttribute('data-player', videoPlayer(JA)!)
    expect(players()).toEqual([videoPlayer(JA)])
    expect(screen.getByTestId('detail-hero-title')).toHaveTextContent('日语')
    expect(document.querySelector(`[data-player="${videoPlayer(ZH)}"]`)).toBeNull()
  })

  it('in the author\'s language leads with the card\'s video once, vertical as the card says', () => {
    page({ video: videoPlayer(ZH), videoShared: false, materials: shownIn(ZH, '中文'), videoVertical: true })
    expect(players()).toEqual([videoPlayer(ZH)])
    expect(screen.getByTestId('detail-hero')).toHaveAttribute('data-vertical', 'true')
    expect(screen.getByTestId('video')).toHaveAttribute('data-card', 'true')
  })

  it('leads with a shared video above the materials\' own (F-S12)', () => {
    page({ video: videoPlayer(SHARED), videoShared: true, watchRequired: false,
      materials: [note, material(2, { url: JA, title: '日语' })] })
    expect(within(screen.getByTestId('detail-hero')).getByTestId('video'))
      .toHaveAttribute('data-player', videoPlayer(SHARED)!)
    expect(players()).toEqual([videoPlayer(SHARED), 'material'])
  })
})
