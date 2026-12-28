import type { I18nText } from '../qb/legal'
import { api, ApiError, runProcess, runQuery, toApiError, unwrap, type Sort } from '@jabiz/client'
import { CONTENT_LANGUAGES, contentLanguageOf, readDictionary, type ContentLanguage, type DictionaryItem }
  from '../qb/api'
import {
  CONTENT_CODE,
  CONTENT_DATASET,
  CONTENT_DICTIONARY,
  CONTENT_PROCESS,
  CONTENT_TEMPLATE,
} from './ids'
import { foreignVideo, mainlandSites } from '../qb/video'
import { codesOf, customOf } from '../qb/topics'

/*
 * The content workshop's calls, typed by hand after the Java records of backend/quizbuks `content` (processes have no
 * OpenAPI types of their own). The end-to-end test `content.spec.ts` runs every one of them against the server.
 */

export type QuizStatus = 'DRAFT' | 'VERSIONED'
export type MaterialKind = 'ARTICLE' | 'LINK' | 'VIDEO_LINK' | 'PDF' | 'IMAGES' | 'AUDIO'
export const MATERIAL_KINDS: readonly MaterialKind[] = ['ARTICLE', 'LINK', 'VIDEO_LINK', 'PDF', 'IMAGES', 'AUDIO']

/** A scored quiz or a survey (Q12, `plans/Q12-survey.md`): chosen when the quiz is made, never changed. */
export type QuizKind = 'QUIZ' | 'SURVEY'

/** How a survey's question is answered: exactly one option, or at least one. */
export type Selection = 'SINGLE' | 'MULTIPLE'

/**
 * How a scored question is answered (D-Q5-2), as the taker is shown it: one correct option makes a single choice (radio
 * buttons), several a multiple choice (check boxes). Null while none is marked.
 */
export function choiceOf(correct: number): Selection | null {
  return correct === 0 ? null : correct === 1 ? 'SINGLE' : 'MULTIPLE'
}

const kindOf = (value: unknown): QuizKind => (value === 'SURVEY' ? 'SURVEY' : 'QUIZ')
const selectionOf = (value: unknown): Selection | null =>
  value === 'SINGLE' || value === 'MULTIPLE' ? value : null

/** F-S7: how hard a question is, as the sponsor says (`QuestionDifficulty`); none when not set. */
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export const DIFFICULTIES: readonly Difficulty[] = ['EASY', 'MEDIUM', 'HARD']
export const difficultyOf = (value: unknown): Difficulty | null =>
  (DIFFICULTIES as readonly unknown[]).includes(value) ? value as Difficulty : null

/** A row of `qb.sponsor.quizzes` (M-20). */
export interface QuizRow {
  quizId: string
  title: string
  kind: QuizKind
  cover: string | null
  versionLabel: string | null
  latestVersionNo: number
  questionCount: number
  materialCount: number
  status: QuizStatus
  changedSinceVersion: boolean
  aiGenerated: boolean
  timeLimitSec: number | null
  editedAt: string
  publicationCount: number
  published: boolean
  /** Q119a: its publications running now, and the completions of all its publications. */
  livePublications: number
  answered: number
  /** The Takers who passed its publications (「N 人合格」). */
  passed: number
  /** Q119o (S8): every publication of it, drafts too, in the order they were made. */
  publications: QuizPublication[]
}

/** One publication of a quiz as the list's "used" column says it (Q119o, S8). */
export interface QuizPublication {
  /** The Nth publication made from the quiz ("第 N 期"). */
  no: number
  status: string
  startAt: string | null
  endAt: string | null
  /** The name, in each language, of the node passing it lights; null when it lights none. */
  node: I18nText | null
  /** The language the node's map was written in (the three languages), what its name falls back to; null: unknown. */
  original?: string | null
}

/** What a draft changed since its latest version (Q119o, `qb.sponsor.quiz-changes`). */
export interface QuizChanges {
  quizId: string
  versionLabel: string
  versionedAt: string
  titleChanged: boolean
  headingChanged: boolean
  materialsChanged: boolean
  /** The numbers (in the draft) of its questions edited or added. */
  changedNos: number[]
  /** How many of the version's questions the draft no longer has. */
  removedCount: number
}

/** The quiz's own row (`QbQuiz`, the sponsor's dataset). */
export interface Quiz {
  quizId: string
  title: string
  kind: QuizKind
  /** The language the quiz is written in (Q59a). */
  language: ContentLanguage
  intro: string | null
  cover: string | null
  timeLimitSec: number | null
  /** F-S7: whether each Taker gets the questions in an order of their own (a survey's never are). */
  shuffleQuestions: boolean
  status: QuizStatus
  latestVersionNo: number
  versionLabel: string | null
  /** The number of changes of the content; sent back as `baseRevision`. */
  revision: number
  editedAt: string
  changedSinceVersion: boolean
  questionCount: number
  materialCount: number
  clonedFrom: string | null
  /** Q73a: the quiz's other languages besides its base (`language`), in the platform's order. */
  translationLanguages: ContentLanguage[]
  /** F-S9: its topics: codes of the word list, and custom words (for search only). */
  topics?: string[]
  customTopics?: string[]
  /** QB0: the groups of its questions in their order (none read from an older server). */
  questionGroups?: { id: string; name: string }[]
}

export interface Option {
  optionId: string
  text: string | null
  image: string | null
  correct: boolean
}

export interface Question {
  questionId: string
  stem: string | null
  image: string | null
  points: number
  options: Option[]
  /** A survey's question; null for a scored question (and a survey's one not set yet). */
  selection: Selection | null
  /** F-S7: its difficulty; null when not set. */
  difficulty?: Difficulty | null
  /** Q119b: why the right answer is right (Markdown), shown to Takers once they finished; null when not written. */
  explanation?: string | null
  /** QB3: its group (null: none), and whether the AI wrote it and nobody checked it yet. */
  groupId?: string | null
  aiUnconfirmed?: boolean
}

export interface MaterialImage {
  imageId: string
  image: string
  caption: string | null
}

export interface Material {
  materialId: string
  kind: MaterialKind
  title: string | null
  description: string | null
  body: string | null
  url: string | null
  pdf: string | null
  audio: string | null
  images: MaterialImage[]
  /** Q19: a YouTube or Vimeo video watching which is enough to answer; the App shows it on the card. */
  watchToAnswer: boolean
  /** Q75: how long the video is, in seconds (a video of the base language; the video to watch needs it for a version). */
  durationSec: number | null
  /** F-S10: the sponsor marked the video as vertical (a YouTube Shorts link is vertical anyway). */
  vertical?: boolean
  /** Q73a: a material of another language stands for the base material `variantOf` in `language`. */
  variantOf: string | null
  language: ContentLanguage | null
}

/** Q73a: one element's translation (`QbContentTranslation`): its text, or a language's own image. */
export interface Translation {
  translationId: string
  language: ContentLanguage
  key: string
  text: string | null
  image: string | null
  /** The hash of the base text it was made from (`languages.ts`'s `sourceHash`); none for an image. */
  sourceHash: string | null
  /** Q73d-1: who wrote it: the sponsor (`SPONSOR`) or the AI after the sponsor checked it (`AI`). */
  translatedBy?: string | null
}

/**
 * A quiz's draft as the editor shows it: questions and materials in their order, each with its parts; and (Q73a) its
 * other languages' translations and materials.
 */
export interface Draft {
  quiz: Quiz
  /**
   * The questions with their options, in their order: all of them in a draft read whole (`readDraft(…, 'all')`: an
   * export, the preview); none in the editor's (F-S6d), which reads them a page at a time from the server.
   */
  questions: Question[]
  /** The base materials. */
  materials: Material[]
  /** The other languages' materials, each standing for a base material (`variantOf`). */
  variants: Material[]
  /** The translations read with it: the quiz's own in the editor's draft, or all (`readDraft`, F-S6c). */
  translations: Translation[]
}

/** `EditOutput`: the quiz after an edit. */
export interface EditOutput {
  quizId: string
  revision: number
  editedAt: string
  /** The question or material saved; null for the quiz itself. */
  itemId: string | null
  partIds: string[]
}

/** `QuizProcesses.QuizInput`: every field is written as given (empty clears it). */
export interface QuizInput {
  quizId?: string | null
  title: string
  intro: string | null
  cover: string | null
  timeLimitSec: number | null
  baseRevision?: number | null
  /** A new quiz's kind (a scored quiz when not given); a changed quiz's kind never changes. */
  kind?: QuizKind
  /** Q59a: the language; when not given a new quiz takes the console's language and a changed one keeps its own. */
  language?: ContentLanguage
  /** F-C1b: the image asset the cover is still a copy of; none leaves the record of where assets are used as it is. */
  coverAssetId?: string | null
  /** F-C1b: the text asset (a quiz's introduction) the introduction is still a copy of. */
  introAssetId?: string | null
  /** F-S7: whether the questions are shuffled for each Taker; not given keeps the quiz's (a new one shuffles). */
  shuffleQuestions?: boolean
}

/** `QuestionProcesses.QuestionInput`; `options` is the whole list in its order. */
export interface QuestionInput {
  quizId: string
  questionId?: string | null
  stem: string | null
  image: string | null
  points: number
  /** F-C1b: each option's image asset it is still a copy of, if any. */
  options: { optionId?: string | null; text: string | null; image: string | null; correct: boolean;
    imageAssetId?: string }[]
  baseRevision?: number | null
  /** F-C1b: the image asset the question's image is still a copy of. */
  imageAssetId?: string
  /** A survey's question only: the server takes a point each and no correct option. */
  selection?: Selection | null
  /** F-S7: its difficulty; an empty one clears it, none leaves it as it is. */
  difficulty?: Difficulty | ''
  /** Q119b: its explanation; an empty one clears it, none leaves it as it is. */
  explanation?: string
  /** QB3: its group; an empty one leaves it in none, none leaves it as it is. */
  groupId?: string
}

/** `MaterialProcesses.MaterialInput`: only the content field of the kind is given. */
export interface MaterialInput {
  quizId: string
  materialId?: string | null
  kind: MaterialKind
  title: string | null
  description: string | null
  body?: string | null
  url?: string | null
  pdf?: string | null
  audio?: string | null
  images?: { imageId?: string | null; image: string; caption: string | null }[] | null
  baseRevision?: number | null
  /** VIDEO_LINK only (Q19). */
  watchToAnswer?: boolean
  /** VIDEO_LINK of the base language only (Q75): the video's duration in seconds. */
  durationSec?: number | null
  /** VIDEO_LINK of the base language only (F-S10): the video is vertical; the App's home shows it among its shorts. */
  vertical?: boolean
  /** Q73a: a material of another language, made with both and changed with the same. */
  variantOf?: string | null
  language?: ContentLanguage | null
  /** F-C1b: the asset of the library the material is still a copy of (a base material only). */
  assetId?: string | null
}

/** Q73a: one element's translation as `QB_TRANSLATION_SAVE` takes it; neither text nor image removes it. */
export interface TranslationEntry {
  key: string
  text?: string | null
  image?: string | null
}

/** `QuizLanguages.Status`: what one of the quiz's other languages lacks to go into a version. */
export interface LanguageStatus {
  language: ContentLanguage
  missing: string[]
  stale: string[]
  /** The numbers of the base materials whose material in this language is not complete. */
  materials: number[]
}

/** `QuizProcesses.CloneOutput`. */
export interface CloneOutput {
  quizId: string
  clonedFrom: string
  versionNo: number | null
  revision: number
  editedAt: string
}

/** `QuizProcesses.VersionOutput`. */
export interface VersionOutput {
  quizId: string
  versionId: string
  versionNo: number
  label: string
  questionCount: number
  materialCount: number
  fullScore: number
  contentHash: string
  revision: number
  /** Q73a: the version's languages, the base first. */
  languages: ContentLanguage[]
  /** The quiz's other languages left out of the version, and what each lacks. */
  incomplete: LanguageStatus[]
}

/** A row of `qb.sponsor.quiz-versions`. */
export interface VersionRow {
  versionId: string
  versionNo: number
  label: string
  title: string
  kind: QuizKind
  /** The language the version was made in (Q59a). */
  language: ContentLanguage
  /** Q73a: every language of the version, the base first. */
  languages: ContentLanguage[]
  questionCount: number
  fullScore: number
  versionedAt: string
  contentHash: string
  /**
   * F-S11: whether the version has a video mainland China cannot play (`qb/video.ts` `foreignVideo`, as the server's
   * `ForeignVideos`, by the sites of `qb.video.mainland-accessible-sites`): only for the hint "mainland China cannot
   * see this"; the card freezes the server's own answer.
   */
  foreignVideo: boolean
  /**
   * Whether a video of the version's own leads its publications' cards ("show this video on the home page"): the
   * shared video a publication picks is then not shown and it buys no exposures (a hint: the server decides).
   */
  ownVideoLeads: boolean
  /** F-S9: the version's topics, which its publications inherit (none from the one-version template). */
  topics?: string[]
  customTopics?: string[]
  /** F-S7: whether its questions are shuffled for each Taker (none from the one-version template: see its content). */
  shuffled?: boolean
  /** F-S7: how many of its questions are of each difficulty (the rest have none). */
  difficultyCounts?: Record<Difficulty, number>
}

type SnapshotMaterial = {
  no: number
  kind: MaterialKind
  title: string | null
  description: string | null
  body: string | null
  url: string | null
  pdf: string | null
  audio: string | null
  images: { no: number; image: string; caption: string | null }[]
  /** Q19: present (true) only on the video watching which is enough to answer. */
  watchToAnswer?: boolean
  /** Q75: present on the video to watch when the sponsor gave its duration (seconds). */
  durationSec?: number
  /** F-S10: the sponsor marked the video as vertical (a YouTube Shorts link is vertical anyway). */
  vertical?: boolean
}

/**
 * Q73a: the quiz in one of its other languages (`QuizSnapshot.Language`): the text by its key in the snapshot
 * (`title`, `intro`, `q3.stem`, `q3.o2.text`), its own images (`q3.image`, `q3.o2.image`) and materials (numbered as
 * the base material each stands for). What it lacks is the base's.
 */
export interface SnapshotLanguage {
  texts: Record<string, string | null>
  images: Record<string, string | null>
  materials: SnapshotMaterial[]
}

/** A version's snapshot (`QuizSnapshots`, schema 1, or 2 with translations): parts by their number, from 1. */
export interface Snapshot {
  /** Q73a: the version's other languages (schema 2 only). */
  translations?: Partial<Record<ContentLanguage, SnapshotLanguage>>
  /** Only a survey's snapshot names its kind; a scored quiz's has none. */
  kind?: 'SURVEY'
  title: string
  intro: string | null
  cover: string | null
  timeLimitSec: number | null
  materials: SnapshotMaterial[]
  questions: {
    no: number
    stem: string | null
    image: string | null
    points: number
    options: { no: number; text: string | null; image: string | null; correct: boolean }[]
    /** A survey's question only. */
    selection?: Selection
    /** F-S7: only a question with a difficulty. */
    difficulty?: Difficulty
    /** Q119b: only a question with an explanation. */
    explanation?: string
    /** QB0: only a question in a group: the group's id. */
    group?: string
  }[]
  /** QB0: only a quiz with groups lists them, in their order. */
  groups?: { id: string; name: string }[]
  /** F-S7: only a quiz whose questions keep their order says so; without it they are shuffled. */
  questionOrder?: 'fixed'
}

/** One version with its whole content (`qb.sponsor.quiz-version`). */
export interface VersionDetail extends VersionRow {
  quizId: string
  timeLimitSec: number | null
  materialCount: number
  content: Snapshot
}

type Row = Record<string, unknown>

const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const numOrNull = (value: unknown): number | null => (value == null || value === '' ? null : num(value))
const str = (value: unknown): string | null => (value == null ? null : String(value))
const bool = (value: unknown): boolean => value === true || value === 'true'

/** The most rows a dataset answers at once (the platform's page limit). */
const PAGE = 100

/** Every row of one of the sponsor's datasets of a quiz, page by page, in the dataset's order. */
function readAll(dataset: string, quizId: string, sorts: Sort[]): Promise<Row[]> {
  return readWhere(dataset, [{ field: 'quizId', op: 'eq', value: quizId }], sorts)
}

type Filter = { field: string; op: 'eq'; value: string } | { field: string; op: 'in'; values: string[] }

/** Every row of one of the sponsor's datasets that matches the filters, page by page. */
async function readWhere(dataset: string, filters: Filter[], sorts: Sort[]): Promise<Row[]> {
  const rows: Row[] = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
      params: { path: { resourceId: dataset } },
      body: { offset, limit: PAGE, filters, sorts },
    }))
    const items = page.items ?? []
    for (const item of items) rows.push((item.attributes ?? {}) as Row)
    if (items.length < PAGE) return rows
  }
}

const BY_SEQ: Sort[] = [{ field: 'seq', asc: true }]

export function toQuiz(row: Row): Quiz {
  return {
    quizId: String(row.quizId),
    title: String(row.title ?? ''),
    kind: kindOf(row.kind),
    language: contentLanguageOf(str(row.language) ?? undefined),
    intro: str(row.intro),
    cover: str(row.cover),
    timeLimitSec: numOrNull(row.timeLimitSec),
    // F-S7: shuffled unless set otherwise (A2-14).
    shuffleQuestions: row.shuffleQuestions !== false && row.shuffleQuestions !== 'false',
    status: (row.status as QuizStatus) ?? 'DRAFT',
    latestVersionNo: num(row.latestVersionNo),
    versionLabel: str(row.versionLabel),
    revision: num(row.revision),
    editedAt: String(row.editedAt ?? ''),
    changedSinceVersion: bool(row.changedSinceVersion),
    questionCount: num(row.questionCount),
    materialCount: num(row.materialCount),
    clonedFrom: str(row.clonedFrom),
    translationLanguages: languagesOf(row.translationLanguages),
    topics: codesOf(row.topics),
    customTopics: customOf(row.customTopics),
    questionGroups: groupsOf(row.questionGroups),
  }
}

/** QB0: the quiz's groups as stored (a JSON list of id and name); none when absent or unreadable. */
function groupsOf(value: unknown): { id: string; name: string }[] {
  if (value == null || value === '') return []
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value
    if (!Array.isArray(parsed)) return []
    return parsed.filter((g): g is { id: unknown; name: unknown } => typeof g === 'object' && g !== null)
      .map((g) => ({ id: String(g.id), name: String(g.name) }))
  } catch {
    return []
  }
}

/** A column's languages (`ja,zh`), the platform's ones only, in the platform's order. */
function languagesOf(value: unknown): ContentLanguage[] {
  const listed = String(value ?? '').split(',').map((l) => l.trim())
  return CONTENT_LANGUAGES.filter((language) => listed.includes(language))
}

/**
 * Puts the rows of a quiz's parts together: each question with its options, each material with its images; the
 * materials of other languages and the translations apart (Q73a).
 */
export function assembleDraft(quiz: Row, questions: Row[], options: Row[], materials: Row[], images: Row[],
  translations: Row[] = []): Draft {
  const bySeq = (a: Row, b: Row) => num(a.seq) - num(b.seq)
  const optionsOf = new Map<string, Option[]>()
  for (const o of [...options].sort(bySeq)) {
    const list = optionsOf.get(String(o.questionId)) ?? []
    list.push({ optionId: String(o.optionId), text: str(o.text), image: str(o.image), correct: bool(o.correct) })
    optionsOf.set(String(o.questionId), list)
  }
  const imagesOf = new Map<string, MaterialImage[]>()
  for (const i of [...images].sort(bySeq)) {
    const list = imagesOf.get(String(i.materialId)) ?? []
    list.push({ imageId: String(i.imageId), image: String(i.image), caption: str(i.caption) })
    imagesOf.set(String(i.materialId), list)
  }
  return {
    quiz: toQuiz(quiz),
    questions: [...questions].sort(bySeq).map((q) => ({
      questionId: String(q.questionId),
      stem: str(q.stem),
      image: str(q.image),
      points: num(q.points) || 1,
      options: optionsOf.get(String(q.questionId)) ?? [],
      selection: selectionOf(q.selection),
      difficulty: difficultyOf(q.difficulty),
      explanation: str(q.explanation),
      groupId: str(q.groupId),
      aiUnconfirmed: bool(q.aiUnconfirmed),
    })),
    materials: [...materials].filter((m) => m.variantOf == null).sort(bySeq).map(toMaterial),
    variants: materials.filter((m) => m.variantOf != null).map(toMaterial),
    translations: translations.map((row) => ({
      translationId: String(row.translationId),
      language: contentLanguageOf(str(row.language) ?? undefined),
      key: String(row.elementKey),
      text: str(row.text),
      image: str(row.image),
      sourceHash: str(row.sourceHash),
      translatedBy: str(row.translatedBy),
    })),
  }

  function toMaterial(m: Row): Material {
    return {
      materialId: String(m.materialId),
      kind: m.kind as MaterialKind,
      title: str(m.title),
      description: str(m.description),
      body: str(m.body),
      url: str(m.url),
      pdf: str(m.pdf),
      audio: str(m.audio),
      images: imagesOf.get(String(m.materialId)) ?? [],
      watchToAnswer: m.watchToAnswer === true,
      durationSec: typeof m.durationSec === 'number' ? m.durationSec : m.durationSec == null ? null : Number(m.durationSec),
      vertical: m.vertical === true,
      variantOf: str(m.variantOf),
      language: m.language == null ? null : contentLanguageOf(String(m.language)),
    }
  }
}

/** F-S6c: the keys of the quiz's own translated elements (`languages.ts`'s TITLE_KEY, INTRO_KEY and COVER_KEY). */
const QUIZ_KEYS = ['quiz.title', 'quiz.intro', 'quiz.cover']

/**
 * How much of a quiz a draft is read with. The editor's (`editor`): the quiz, its materials and only its own
 * translations (title, introduction, cover); a number of requests that does not grow with its questions (F-S6c,
 * F-S6d): the questions and their translations are read a page at a time (`searchQuestions`, `searchTranslations`),
 * the summary from the server (`readQuestionSummary`), a question opened alone (`readQuestion`). The whole of it
 * (`all`): every question, option and translation, read when an export or the preview asks for it.
 */
export type DraftScope = 'editor' | 'all'

/**
 * A quiz's draft, read from the sponsor's datasets; null when it is not theirs or removed (the datasets show only the
 * sponsor's own rows, and of quizzes only those not removed).
 */
export async function readDraft(quizId: string, scope: DraftScope = 'editor'): Promise<Draft | null> {
  const all = scope === 'all'
  const [quiz, questions, options, materials, images, rows] = await Promise.all([
    readQuizRow(quizId),
    all ? readAll(CONTENT_DATASET.question, quizId, BY_SEQ) : Promise.resolve([]),
    all ? readAll(CONTENT_DATASET.option, quizId, BY_SEQ) : Promise.resolve([]),
    readAll(CONTENT_DATASET.material, quizId, BY_SEQ),
    readAll(CONTENT_DATASET.materialImage, quizId, BY_SEQ),
    all
      ? readAll(CONTENT_DATASET.translation, quizId, [{ field: 'elementKey', asc: true }])
      : readWhere(CONTENT_DATASET.translation, [{ field: 'quizId', op: 'eq', value: quizId },
        { field: 'elementKey', op: 'in', values: QUIZ_KEYS }], [{ field: 'elementKey', asc: true }]),
  ])
  if (!quiz) return null
  return assembleDraft(quiz, questions, options, materials, images, rows)
}

/** F-S6d: the summary line over a quiz's questions (`qb.sponsor.quiz-question-summary`), counted by the server. */
export interface QuestionSummary {
  questionCount: number
  fullScore: number
  /** Scored questions by their correct options: exactly one, several. */
  single: number
  multiple: number
  /** Questions with no correct option, and the first of them. */
  unmarked: number
  firstUnmarked: { questionId: string; no: number } | null
  /** Q119o (S9): the fewest and most points of a question, and how many have no explanation. */
  minPoints: number
  maxPoints: number
  unexplained: number
  /** QB1: the quiz's groups, the questions in none, and the AI's questions not checked yet (0 from an older server). */
  groupCount?: number
  ungrouped?: number
  aiUnconfirmed?: number
}

export async function readQuestionSummary(quizId: string): Promise<QuestionSummary> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizQuestionSummary, { params: { quizId }, limit: 1 })
  const row = page.items[0] ?? {}
  return {
    questionCount: num(row.questionCount), fullScore: num(row.fullScore), single: num(row.singleCount),
    multiple: num(row.multipleCount), unmarked: num(row.unmarkedCount),
    firstUnmarked: row.firstUnmarkedId == null ? null
      : { questionId: String(row.firstUnmarkedId), no: num(row.firstUnmarkedNo) },
    minPoints: num(row.minPoints), maxPoints: num(row.maxPoints), unexplained: num(row.unexplainedCount),
    groupCount: num(row.groupCount), ungrouped: num(row.ungroupedCount), aiUnconfirmed: num(row.aiUnconfirmedCount),
  }
}

/** F-S6c: what one of the quiz's other languages lacks of the base's texts (`qb.sponsor.quiz-translation-progress`). */
export interface TranslationProgress {
  language: ContentLanguage
  missing: number
  stale: number
  /** S9t: the texts done ("42 处里已译 40"). */
  done: number
}

/** F-S6c: per other language of the quiz, its texts missing, out of date and done, counted by the server. */
export async function readTranslationProgress(quizId: string): Promise<TranslationProgress[]> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizTranslationProgress, { params: { quizId }, limit: 10 })
  return page.items.map((row) => ({ language: contentLanguageOf(str(row.language) ?? undefined),
    missing: num(row.missing), stale: num(row.stale), done: num(row.done) }))
}

/** The quiz's own row by its key; null when the sponsor's dataset does not have it (not theirs, or removed). */
async function readQuizRow(quizId: string): Promise<Row | null> {
  const { data, error, response } = await api.GET('/api/datasets/{resourceId}/entities/{id}', {
    params: { path: { resourceId: CONTENT_DATASET.quiz, id: quizId } },
  })
  if (response.status === 404) return null
  if (error !== undefined || !data) throw await toApiError(response, error)
  return (data.attributes ?? {}) as Row
}

export interface QuizSearch {
  q?: string
  /** Q119a: only those whose draft changed since their version (true), or only those never published (false). */
  changed?: boolean
  published?: boolean
  /** Q127 (V1): only quizzes, or only surveys (a new publication lists the kind chosen in 「发布什么」). */
  kind?: QuizKind
  sorts?: Sort[]
  offset: number
  limit: number
}

/** The sponsor's quizzes (not removed), one page, counted. */
export async function searchQuizzes({ q, changed, published, kind, sorts, offset, limit }: QuizSearch) {
  const text = q?.trim()
  const filters = [
    // A new quiz starts "changed" with no version: the drafts changed since a version have one (Q119a).
    ...(changed === undefined ? [] : [{ field: 'changedSinceVersion', op: 'eq', value: changed },
      { field: 'latestVersionNo', op: 'gt', value: 0 }]),
    ...(published === undefined ? [] : [{ field: 'published', op: 'eq', value: published }]),
    ...(kind === undefined ? [] : [{ field: 'kind', op: 'eq', value: kind }]),
  ]
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizzes, {
    params: text ? { q: text } : {},
    ...(filters.length > 0 ? { filters } : {}),
    sorts,
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): QuizRow => ({
      quizId: String(row.quizId),
      title: String(row.title ?? ''),
      kind: kindOf(row.kind),
      cover: str(row.cover),
      versionLabel: str(row.versionLabel),
      latestVersionNo: num(row.latestVersionNo),
      questionCount: num(row.questionCount),
      materialCount: num(row.materialCount),
      status: (row.status as QuizStatus) ?? 'DRAFT',
      changedSinceVersion: bool(row.changedSinceVersion),
      aiGenerated: bool(row.aiGenerated),
      timeLimitSec: numOrNull(row.timeLimitSec),
      editedAt: String(row.editedAt ?? ''),
      publicationCount: num(row.publicationCount),
      published: bool(row.published),
      livePublications: num(row.livePublications),
      answered: num(row.answered),
      passed: num(row.passed),
      publications: publicationsOf(row.publications),
    })),
  }
}

const textsOf = (value: unknown): I18nText | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as I18nText : null

/** The list's JSON of a quiz's publications (Q119o); none when unreadable. */
export function publicationsOf(value: unknown): QuizPublication[] {
  let list: unknown = value
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  return list.filter((item): item is Row => !!item && typeof item === 'object').map((item) => ({
    no: num(item.no),
    status: String(item.status ?? ''),
    startAt: str(item.startAt),
    endAt: str(item.endAt),
    node: textsOf(item.node),
    original: str(item.original),
  }))
}

/** Q119o (S8): how many quizzes each chip holds. */
export async function readQuizCounts(): Promise<{ all: number; changed: number; unpublished: number }> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizCounts, { params: {} })
  const row = page.items[0] ?? {}
  return { all: num(row.allCount), changed: num(row.changedCount), unpublished: num(row.unpublishedCount) }
}

/** Q119o: what the drafts of these quizzes changed since their versions (no entry: no version). */
export async function readQuizChanges(quizIds: readonly string[]): Promise<Map<string, QuizChanges>> {
  if (quizIds.length === 0) return new Map()
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizChanges, { params: { quizIds: [...quizIds] },
    limit: quizIds.length })
  return new Map(page.items.map((row) => [String(row.quizId), {
    quizId: String(row.quizId),
    versionLabel: String(row.versionLabel ?? ''),
    versionedAt: String(row.versionedAt ?? ''),
    titleChanged: bool(row.titleChanged),
    headingChanged: bool(row.headingChanged),
    materialsChanged: bool(row.materialsChanged),
    changedNos: row.changedNos == null || row.changedNos === '' ? []
      : String(row.changedNos).split(',').map(Number).filter((n) => Number.isFinite(n)),
    removedCount: num(row.removedCount),
  }]))
}

/** Q119o (S9): the share answered right of each question of the quiz's latest version, by its number. */
export async function readQuestionRates(quizId: string): Promise<Map<number, number>> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizQuestionRates, { params: { quizId }, limit: 1000 })
  return new Map(page.items.map((row) => [num(row.questionNo), Number(row.correctRate)]))
}

function toVersionRow(row: Row): VersionRow {
  return {
    versionId: String(row.versionId),
    versionNo: num(row.versionNo),
    label: String(row.label ?? ''),
    title: String(row.title ?? ''),
    kind: kindOf(row.kind),
    language: contentLanguageOf(str(row.language) ?? undefined),
    // A version of its base language only has no list (before Q73a, and without translations).
    languages: row.languages ? languagesInOrder(String(row.languages))
      : [contentLanguageOf(str(row.language) ?? undefined)],
    questionCount: num(row.questionCount),
    fullScore: num(row.fullScore),
    versionedAt: String(row.versionedAt ?? ''),
    contentHash: String(row.contentHash ?? ''),
    foreignVideo: foreignVideo(linksOf(row.videoLinks), mainlandSites(paramText(row.mainlandSites))),
    ownVideoLeads: row.ownVideoLeads === true || row.ownVideoLeads === 'true',
    topics: codesOf(row.topics),
    customTopics: customOf(row.customTopics),
    ...(row.shuffled === undefined ? {} : { shuffled: bool(row.shuffled) }),
    ...(row.easyCount === undefined ? {} : { difficultyCounts: { EASY: num(row.easyCount),
      MEDIUM: num(row.mediumCount), HARD: num(row.hardCount) } }),
  }
}

/** F-S11: the JSON list of video links `qb.sponsor.quiz-versions` gives; none when absent or unreadable. */
function linksOf(value: unknown): string[] {
  if (typeof value !== 'string' || !value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((link): link is string => typeof link === 'string') : []
  } catch {
    return []
  }
}

/** A text parameter's value as the template reads it (its JSON string or the bare text); null when none. */
function paramText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text
}

/** F-S11: the video links of a snapshot, every language's. */
export function snapshotVideoLinks(content: Snapshot): string[] {
  const materials = [...content.materials, ...Object.values(content.translations ?? {})
    .flatMap((language) => language?.materials ?? [])]
  return materials.filter((m) => m.kind === 'VIDEO_LINK' && !!m.url).map((m) => m.url as string)
}

/** The versions of one of the sponsor's quizzes, newest first. */
export async function readVersions(quizId: string): Promise<VersionRow[]> {
  const versions: VersionRow[] = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await runQuery<Row>(CONTENT_TEMPLATE.quizVersions, { params: { quizId }, offset, limit: PAGE })
    versions.push(...page.items.map(toVersionRow))
    if (page.items.length < PAGE) return versions
  }
}

/** One version with its content; null when it is not of one of the sponsor's quizzes. */
export async function readVersion(versionId: string): Promise<VersionDetail | null> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizVersion, { params: { versionId }, limit: 1 })
  const row = page.items[0]
  if (!row) return null
  const content = JSON.parse(String(row.content)) as Snapshot
  return {
    ...toVersionRow(row),
    // The version's own content says whether it is a survey.
    kind: kindOf(content.kind),
    quizId: String(row.quizId),
    timeLimitSec: numOrNull(row.timeLimitSec),
    materialCount: num(row.materialCount),
    content,
    // F-S11: from its content (the template of one version gives no list); the sites are the setup's here.
    foreignVideo: foreignVideo(snapshotVideoLinks(content), mainlandSites(null)),
    ownVideoLeads: (content.materials ?? []).some((material) => material.kind === 'VIDEO_LINK'
      && material.watchToAnswer === true),
  }
}

/** A version's languages as listed (the base first), the platform's ones only. */
function languagesInOrder(value: string): ContentLanguage[] {
  return value.split(',').map((l) => l.trim()).filter((l): l is ContentLanguage =>
    (CONTENT_LANGUAGES as readonly string[]).includes(l))
}

/** The labels of quiz states and material kinds, in the request's language. */
export const readQuizStatuses = (): Promise<DictionaryItem[]> => readDictionary(CONTENT_DICTIONARY.quizStatus)
export const readMaterialKinds = (): Promise<DictionaryItem[]> => readDictionary(CONTENT_DICTIONARY.materialKind)

export const saveQuiz = (input: QuizInput) => runProcess<EditOutput>(CONTENT_PROCESS.quizSave, { ...input })

/** Q99b: a short link to one video (Bilibili's b23.tv), which only its own server turns into the video's address. */
export function isShortVideoLink(url: string): boolean {
  try {
    const parsed = new URL(url.trim())
    return ['b23.tv', 'www.b23.tv'].includes(parsed.hostname.toLowerCase())
      && /^\/[0-9A-Za-z]{4,16}\/?$/.test(parsed.pathname)
  } catch {
    return false
  }
}

/** Q99b: the full address of the video a short link leads to (`QB_VIDEO_LINK_RESOLVE`); a refusal throws. */
export const resolveVideoLink = async (url: string): Promise<string> =>
  (await runProcess<{ url: string }>(CONTENT_PROCESS.videoLinkResolve, { url: url.trim() })).url

export const deleteQuiz = (quizId: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.quizDelete, { quizId, baseRevision })

/** A new draft with the content of the quiz's draft, or of one of its versions (`versionNo`). */
export const cloneQuiz = (quizId: string, versionNo?: number | null, title?: string | null) =>
  runProcess<CloneOutput>(CONTENT_PROCESS.quizClone, { quizId, versionNo: versionNo ?? null, title: title || null })

/** "Save version": checks that the draft is complete and writes it once as the next version. */
export const publishVersion = (quizId: string, baseRevision: number) =>
  runProcess<VersionOutput>(CONTENT_PROCESS.quizPublishVersion, { quizId, baseRevision })

export const saveQuestion = (input: QuestionInput) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionSave, { ...input })

export const deleteQuestion = (quizId: string, questionId: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionDelete, { quizId, questionId, baseRevision })

export const reorderQuestions = (quizId: string, questionIds: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionReorder, { quizId, questionIds, baseRevision })

/** F-S6: moves one question before another (`QB_QUESTION_MOVE`); none puts it at the end. */
export const moveQuestion = (quizId: string, questionId: string, beforeQuestionId: string | null,
  baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionMove, { quizId, questionId, beforeQuestionId, baseRevision })

/** F-S6, QB4: the most questions one batch operation names (`QuestionBatchProcesses.MAX_BATCH`, the bank's size). */
export const MAX_BATCH = 1000

/** F-S6: deletes several questions with their options and translations (`QB_QUESTION_DELETE_MANY`). */
export const deleteQuestions = (quizId: string, questionIds: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionDeleteMany, { quizId, questionIds, baseRevision })

/** F-S6: gives several questions the same points (`QB_QUESTION_POINTS_SET`; a survey's are fixed). */
export const setQuestionPoints = (quizId: string, questionIds: string[], points: number, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionPointsSet, { quizId, questionIds, points, baseRevision })

/** F-S7: gives several questions the same difficulty, or none (`QB_QUESTION_DIFFICULTY_SET`). */
export const setQuestionDifficulty = (quizId: string, questionIds: string[], difficulty: Difficulty | '',
  baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionDifficultySet, { quizId, questionIds, difficulty, baseRevision })

/** F-S6: a row of `qb.sponsor.quiz-questions`: a question with its place in the quiz (from 1). */
export interface QuestionRow {
  questionId: string
  no: number
  stem: string | null
  image: string | null
  points: number
  selection: Selection | null
  /** F-S7: its difficulty; null when not set. */
  difficulty?: Difficulty | null
  optionCount: number
  /** In how many of the quiz's other languages its text is translated. */
  translated: number
  /** F-S6d: how many of its options are correct (a scored question's single or multiple choice). */
  correctCount: number
  /** F-S6d: whether any of its options has an image. */
  optionImages: boolean
  /** Q119b: whether it has an explanation (the list marks the ones without). */
  explained: boolean
  /** QB2: its group (null: in none) and the group's name. */
  groupId: string | null
  groupName: string | null
  /** QB2: the AI wrote it and nobody checked it yet ("AI 出的 · 未确认"). */
  aiUnconfirmed: boolean
}

function toQuestionRow(row: Row): QuestionRow {
  return {
    questionId: String(row.questionId),
    no: num(row.questionNo),
    stem: str(row.stem),
    image: str(row.image),
    points: num(row.points) || 1,
    selection: selectionOf(row.selection),
    difficulty: difficultyOf(row.difficulty),
    optionCount: num(row.optionCount),
    translated: num(row.translated),
    correctCount: num(row.correctCount),
    optionImages: bool(row.optionImages),
    explained: bool(row.explained),
    groupId: str(row.groupId),
    groupName: str(row.groupName),
    aiUnconfirmed: bool(row.aiUnconfirmed),
  }
}

/** F-S6: what a search box holds, as the template's parameters: a whole number is a place, anything else text. */
export function questionSearchParams(search: string): { q?: string; no?: number } {
  const text = search.trim()
  if (!text) return {}
  return /^\d{1,4}$/.test(text) ? { no: Number(text) } : { q: text.slice(0, 100) }
}

/** F-S6: one page of a quiz's questions in their order, searched, counted. */
export async function searchQuestions({ quizId, search = '', offset, limit, difficulty, filters, sort }: {
  quizId: string
  search?: string; offset: number; limit: number
  /** F-S7: only the questions of this difficulty, or (`NONE`) of none. */
  difficulty?: Difficulty | 'NONE' | null
  /** QB2: the bank page's other filters. */
  filters?: QuestionFilters
  /** QB2: the column the list is sorted by (the template's order: by number). */
  sort?: Sort }): Promise<{ items: QuestionRow[]; total: number }> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizQuestions, {
    params: { quizId, ...questionSearchParams(search), ...(difficulty ? { difficulty } : {}),
      ...questionFilterParams(filters) },
    ...(sort ? { sorts: [sort] } : {}),
    offset,
    limit,
    count: true,
  })
  const items = page.items.map(toQuestionRow)
  return { items, total: page.total ?? items.length }
}

/** QB2: the bank page's filters besides the text and difficulty, as `qb.sponsor.quiz-questions` takes them. */
export interface QuestionFilters {
  /** A group's id, or `UNGROUPED` for the questions in none. */
  groupId?: string | null
  selection?: Selection | null
  points?: number | null
  unexplained?: boolean
  unmarked?: boolean
  /** The questions with a text missing or out of date in this language. */
  untranslated?: ContentLanguage | null
  aiUnconfirmed?: boolean
}

/** QB2: the key of the questions in no group, in filters and draw quotas (`QuestionGroups.UNGROUPED`). */
export const UNGROUPED = 'UNGROUPED'

/** QB2: the columns the bank's list sorts by (`qb.sponsor.quiz-questions`'s sorts). */
export const QUESTION_SORTS = ['questionNo', 'stem', 'selection', 'difficulty', 'points', 'groupName', 'explained'] as const
export type QuestionSortField = (typeof QUESTION_SORTS)[number]

export function questionFilterParams(filters: QuestionFilters | undefined): Record<string, unknown> {
  if (!filters) return {}
  const params: Record<string, unknown> = {}
  if (filters.groupId) params.groupId = filters.groupId
  if (filters.selection) params.selection = filters.selection
  if (filters.points != null) params.points = filters.points
  if (filters.unexplained) params.unexplained = true
  if (filters.unmarked) params.unmarked = true
  if (filters.untranslated) params.untranslated = filters.untranslated
  if (filters.aiUnconfirmed) params.aiUnconfirmed = true
  return params
}

/** QB2: one of a quiz's groups in its order, with how many questions it holds (`qb.sponsor.quiz-question-groups`). */
export interface QuestionGroup {
  groupId: string
  name: string
  questionCount: number
}

/** QB1, QB2: the quiz's groups in their order, and how many questions are in none. */
export async function readQuestionGroups(quizId: string): Promise<{ groups: QuestionGroup[]; ungrouped: number }> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizQuestionGroups, { params: { quizId }, limit: 200 })
  const rows = [...page.items].sort((a, b) => num(a.seq) - num(b.seq))
  const groups: QuestionGroup[] = []
  let ungrouped = 0
  for (const row of rows) {
    if (String(row.groupId) === UNGROUPED) ungrouped = num(row.questionCount)
    else groups.push({ groupId: String(row.groupId), name: String(row.name ?? ''), questionCount: num(row.questionCount) })
  }
  return { groups, ungrouped }
}

/** QB4b: a running publication of the quiz that draws from a group, and how many each Taker gets from it. */
export interface GroupDraw {
  publicationId: string
  name: string
  groupId: string
  count: number
}

export async function readGroupDraws(quizId: string): Promise<GroupDraw[]> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizGroupDraws, { params: { quizId }, limit: 500 })
  return page.items.map((row) => ({ publicationId: String(row.publicationId), name: String(row.name ?? ''),
    groupId: String(row.groupId), count: num(row.count) }))
}

export const createQuestionGroup = (quizId: string, name: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.groupCreate, { quizId, name, baseRevision })

export const renameQuestionGroup = (quizId: string, groupId: string, name: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.groupRename, { quizId, groupId, name, baseRevision })

export const reorderQuestionGroups = (quizId: string, groupIds: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.groupReorder, { quizId, groupIds, baseRevision })

export const deleteQuestionGroup = (quizId: string, groupId: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.groupDelete, { quizId, groupId, baseRevision })

/** QB4: moves questions into a group, or (empty) into none (`QB_QUESTION_GROUP_SET`). */
export const setQuestionGroup = (quizId: string, questionIds: string[], groupId: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.groupSet, { quizId, questionIds, groupId, baseRevision })

/** QB3: marks the AI's questions as checked (`QB_QUESTION_CONFIRM`). */
export const confirmQuestions = (quizId: string, questionIds: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.questionConfirm, { quizId, questionIds, baseRevision })

/** F-S6: the question at a place of the quiz (from 1); null when there is none. */
export async function questionAt(quizId: string, no: number): Promise<QuestionRow | null> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizQuestions, { params: { quizId, no }, limit: 1 })
  const row = page.items[0]
  return row ? toQuestionRow(row) : null
}

/** F-S6c: the state of a text in a language, as `qb.sponsor.quiz-translations` and `languages.ts` judge it. */
export type TranslationState = 'none' | 'missing' | 'stale' | 'done'

const stateOf = (value: unknown): TranslationState =>
  value === 'missing' || value === 'stale' || value === 'done' ? value : 'none'

/** F-S6c: an option of a question on the translation page, with its translation into the language asked for. */
export interface TranslatedOption {
  optionId: string
  /** Its place in the question (from 1). */
  no: number
  text: string | null
  image: string | null
  translation: string | null
  state: TranslationState
  /** Who wrote the translation (`SPONSOR` or `AI`); null without one. */
  translatedBy: string | null
  /** The language's own image of the option; null shows the base's. */
  ownImage: string | null
}

/** F-S6c: a row of `qb.sponsor.quiz-translations`: a question and its options with their translations. */
export interface TranslationRow {
  questionId: string
  /** Its place in the quiz (from 1). */
  no: number
  stem: string | null
  image: string | null
  stemText: string | null
  stemState: TranslationState
  stemBy: string | null
  ownImage: string | null
  options: TranslatedOption[]
  /** Q119b: its explanation, and the explanation's translation and state as the stem's. */
  explanation: string | null
  explanationText: string | null
  explanationState: TranslationState
  explanationBy: string | null
  /** How many of its texts (its own, its explanation's and its options') are missing or out of date. */
  pending: number
}

function translatedOptions(value: unknown): TranslatedOption[] {
  let list: unknown
  try {
    list = typeof value === 'string' ? JSON.parse(value) : value
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return (list as Row[]).map((o) => ({
    optionId: String(o.optionId), no: num(o.no), text: str(o.text), image: str(o.image),
    translation: str(o.translation), state: stateOf(o.state), translatedBy: str(o.by), ownImage: str(o.ownImage),
  }))
}

/**
 * F-S6c: one page of a quiz's questions in one of its other languages, in their order, counted: searched by the text
 * of a question or an option, or only those with a text missing or out of date.
 */
export async function searchTranslations({ quizId, language, search = '', untranslated = false, groupId = null, offset,
  limit }: {
  quizId: string
  language: ContentLanguage
  search?: string
  untranslated?: boolean
  /** QB2: only one group's questions (a group's id, or `UNGROUPED`); null for all. */
  groupId?: string | null
  offset: number
  limit: number
}): Promise<{ items: TranslationRow[]; total: number }> {
  const q = search.trim().slice(0, 100)
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizTranslations, {
    params: { quizId, language, ...(q ? { q } : {}), ...(untranslated ? { untranslated: true } : {}),
      ...(groupId ? { groupId } : {}) },
    offset,
    limit,
    count: true,
  })
  const items = page.items.map((row): TranslationRow => ({
    questionId: String(row.questionId),
    no: num(row.questionNo),
    stem: str(row.stem),
    image: str(row.image),
    stemText: str(row.stemText),
    stemState: stateOf(row.stemState),
    stemBy: str(row.stemBy),
    ownImage: str(row.ownImage),
    options: translatedOptions(row.options),
    explanation: str(row.explanation),
    explanationText: str(row.explanationText),
    explanationState: stateOf(row.explanationState),
    explanationBy: str(row.explanationBy),
    pending: num(row.pending),
  }))
  return { items, total: page.total ?? items.length }
}

/** F-S6: the question bank's limits in effect (`qb.sponsor.quiz-limits`). */
export interface BankLimits {
  /** The most questions a quiz has. */
  maxQuestions: number
  /** The most questions one attempt asks: a larger bank is drawn from when published. */
  maxPerAttempt: number
  /** The most questions one import batch adds. */
  importBatch: number
  /** F-F11a/b: the most bytes one import request takes (the batches are cut by it too); 0: not given (an older server). */
  importBatchBytes: number
  /** QB0: the most groups a quiz has (0: not given, an older server). */
  groups: number
}

export async function readBankLimits(): Promise<BankLimits> {
  const page = await runQuery<Row>(CONTENT_TEMPLATE.quizLimits, { limit: 1 })
  const row = page.items[0] ?? {}
  return { maxQuestions: num(row.maxQuestions), maxPerAttempt: num(row.maxPerAttempt),
    importBatch: num(row.importBatch), importBatchBytes: num(row.importBatchBytes),
    groups: num(row.groups) }
}

/**
 * F-S6: one question with its options, read when it is opened (the list's page does not carry them); null when it
 * is not the sponsor's or deleted.
 */
export async function readQuestion(questionId: string): Promise<Question | null> {
  const { data, error, response } = await api.GET('/api/datasets/{resourceId}/entities/{id}', {
    params: { path: { resourceId: CONTENT_DATASET.question, id: questionId } },
  })
  if (response.status === 404) return null
  if (error !== undefined || !data) throw await toApiError(response, error)
  const row = (data.attributes ?? {}) as Row
  const options = await readWhere(CONTENT_DATASET.option, [{ field: 'questionId', op: 'eq', value: questionId }],
    BY_SEQ)
  return {
    questionId: String(row.questionId ?? questionId),
    stem: str(row.stem),
    image: str(row.image),
    points: num(row.points) || 1,
    options: options.map((o) => ({ optionId: String(o.optionId), text: str(o.text), image: str(o.image),
      correct: bool(o.correct) })),
    selection: selectionOf(row.selection),
    difficulty: difficultyOf(row.difficulty),
    explanation: str(row.explanation),
    groupId: str(row.groupId),
    aiUnconfirmed: bool(row.aiUnconfirmed),
  }
}

/** F-S6: one batch of `QB_QUIZ_IMPORT_QUESTIONS` (`QbQuestionImport`). */
export interface ImportBatch {
  importId: string
  questionCount: number
  importedAt: string
  /** Set once the batch was undone (it cannot be again). */
  undoneAt: string | null
  removedCount: number | null
}

/** F-S6: the batches imported into a quiz, newest first. */
export async function readImportBatches(quizId: string): Promise<ImportBatch[]> {
  const rows = await readAll(CONTENT_DATASET.questionImport, quizId, [{ field: 'importedAt', asc: false }])
  return rows.map((row) => ({
    importId: String(row.importId),
    questionCount: num(row.questionCount),
    importedAt: String(row.importedAt ?? ''),
    undoneAt: str(row.undoneAt),
    removedCount: numOrNull(row.removedCount),
  }))
}

/** `QuestionImportProcesses.ImportOutput`. */
export interface ImportQuestionsOutput {
  quizId: string
  importId: string
  questions: number
  revision: number
  /** The file's languages the quiz has not: their translations were not imported. */
  skippedLanguages: string[]
}

/** `QuestionImportProcesses.UndoOutput`: `kept` are the batch's questions changed since, which stay. */
export interface UndoImportOutput {
  quizId: string
  revision: number
  removed: number
  kept: string[]
}

/** F-S6: one batch of questions from a quiz file (questions only) into the quiz; `files` as uploaded. */
export const importQuestions = (quizId: string, document: Record<string, unknown>, files: Record<string, string>,
  baseRevision: number, groupId?: string | null) =>
  runProcess<ImportQuestionsOutput>(CONTENT_PROCESS.quizImportQuestions, { quizId, document, files, baseRevision,
    ...(groupId ? { groupId } : {}) })

/** F-S6: removes the batch's questions not changed since it was imported, once. */
export const undoImport = (quizId: string, importId: string, baseRevision: number) =>
  runProcess<UndoImportOutput>(CONTENT_PROCESS.questionImportUndo, { quizId, importId, baseRevision })

export const saveMaterial = (input: MaterialInput) =>
  runProcess<EditOutput>(CONTENT_PROCESS.materialSave, { ...input })

export const deleteMaterial = (quizId: string, materialId: string, baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.materialDelete, { quizId, materialId, baseRevision })

export const reorderMaterials = (quizId: string, materialIds: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.materialReorder, { quizId, materialIds, baseRevision })

/** Q73a: every other language of the quiz; one left out is removed with its translations and materials. */
export const setLanguages = (quizId: string, languages: ContentLanguage[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.languagesSet, { quizId, languages, baseRevision })

/** F-S9: all the quiz's topics: words of the list (codes) and custom words; those left out are removed. */
export const setQuizTopics = (quizId: string, topics: string[], customTopics: string[], baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.topicsSet, { quizId, topics, customTopics, baseRevision })

/** Q73a: some elements of the quiz in one of its other languages. */

export const saveTranslations = (quizId: string, language: ContentLanguage, entries: TranslationEntry[],
  baseRevision: number) =>
  runProcess<EditOutput>(CONTENT_PROCESS.translationSave, { quizId, language, entries, baseRevision })

/**
 * Whether a refusal means the page is out of date: the quiz changed since it was read (`QB_QUIZ_CHANGED`), or an
 * order no longer matches its items (`QB_ORDER_MISMATCH`). The editor then offers to reload.
 */
export function isStale(error: unknown): boolean {
  return error instanceof ApiError && error.violations.some((v) =>
    v.ruleCode === CONTENT_CODE.quizChanged || v.ruleCode === CONTENT_CODE.orderMismatch)
}

/** Moves the item at `from` one place up (-1) or down (+1); the list unchanged when it cannot move. */
export function moved<T>(items: readonly T[], from: number, by: -1 | 1): T[] {
  const to = from + by
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return [...items]
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** The content field a material of this kind fills (`MaterialKind.contentField`). */
export function contentFieldOf(kind: MaterialKind): 'body' | 'url' | 'pdf' | 'audio' | 'images' {
  switch (kind) {
    case 'ARTICLE':
      return 'body'
    case 'LINK':
    case 'VIDEO_LINK':
      return 'url'
    case 'PDF':
      return 'pdf'
    case 'AUDIO':
      return 'audio'
    case 'IMAGES':
      return 'images'
  }
}

/**
 * The name a content file is uploaded under: its kind and the extension of the sponsor's file (`image.png`), never
 * the sponsor's own name. Takers can read a content file's details, so a name like "answers-final.pdf" or a person's
 * name would show (Q10b, a stop-gap until the platform hides such details from all but the uploader).
 */
export function neutralName(kind: 'image' | 'pdf' | 'audio' | 'avatar', fileName: string): string {
  const extension = /\.([A-Za-z0-9]{1,8})$/.exec(fileName)?.[1]
  return extension ? `${kind}.${extension.toLowerCase()}` : kind
}

/** Whether a link may be opened: the server accepts http(s) only; anything else is never made a link. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}
