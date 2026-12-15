import type { Material, PublicationView, Tier } from '../qb/play'
import { trackable, verticalVideo, videoKind, videoPlayer } from '../qb/video'
import type { Sponsor } from '../qb/api'
import { choiceOf, type Draft, type Selection, type Snapshot } from '../content/api'
import { COVER_KEY, explanationKey, optionImageKey, optionTextKey, questionImageKey, stemKey, translationsIn, variantOf } from '../content/languages'
import type { ContentLanguage } from '../qb/api'
import type { Publication, Tier as SponsorTier } from '../publishing/api'

/** One question as the preview shows it: what a taker reads, never which options are right. */
export interface PreviewQuestion {
  no: number
  stem: string | null
  image: string | null
  points: number
  /** Single or multiple choice, as the taker is told (a scored question by its correct options, D-Q5-2). */
  choice: Selection | null
  /** Q119c (S14): which are right, shown only when the Sponsor asks to mark them (Takers never see it here). */
  options: { no: number; text: string | null; image: string | null; correct: boolean }[]
  /** Q119b: why the right answer is right, in the language shown; null when not written. */
  explanation: string | null
}

/** What the preview draws: the publication as a taker's page reads it, its tiers, and the questions. */
export interface Preview {
  view: PublicationView
  /** The player of the video to watch (Q19), which makes the home's card a video card, as the server's card has it. */
  video: string | null
  /** F-S10: that video is vertical (the App's home then shows the publication among its shorts), as the card has it. */
  videoVertical: boolean
  tiers: Tier[]
  questions: PreviewQuestion[]
  /** A quiz's draft has no publication yet: no reward, period or counts to show. */
  draft: boolean
  /** F-S7: each taker gets the questions in an order of their own (the preview keeps the quiz's order). */
  shuffled: boolean
  /** How many questions each Taker is given when the publication draws some (F-S7); null: all of them. */
  pick: number | null
  /**
   * What a pass earns besides the tiers' amounts (S14 奖励与点亮的技能): the prize's name (a prize method) and the map and
   * node passing lights. A quiz's draft takes them from the latest publication made from it; null: none to read.
   */
  outcome: { prizeName: string | null; treeId: string | null; treeNodeId: string | null } | null
}

type SnapshotMaterial = Snapshot['materials'][number]

function material(m: SnapshotMaterial | Draft['materials'][number], no: number): Material {
  return {
    no, kind: m.kind, title: m.title, description: m.description, body: m.body, url: m.url, pdf: m.pdf,
    audio: m.audio, images: m.images.map((image, index) => ({ no: index + 1, image: image.image, caption: image.caption })),
    watchToAnswer: (m as { watchToAnswer?: boolean }).watchToAnswer === true,
    durationSec: typeof (m as { durationSec?: number | null }).durationSec === 'number'
      ? (m as { durationSec?: number }).durationSec! : null,
  }
}

/** F-S12: what the card takes of the publication's shared video (the catalog's row of the one it picked). */
export interface PreviewSharedVideo {
  url: string
  vertical: boolean
}

interface CardVideo {
  player: string | null
  watchRequired: boolean
  videoDurationSec: number | null
  /** F-S10: the App's home shows it among its shorts. */
  vertical: boolean
}

type VideoMaterial = { kind: string; url: string | null; watchToAnswer?: boolean; durationSec?: number | null;
  vertical?: boolean }

/**
 * The home card's video, as the server's card has it (Q63, `PublicationEditing.cardVideo`), the same rule step by step:
 * the first material's video to watch before answering that the App can follow (YouTube, Vimeo or, F-S15, a video
 * file: Q75) stays the card's; else, F-S12, the publication's shared video when the App plays it (never one to watch;
 * vertical as the provider shared it or a Shorts link); else the first material's video of a site or a video file,
 * else the first page of another site (F-S15).
 */
export function videoOf(materials: VideoMaterial[], shared: PreviewSharedVideo | null = null): CardVideo {
  const playable = (m: VideoMaterial) => (m.kind === 'VIDEO_LINK' ? videoPlayer(m.url) : null)
  const watch = materials.find((m) => m.watchToAnswer && trackable(playable(m)))
  // Q75: the card says whether its video is the one to watch, and how long it is (the sponsor's figure).
  if (watch) {
    return { player: playable(watch), watchRequired: true, videoDurationSec: watch.durationSec ?? null,
      vertical: verticalVideo(watch.url, watch.vertical) }
  }
  if (shared) {
    const player = videoPlayer(shared.url)
    if (player) {
      return { player, watchRequired: false, videoDurationSec: null, vertical: verticalVideo(shared.url, shared.vertical) }
    }
  }
  const first = materials.find((m) => playable(m) && videoKind(playable(m)) !== 'page') ?? materials.find((m) => playable(m))
  return first
    ? { player: playable(first), watchRequired: false, videoDurationSec: null, vertical: verticalVideo(first.url, first.vertical) }
    : { player: null, watchRequired: false, videoDurationSec: null, vertical: false }
}

function base(given: Sponsor | null) {
  // Takers see the sponsor's name, picture and introduction only once the sponsor is approved (qb.app.publication).
  const sponsor = given?.reviewStatus === 'APPROVED' ? given : null
  return {
    sponsorName: sponsor?.contactName ?? null, sponsorCompany: sponsor?.company ?? null,
    sponsorIntro: sponsor?.intro ?? null, sponsorAvatar: sponsor?.avatar ?? null, sponsorCountry: null,
    completions: 0, passes: 0, last1h: 0, last24h: 0, last7d: 0, last30d: 0, statsAt: null,
    canStart: false, regionBlocked: false, matched: true, referral: null, myReferralStatus: null, myReferralExpiresAt: null, myAttemptId: null, myStatus: null, myDeadline: null, invited: false,
    // Q73b: a preview is read in one language, the one it is shown in.
    languages: [], displayLanguage: null,
  }
}

/**
 * A publication's preview from the sponsor's own rows: its fields, its version's snapshot, the sponsor's profile and,
 * F-S12, the shared video it picked (the catalog's row; none when it picked none), which takes the card as on the App;
 * `passes`, the Takers who passed it (`readPassed`: the counter the App reads).
 */
export function publicationPreview(p: Publication, tiers: SponsorTier[], snapshot: Snapshot | null,
  sponsor: Sponsor | null, now: Date = new Date(), shared: PreviewSharedVideo | null = null, passes = 0): Preview {
  const questions = snapshot?.questions ?? []
  const video = videoOf(snapshot?.materials ?? [], p.sharedVideoId ? shared : null)
  return {
    draft: false,
    outcome: { prizeName: p.prizeName, treeId: p.treeId ?? null, treeNodeId: p.treeNodeId ?? null },
    pick: p.pickCount !== null && p.pickCount < questions.length ? p.pickCount : null,
    // F-S7: a survey is never shuffled; a version says "fixed" when its questions keep their order.
    shuffled: !!snapshot && snapshot.kind !== 'SURVEY' && snapshot.questionOrder !== 'fixed',
    video: video.player,
    videoVertical: video.vertical,
    tiers: tiers.map((tier, index) => ({ seq: index + 1, fromScore: tier.fromScore, toScore: tier.toScore,
      reward: tier.reward })),
    questions: questions.map((q) => ({ no: q.no, stem: q.stem, image: q.image, points: q.points,
      choice: q.selection ?? choiceOf(q.options.filter((o) => o.correct).length),
      options: q.options.map((o) => ({ no: o.no, text: o.text, image: o.image, correct: o.correct })),
      explanation: q.explanation ?? null })),
    view: {
      ...base(sponsor),
      publicationId: p.publicationId,
      // 2026-12-15 (one-source audit §2.1): the Takers who passed it, as the App shows it (0 before it goes on).
      passes,
      name: p.name,
      quizTitle: snapshot?.title ?? '',
      // Q64: the publication's own cover, as its card shows it; else the version's.
      cover: p.cover ?? snapshot?.cover ?? null,
      watchRequired: video.watchRequired,
      // F-S12: the card's video, which leads the start page when it is the shared one (`leadVideo`).
      video: video.player,
      videoDurationSec: video.videoDurationSec,
      kind: snapshot?.kind === 'SURVEY' ? 'SURVEY' : 'QUIZ',
      intro: snapshot?.intro ?? null,
      materials: (snapshot?.materials ?? []).map((m) => material(m, m.no)),
      status: p.status,
      startAt: p.startAt ?? now.toISOString(),
      endAt: p.endAt ?? now.toISOString(),
      timeLimitSec: p.timeLimitSec ?? snapshot?.timeLimitSec ?? 0,
      questionCount: questions.length,
      pickCount: null,
      fullScore: p.fullScore ?? questions.reduce((sum, q) => sum + q.points, 0),
      passScore: p.passScore ?? 0,
      maxReward: p.maxReward ?? 0,
      rewardMethod: p.rewardMethod,
      redeemDescription: p.redeemDescription,
      digitalDelivery: p.digitalDelivery,
      digitalDescription: p.digitalDescription,
      audience: p.audience,
      // P25 (S11, S12): its series and issue under the sponsor's name, as Takers will see it (②).
      series: p.series,
      issueNo: p.issueNo,
    },
  }
}

/**
 * A quiz's draft as it would read once published: what the quiz itself says. S14: the pass mark, the tiers and what a
 * pass earns come from the latest publication made from the quiz (`latest`); with none there is no reward yet.
 */
export function draftPreview(draft: Draft, sponsor: Sponsor | null, now: Date = new Date(),
  latest: { publication: Publication; tiers: SponsorTier[] } | null = null): Preview {
  const q = draft.quiz
  const video = videoOf(draft.materials)
  const p = latest?.publication ?? null
  return {
    draft: true,
    outcome: p ? { prizeName: p.prizeName, treeId: p.treeId ?? null, treeNodeId: p.treeNodeId ?? null } : null,
    pick: null,
    shuffled: q.kind !== 'SURVEY' && q.shuffleQuestions !== false,
    video: video.player,
    videoVertical: video.vertical,
    tiers: (latest?.tiers ?? []).map((tier, index) => ({ seq: index + 1, fromScore: tier.fromScore,
      toScore: tier.toScore, reward: tier.reward })),
    questions: draft.questions.map((question, index) => ({ no: index + 1, stem: question.stem, image: question.image,
      points: question.points,
      choice: question.selection ?? choiceOf(question.options.filter((o) => o.correct).length),
      options: question.options.map((o, i) => ({ no: i + 1, text: o.text, image: o.image, correct: o.correct })),
      explanation: question.explanation ?? null })),
    view: {
      ...base(sponsor),
      publicationId: q.quizId,
      name: q.title,
      quizTitle: q.title,
      cover: q.cover,
      watchRequired: video.watchRequired,
      // F-S12: the card's video, which leads the start page when it is the shared one (`leadVideo`).
      video: video.player,
      videoDurationSec: video.videoDurationSec,
      kind: q.kind,
      intro: q.intro,
      materials: draft.materials.map((m, index) => material(m, index + 1)),
      status: 'DRAFT',
      startAt: now.toISOString(),
      endAt: now.toISOString(),
      timeLimitSec: q.timeLimitSec ?? 0,
      questionCount: draft.questions.length,
      pickCount: null,
      fullScore: draft.questions.reduce((sum, question) => sum + question.points, 0),
      passScore: p?.passScore ?? 0,
      maxReward: p?.maxReward ?? 0,
      rewardMethod: p?.rewardMethod ?? 'PLATFORM',
      redeemDescription: null,
      digitalDelivery: null,
      digitalDescription: null,
      audience: 'PUBLIC',
    },
  }
}

/**
 * A version's content in one of its languages (Q73a, as `QuizSnapshots.in`): the same structure with that language's
 * texts, its own images and materials where it has them; the base where it has not (or for its base language).
 */
export function snapshotIn(snapshot: Snapshot, language: ContentLanguage): Snapshot {
  const t = snapshot.translations?.[language]
  if (!t) return snapshot
  const text = (key: string, base: string | null) => t.texts[key] ?? base
  const image = (key: string, base: string | null) => t.images[key] ?? base
  return {
    ...snapshot,
    translations: undefined,
    title: text('title', snapshot.title) ?? snapshot.title,
    intro: text('intro', snapshot.intro),
    // Q98b: the language's own cover.
    cover: image('cover', snapshot.cover),
    materials: snapshot.materials.map((m) => {
      const own = t.materials.find((o) => o.no === m.no)
      // F-S10: the orientation is the base material's (a language's version has none of its own).
      return own ? { ...own, no: m.no, kind: m.kind, watchToAnswer: m.watchToAnswer, vertical: m.vertical } : m
    }),
    questions: snapshot.questions.map((q) => ({
      ...q,
      stem: text(`q${q.no}.stem`, q.stem),
      image: image(`q${q.no}.image`, q.image),
      explanation: text(`q${q.no}.explanation`, q.explanation ?? null) ?? undefined,
      options: q.options.map((o) => ({ ...o, text: text(`q${q.no}.o${o.no}.text`, o.text),
        image: image(`q${q.no}.o${o.no}.image`, o.image) })),
    })),
  }
}

/** A draft in one of its other languages, as it would read there: what the language has, else the base's. */
export function draftIn(draft: Draft, language: ContentLanguage): Draft {
  if (language === draft.quiz.language) return draft
  const t = translationsIn(draft, language)
  const text = (key: string, base: string | null) => t.get(key)?.text ?? base
  const image = (key: string, base: string | null) => t.get(key)?.image ?? base
  return {
    ...draft,
    quiz: { ...draft.quiz, title: text('quiz.title', draft.quiz.title) ?? draft.quiz.title,
      intro: text('quiz.intro', draft.quiz.intro), cover: image(COVER_KEY, draft.quiz.cover) },
    materials: draft.materials.map((m) => {
      const own = variantOf(draft, m, language)
      return own ? { ...own, watchToAnswer: m.watchToAnswer, vertical: m.vertical } : m
    }),
    questions: draft.questions.map((q) => ({
      ...q,
      stem: text(stemKey(q.questionId), q.stem),
      image: image(questionImageKey(q.questionId), q.image),
      explanation: text(explanationKey(q.questionId), q.explanation ?? null),
      options: q.options.map((o) => ({ ...o, text: text(optionTextKey(o.optionId), o.text),
        image: image(optionImageKey(o.optionId), o.image) })),
    })),
  }
}

/**
 * The preview's screens (Q119c; Q119o, board S14): before answering the home's card, the start page and the
 * materials; answering the questions; after it the result, the answers explained and the reward.
 */
export const SCREENS = ['home', 'page', 'materials', 'questions', 'result', 'why', 'reward'] as const
export type Screen = (typeof SCREENS)[number]

/** A run of questions in the screens' list (S14 "第 1–6 题", "第 7 题 · 改过", "第 8–10 题"). */
export interface QuestionRun {
  from: number
  to: number
  /** The draft changed this question since the version (a changed one is a run of its own). */
  changed: boolean
}

/**
 * The questions as the list of screens groups them (S14): each question the draft changed since its version on its own
 * line, the questions between them in one run.
 */
export function questionRuns(total: number, changed: readonly number[]): QuestionRun[] {
  const marked = new Set(changed.filter((no) => no >= 1 && no <= total))
  const runs: QuestionRun[] = []
  let from = 1
  for (let no = 1; no <= total; no++) {
    if (!marked.has(no)) continue
    if (from < no) runs.push({ from, to: no - 1, changed: false })
    runs.push({ from: no, to: no, changed: true })
    from = no + 1
  }
  if (from <= total) runs.push({ from, to: total, changed: false })
  return runs
}

/**
 * Something a Taker reading the preview's language will meet (Q119c, S14): a text the language does not have (the base
 * language's is shown instead), or a scored question with no explanation on the result page. Images and materials of
 * a language fall back to the base's without a word, so they are not counted here.
 */
export interface Gap {
  screen: Screen
  kind: 'translation' | 'explanation'
  /** The question's number, from 1; none for the quiz's own texts. */
  question: number | null
}

/**
 * One gap as a line (`t` in the Sponsor's namespace): the language named in the interface's language, so a Chinese
 * page says 标题没有英文译文 (board S14: 英文的第 7 题), never a language's own name run into the sentence.
 */
export function gapText(t: (key: string, values?: Record<string, unknown>) => string, gap: Gap,
  language: ContentLanguage | null): string {
  const name = language ? t(`preview.languageNames.${language}`) : ''
  if (gap.kind === 'explanation') return t('preview.gap.explanation', { n: gap.question })
  if (gap.question === null) return t(`preview.gap.${gap.screen === 'home' ? 'title' : 'intro'}`, { language: name })
  return gap.screen === 'why' ? t('preview.gap.explanationText', { n: gap.question, language: name })
    : t('preview.gap.question', { n: gap.question, language: name })
}

const blank = (value: string | null | undefined) => value == null || value.trim() === ''

/** One question's gaps: in the base language only a missing explanation; in another one its untranslated texts. */
function questionGaps(no: number, scored: boolean, base: { stem: string | null; explanation: string | null;
  options: (string | null)[] }, shown: ((key: 'stem' | 'explanation' | number) => string | null) | null): Gap[] {
  const gaps: Gap[] = []
  if (shown) {
    const missing = [!blank(base.stem) && blank(shown('stem')),
      ...base.options.map((text, i) => !blank(text) && blank(shown(i)))]
    if (missing.some(Boolean)) gaps.push({ screen: 'questions', kind: 'translation', question: no })
  }
  if (scored) {
    if (blank(base.explanation)) gaps.push({ screen: 'why', kind: 'explanation', question: no })
    else if (shown && blank(shown('explanation'))) gaps.push({ screen: 'why', kind: 'translation', question: no })
  }
  return gaps
}

/** A version's gaps in one of its languages. */
export function snapshotGaps(snapshot: Snapshot, language: ContentLanguage | null, baseLanguage: ContentLanguage | null)
  : Gap[] {
  const t = language && language !== baseLanguage ? snapshot.translations?.[language] ?? null : null
  const other = language !== null && language !== baseLanguage
  const text = (key: string) => t?.texts[key] ?? null
  const gaps: Gap[] = []
  if (other && !blank(snapshot.title) && blank(text('title'))) gaps.push({ screen: 'home', kind: 'translation', question: null })
  if (other && !blank(snapshot.intro) && blank(text('intro'))) gaps.push({ screen: 'page', kind: 'translation', question: null })
  for (const q of snapshot.questions) {
    gaps.push(...questionGaps(q.no, snapshot.kind !== 'SURVEY',
      { stem: q.stem, explanation: q.explanation ?? null, options: q.options.map((o) => o.text) },
      other ? (key) => text(key === 'stem' ? `q${q.no}.stem` : key === 'explanation' ? `q${q.no}.explanation`
        : `q${q.no}.o${q.options[key].no}.text`) : null))
  }
  return gaps
}

/** A quiz draft's gaps in one of its languages. */
export function draftGaps(draft: Draft, language: ContentLanguage): Gap[] {
  const other = language !== draft.quiz.language
  const t = other ? translationsIn(draft, language) : null
  const text = (key: string) => t?.get(key)?.text ?? null
  const gaps: Gap[] = []
  if (other && !blank(draft.quiz.title) && blank(text('quiz.title'))) gaps.push({ screen: 'home', kind: 'translation', question: null })
  if (other && !blank(draft.quiz.intro) && blank(text('quiz.intro'))) gaps.push({ screen: 'page', kind: 'translation', question: null })
  draft.questions.forEach((q, i) => {
    gaps.push(...questionGaps(i + 1, draft.quiz.kind !== 'SURVEY',
      { stem: q.stem, explanation: q.explanation ?? null, options: q.options.map((o) => o.text) },
      other ? (key) => text(key === 'stem' ? stemKey(q.questionId) : key === 'explanation'
        ? explanationKey(q.questionId) : optionTextKey(q.options[key].optionId)) : null))
  })
  return gaps
}

/** How the result page is shown (Q119c, S14): as a Taker who just passed, did not pass, or got everything right. */
export type Outcome = 'pass' | 'fail' | 'full'

/**
 * The answers behind an outcome, as the result page takes them: everything right for a full score; for a pass, wrong
 * from the last question back while the score stays at the pass mark (so the page shows some wrong answers when it can);
 * for a fail, right from the first question while the score stays within two thirds of the pass mark. A wrong answer chooses the first option that is not right (none when all are).
 */
export function outcomeAnswers(questions: PreviewQuestion[], outcome: Outcome, passScore: number)
  : { no: number; selected: number[]; correct: number[]; points: number; earned: number; explanation: string | null }[] {
  const right = new Set(questions.map((q) => q.no))
  if (outcome === 'fail') {
    // Board S14 (合格 · 45 分, 不合格 · 30 分 of 50, 5 a question): right from the first question while the score stays
    // within two thirds of the pass mark, a clear fail; never a bare 0.
    right.clear()
    let score = 0
    for (const q of questions) {
      if ((score + q.points) * 3 > passScore * 2) break
      right.add(q.no)
      score += q.points
    }
  }
  if (outcome === 'pass') {
    let score = questions.reduce((sum, q) => sum + q.points, 0)
    for (const q of [...questions].reverse()) {
      if (score - q.points >= passScore && score - q.points >= 0 && right.size > 1) {
        right.delete(q.no)
        score -= q.points
      }
    }
  }
  return questions.map((q) => {
    const correct = q.options.filter((o) => o.correct).map((o) => o.no)
    const wrong = q.options.find((o) => !o.correct)
    const ok = right.has(q.no)
    // A survey's question has no right option: answered, it shows its first one chosen.
    const answered = correct.length > 0 ? correct : q.options.slice(0, 1).map((o) => o.no)
    return { no: q.no, correct, points: q.points, earned: ok ? q.points : 0, explanation: q.explanation,
      selected: ok ? answered : wrong ? [wrong.no] : [] }
  })
}
