import { describe, expect, it } from 'vitest'
import { i18n } from '@jabiz/client'
import { SPONSOR } from '../messages'
import { draftPreview, gapText, outcomeAnswers, publicationPreview, snapshotGaps, type PreviewQuestion } from './model'
import { previewOf, previewOfPublication, previewOfQuiz } from './paths'
import type { Draft, Snapshot } from '../content/api'
import { toPublication } from '../publishing/api'

const DRAFT = {
  quiz: { quizId: 'q1', title: 'Coffee basics', kind: 'QUIZ', intro: 'About beans', cover: 'f1', timeLimitSec: 120,
    status: 'DRAFT', latestVersionNo: 0, versionLabel: null, revision: 1, editedAt: '2026-10-26T00:00:00Z',
    changedSinceVersion: false, questionCount: 2, materialCount: 1, clonedFrom: null, translationLanguages: [] },
  questions: [
    { questionId: 'a', stem: 'One?', image: null, points: 2, selection: null,
      options: [{ optionId: 'x', text: 'Yes', image: null, correct: true }, { optionId: 'y', text: 'No', image: null, correct: false }] },
    { questionId: 'b', stem: 'Two?', image: null, points: 3, selection: null, options: [] },
  ],
  materials: [{ materialId: 'm', kind: 'LINK', title: 'Site', description: null, body: null, url: 'https://example.com',
    pdf: null, audio: null, images: [], watchToAnswer: false, variantOf: null, language: null }],
} as unknown as Draft

describe('the preview (Q34b)', () => {
  it('puts the video the Learner learns from on the home\'s card, as the server does (Q63)', () => {
    const at = new Date('2026-10-26T00:00:00Z')
    const video = (url: string, watchToAnswer: boolean) => ({ materialId: url, kind: 'VIDEO_LINK', title: 'V',
      description: null, body: null, url, pdf: null, audio: null, images: [], watchToAnswer })
    const withMaterials = (materials: unknown[]) => ({ ...DRAFT, materials }) as unknown as Draft
    // No video to watch: the first the app plays, past one it cannot.
    expect(draftPreview(withMaterials([video('https://video.example/a', false), video('https://vimeo.com/76979871', false)]),
      null, at).video).toBe('https://player.vimeo.com/video/76979871')
    // The video to watch comes first.
    expect(draftPreview(withMaterials([video('https://vimeo.com/76979871', false),
      video('https://youtu.be/dQw4w9WgXcQ', true)]), null, at).video)
      .toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    // F-S15: a video file is taken as a site's video is; a page of another site only when there is nothing else.
    expect(draftPreview(withMaterials([video('https://video.example/a', false), video('https://cdn.example.com/a.mp4', false)]),
      null, at).video).toBe('https://cdn.example.com/a.mp4')
    expect(draftPreview(withMaterials([video('http://cdn.example.com/a.mp4', false), video('https://video.example/a', false)]),
      null, at).video).toBe('https://video.example/a')
    expect(draftPreview(DRAFT, null, at).video).toBeNull()
  })

  it('reads a draft as its page would: the quiz itself, no reward, questions without their answers', () => {
    const preview = draftPreview(DRAFT, null, new Date('2026-10-26T00:00:00Z'))
    expect(preview.draft).toBe(true)
    expect(preview.view).toMatchObject({ name: 'Coffee basics', intro: 'About beans', cover: 'f1', questionCount: 2,
      fullScore: 5, timeLimitSec: 120, rewardMethod: 'PLATFORM', canStart: false })
    expect(preview.view.materials).toEqual([{ no: 1, kind: 'LINK', title: 'Site', description: null, body: null,
      url: 'https://example.com', pdf: null, audio: null, images: [], watchToAnswer: false, durationSec: null }])
    // Q119c: which is right comes along for the Sponsor's "mark the right answers"; the screen shows it only then.
    expect(preview.questions[0].options).toEqual([{ no: 1, text: 'Yes', image: null, correct: true },
      { no: 2, text: 'No', image: null, correct: false }])
    // Single or multiple choice, as the taker will be told (D-Q5-2); none while no option is correct.
    expect(preview.questions.map((q) => q.choice)).toEqual(['SINGLE', null])
  })

  it('shows the Sponsor only once approved, and a watch-to-answer video as the home card\'s video', () => {
    const approved = { contactName: 'Sara', company: 'Acme', intro: 'Hi', avatar: null, reviewStatus: 'APPROVED' }
    const pending = { ...approved, reviewStatus: 'PENDING' }
    expect(draftPreview(DRAFT, approved as never).view.sponsorCompany).toBe('Acme')
    expect(draftPreview(DRAFT, pending as never).view).toMatchObject({ sponsorCompany: null, sponsorName: null,
      sponsorIntro: null })
    expect(draftPreview(DRAFT, null).video).toBeNull()
    const withVideo = { ...DRAFT, materials: [{ ...DRAFT.materials[0], kind: 'VIDEO_LINK',
      url: 'https://youtu.be/dQw4w9WgXcQ', watchToAnswer: true }] } as unknown as Draft
    expect(draftPreview(withVideo, null).video).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
  })

  it('says when the Learners get the questions in an order of their own (F-S7)', () => {
    // A draft read without the setting shuffles (A2-14); a quiz set to the fixed order does not; a survey never.
    expect(draftPreview(DRAFT, null).shuffled).toBe(true)
    expect(draftPreview({ ...DRAFT, quiz: { ...DRAFT.quiz, shuffleQuestions: false } }, null).shuffled).toBe(false)
    expect(draftPreview({ ...DRAFT, quiz: { ...DRAFT.quiz, kind: 'SURVEY' } }, null).shuffled).toBe(false)
    const snapshot = { title: 'Coffee basics', intro: null, cover: null, timeLimitSec: 120, materials: [],
      questions: [] } as unknown as Snapshot
    const row = toPublication({ publicationId: 'p1', name: 'Autumn', status: 'LIVE', revision: 1, editedAt: '' })
    expect(publicationPreview(row, [], snapshot, null).shuffled).toBe(true)
    expect(publicationPreview(row, [], { ...snapshot, questionOrder: 'fixed' }, null).shuffled).toBe(false)
    expect(publicationPreview(row, [], { ...snapshot, kind: 'SURVEY' }, null).shuffled).toBe(false)
  })

  it('shows a publication with its own cover, else its version\'s (Q64)', () => {
    const snapshot = { title: 'Coffee basics', intro: null, cover: 'quiz-cover', timeLimitSec: 120, kind: 'QUIZ',
      materials: [], questions: [] } as unknown as Snapshot
    const row = { publicationId: 'p1', name: 'Autumn', status: 'LIVE', revision: 1, editedAt: '2026-10-26T00:00:00Z' }
    expect(publicationPreview(toPublication({ ...row, cover: 'own-cover' }), [], snapshot, null).view.cover)
      .toBe('own-cover')
    expect(publicationPreview(toPublication(row), [], snapshot, null).view.cover).toBe('quiz-cover')
    expect(publicationPreview(toPublication(row), [], null, null).view.cover).toBeNull()
  })

  describe('F-S12: the publication\'s shared video, chosen as the server\'s card chooses it', () => {
    const row = { publicationId: 'p1', name: 'Autumn', status: 'DRAFT', revision: 1, editedAt: '2026-10-26T00:00:00Z',
      sharedVideoId: 'sv1' }
    const material = (no: number, url: string, extra: Record<string, unknown> = {}) => ({ no, kind: 'VIDEO_LINK',
      title: 'V', description: null, body: null, url, pdf: null, audio: null, images: [], ...extra })
    const snapshotWith = (materials: unknown[]) => ({ title: 'Coffee', intro: null, cover: null, timeLimitSec: 60,
      kind: 'QUIZ', materials, questions: [] }) as unknown as Snapshot
    const horizontal = { url: 'https://vimeo.com/76979871', vertical: false }
    const preview = (materials: unknown[], shared: { url: string; vertical: boolean } | null, own = row) =>
      publicationPreview(toPublication(own), [], snapshotWith(materials), null, new Date('2026-10-26T00:00:00Z'), shared)

    it('takes the card when no material\'s video must be watched, before the materials\' videos', () => {
      const p = preview([material(1, 'https://youtu.be/dQw4w9WgXcQ')], horizontal)
      expect(p.video).toBe('https://player.vimeo.com/video/76979871')
      // The start page's screen leads with it too (`leadVideo`), as the App's does.
      expect(p.view).toMatchObject({ watchRequired: false, videoDurationSec: null,
        video: 'https://player.vimeo.com/video/76979871' })
      expect(p.videoVertical).toBe(false)
      // Vertical as the provider shared it, or a Shorts link (SharedVideoRules.vertical).
      expect(preview([], { ...horizontal, vertical: true }).videoVertical).toBe(true)
      const shorts = preview([], { url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', vertical: false })
      expect(shorts.video).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
      expect(shorts.videoVertical).toBe(true)
    })

    it('gives way to a material\'s video to watch before answering (Q75)', () => {
      const p = preview([material(1, 'https://vimeo.com/1'),
        material(2, 'https://youtu.be/dQw4w9WgXcQ', { watchToAnswer: true, durationSec: 90 })], horizontal)
      expect(p.video).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
      expect(p.view).toMatchObject({ watchRequired: true, videoDurationSec: 90 })
      expect(p.videoVertical).toBe(false)
      // A video to watch that the App cannot follow (not YouTube or Vimeo) does not keep the card from the shared one.
      expect(preview([material(1, 'https://www.bilibili.com/video/BV1xx411c7mD', { watchToAnswer: true })], horizontal)
        .video).toBe('https://player.vimeo.com/video/76979871')
    })

    it('leaves the card as before without one, or with one the App does not play', () => {
      const materials = [material(1, 'https://video.example/a'), material(2, 'https://youtu.be/dQw4w9WgXcQ',
        { vertical: true })]
      for (const p of [preview(materials, null), preview(materials, { url: 'http://video.example/b.mp4', vertical: true }),
        // The catalog's row is only the publication's while it names it.
        preview(materials, horizontal, { ...row, sharedVideoId: null as never })]) {
        expect(p.video).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
        expect(p.view.watchRequired).toBe(false)
        expect(p.videoVertical).toBe(true)
      }
      expect(preview([], null).video).toBeNull()
      expect(preview([], null).videoVertical).toBe(false)
    })
  })

  it('has its own addresses', () => {
    expect(previewOf(previewOfPublication('p 1'))).toEqual({ kind: 'publication', id: 'p 1' })
    expect(previewOf(previewOfQuiz('q1'))).toEqual({ kind: 'quiz', id: 'q1' })
    expect(previewOf('/publications/p1')).toBeNull()
  })
})

describe('what Learners will meet, and the results (Q119c, S14)', () => {
  const VERSION: Snapshot = { title: 'Beans', intro: 'About beans', cover: null, timeLimitSec: null, materials: [],
    questions: [
      { no: 1, stem: 'One?', image: null, points: 1, explanation: 'Because.',
        options: [{ no: 1, text: 'Yes', image: null, correct: true }, { no: 2, text: 'No', image: null, correct: false }] },
      { no: 2, stem: 'Two?', image: null, points: 1,
        options: [{ no: 1, text: 'A', image: null, correct: false }, { no: 2, text: 'B', image: null, correct: true }] }],
    translations: { ja: { texts: { title: 'まめ', 'q1.stem': '一？', 'q1.o1.text': 'はい', 'q1.o2.text': 'いいえ' },
      images: {}, materials: [] } } }

  it('counts the explanations not written, and in another language each text it lacks', () => {
    expect(snapshotGaps(VERSION, 'en', 'en')).toEqual([{ screen: 'why', kind: 'explanation', question: 2 }])
    expect(snapshotGaps(VERSION, 'ja', 'en')).toEqual([
      { screen: 'page', kind: 'translation', question: null },
      { screen: 'why', kind: 'translation', question: 1 },
      { screen: 'questions', kind: 'translation', question: 2 },
      { screen: 'why', kind: 'explanation', question: 2 }])
    // A survey has no right answers to explain.
    expect(snapshotGaps({ ...VERSION, kind: 'SURVEY' }, 'en', 'en')).toEqual([])
  })

  const QUESTIONS: PreviewQuestion[] = [1, 2, 3].map((no) => ({ no, stem: `Q${no}`, image: null, points: 1,
    choice: 'SINGLE', explanation: null, options: [{ no: 1, text: 'R', image: null, correct: true },
      { no: 2, text: 'W', image: null, correct: false }] }))
  const score = (rows: { earned: number }[]) => rows.reduce((sum, row) => sum + row.earned, 0)

  it('answers as a full score, a bare pass (wrong from the last question back) and a fail', () => {
    expect(score(outcomeAnswers(QUESTIONS, 'full', 2))).toBe(3)
    const pass = outcomeAnswers(QUESTIONS, 'pass', 2)
    expect(score(pass)).toBe(2)
    expect(pass[2]).toMatchObject({ selected: [2], correct: [1], earned: 0 })
    expect(outcomeAnswers(QUESTIONS, 'fail', 2).map((row) => row.selected)).toEqual([[1], [2], [2]])
  })

  it('fails clearly: board S14 不合格 · 30 分 of 50 with the pass mark 45 (10 questions of 5, six right)', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...QUESTIONS[0], no: i + 1, points: 5 }))
    const fail = outcomeAnswers(ten, 'fail', 45)
    expect(score(fail)).toBe(30)
    expect(fail.map((row) => row.earned > 0)).toEqual([true, true, true, true, true, true, false, false, false, false])
  })

  it('answers a survey\'s question with its first option (none is right)', () => {
    const survey = QUESTIONS.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o, correct: false })) }))
    expect(outcomeAnswers(survey, 'full', 0).map((row) => row.selected)).toEqual([[1], [1], [1]])
  })
})

describe('gapText', () => {
  const lines = (lng: 'zh' | 'ja' | 'en') => {
    const t = i18n.getFixedT(lng, SPONSOR) as (key: string, values?: Record<string, unknown>) => string
    return [gapText(t, { screen: 'home', kind: 'translation', question: null }, 'en'),
      gapText(t, { screen: 'questions', kind: 'translation', question: 7 }, 'ja')]
  }

  it('names the missing language in the page\'s language (board S14: 英文的第 7 题, not 没有English译文)', () => {
    expect(lines('zh')).toEqual(['标题没有英文译文', '第 7 题有文字没有日文译文'])
    expect(lines('ja')).toEqual(['タイトルに英語訳がありません', '問題 7 に日本語訳のない文章があります'])
    expect(lines('en')).toEqual(['The title is not in English', expect.stringContaining('Japanese')])
  })

  it('takes the reward, the pass mark and what passing gives from the quiz\'s latest publication (Q119v, S14)', () => {
    const latest = { publication: { publicationId: 'p9', passScore: 4, maxReward: 300, rewardMethod: 'OFFLINE_REDEEM',
      prizeName: 'Tea sampler', treeId: 't1', treeNodeId: 'n1' }, tiers: [{ fromScore: 4, toScore: 5, reward: 300 }] }
    const preview = draftPreview(DRAFT, null, new Date('2026-10-26T00:00:00Z'), latest as never)
    expect(preview.draft).toBe(true)
    expect(preview.view.passScore).toBe(4)
    expect(preview.view.maxReward).toBe(300)
    expect(preview.tiers).toEqual([{ seq: 1, fromScore: 4, toScore: 5, reward: 300 }])
    expect(preview.outcome).toEqual({ prizeName: 'Tea sampler', treeId: 't1', treeNodeId: 'n1' })
    // Without a publication there is nothing to show yet.
    expect(draftPreview(DRAFT, null, new Date('2026-10-26T00:00:00Z')).outcome).toBeNull()
  })
})
