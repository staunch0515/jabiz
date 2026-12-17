import {
  Badge,
  Button,
  Checkbox,
  cn,
  Label,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { readDraft, readQuizChanges, readVersion, type QuizChanges } from '../content/api'
import { draftQuery, quizPath, QUIZZES_QUERY } from '../content/paths'
import { SPONSOR } from '../messages'
import { readLatestPublicationOf, readPassed, readPublication } from '../publishing/api'
import { PUBLICATIONS_PATH, publicationPath, publicationQuery, publicationTabPath, type PublicationTab }
  from '../publishing/paths'
import { SPONSOR_QUERY } from '../profile/api'
import { readMySponsor } from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { formatKudos } from '../qb/kudos'
import { pickText } from '../qb/legal'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import { FeedCardView } from '../qb/view/FeedCard'
import { Materials } from '../qb/view/Materials'
import { PublicationContent } from '../qb/view/PublicationContent'
import { scoreBands } from '../qb/view/startPage'
import { QuestionRow, SurveyRow } from '../qb/answer/QuestionReview'
import { profilePath } from '../profile/paths'
import { draftGaps, draftIn, draftPreview, outcomeAnswers, publicationPreview, questionRuns, snapshotGaps, snapshotIn,
  type Gap, type Outcome, type Preview, type PreviewQuestion, type Screen } from './model'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import type { PreviewTarget } from './paths'
import { useSharedVideo } from '../sharedvideos/SharedVideoField'
import { useGain } from '../publishing/viewSummaries'
import { clockOf, headerLine, keepBracketsWhole, materialsScreen, runName, warnings, type LanguageGaps } from './words'
import { Bar, Block, Loading } from '../shell/Placeholder'
import { InfoTip } from '../infotip/InfoTip'

/** Where the preview is: a screen, and on the questions' one which question. */
interface Place { screen: Screen; no: number }

/** The questions a Taker of a drawn publication answers (F-S7): the first so many; all of them otherwise. */
const drawnOf = (preview: Preview) => (preview.pick !== null ? preview.questions.slice(0, preview.pick) : preview.questions)

/** Each outcome's answers and score, as the result page takes them. */
function outcomesOf(preview: Preview) {
  const drawn = drawnOf(preview)
  const score = (outcome: Outcome) => outcomeAnswers(drawn, outcome, preview.view.passScore)
    .reduce((sum, row) => sum + row.earned, 0)
  const full = drawn.reduce((sum, q) => sum + q.points, 0)
  const pass = preview.view.passScore
  // Only the outcomes this quiz can have: a pass mark of 0 cannot be missed, one above the full score cannot be met.
  const outcomes: Outcome[] = preview.view.kind === 'SURVEY' ? []
    : [...(pass > 0 && pass <= full ? ['pass' as const, 'fail' as const] : []), 'full']
  return { outcomes, score, full }
}

/**
 * One question as a Taker answers it, on the phone (board S14): ‹, how far along, the clock, single or multiple choice
 * and the points, the question and its options as rows (the right ones marked only when asked), and "下一题". Nothing
 * can be chosen.
 */
function QuestionScreen({ question, total, clock, markCorrect }: { question: PreviewQuestion; total: number
  clock: string | null; markCorrect: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const multiple = question.choice === 'MULTIPLE'
  return (
    <section className="flex flex-col" aria-labelledby="preview-question" data-testid="preview-question">
      <div className="flex items-center gap-2.5 px-[18px] pt-4 pb-2.5">
        <span aria-hidden className="text-lg">‹</span>
        <span aria-hidden className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
          <span className="bg-primary block h-1.5" style={{ width: `${Math.round((question.no / total) * 100)}%` }} />
        </span>
        <span className="text-muted-foreground text-[13px]" data-testid="preview-progress">{question.no} / {total}</span>
        {clock && <span className="text-[13px] font-bold" data-testid="preview-clock">{clock}</span>}
      </div>
      <div className="flex flex-col gap-3.5 px-[18px] pt-2 pb-[18px]">
        <span className="text-muted-foreground text-xs" data-testid="preview-choice" data-choice={question.choice ?? 'none'}>
          {question.choice
            ? t('previewPage.points', { kind: t(`previewPage.kind.${question.choice}`), count: question.points })
            : t('previewPage.points', { kind: t('previewPage.kind.none'), count: question.points })}
        </span>
        <h2 id="preview-question" className="text-[19px] leading-normal font-extrabold whitespace-pre-line">{question.stem}</h2>
        {question.image && <FileImage fileId={question.image} variant="w640" alt="" className="w-full" />}
        <ul className="flex flex-col border-t">
          {question.options.map((o) => {
            const right = markCorrect && o.correct
            return (
              <li key={o.no} data-testid="preview-option" data-correct={markCorrect ? String(o.correct) : undefined}
                className={cn('flex items-center gap-3 border-b px-2 py-[13px]', right && 'bg-primary/10')}>
                <span aria-hidden className={cn('flex size-5 flex-none items-center justify-center border-2',
                  multiple ? 'rounded-[4px]' : 'rounded-full', right ? 'border-primary' : 'border-muted-foreground/60')}>
                  {right && <span className={cn('bg-primary size-2.5', multiple ? 'rounded-[2px]' : 'rounded-full')} />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 text-[15px] leading-normal">
                  {o.text && <span>{o.text}</span>}
                  {o.image && <FileImage fileId={o.image} variant="w320" alt="" className="max-h-32 w-auto self-start" />}
                </span>
                {right && <span className="text-primary text-xs font-extrabold">{t('previewPage.right')}</span>}
              </li>
            )
          })}
        </ul>
        {/* Drawn as the Taker sees it (solid), though it does nothing in a preview (S14). */}
        <Button className="bg-foreground text-background h-[46px] rounded-full text-[15px] font-bold disabled:opacity-100" disabled
          data-testid="preview-taker-next">
          {t('previewPage.next')}
        </Button>
      </div>
    </section>
  )
}

/** The result page's head a Taker sees once finished: passed or not, and the score. */
function ResultScreen({ preview, outcome }: { preview: Preview; outcome: Outcome }) {
  const { t } = useTranslation(SPONSOR)
  const survey = preview.view.kind === 'SURVEY'
  const { score, full } = outcomesOf(preview)
  const scored = score(outcome)
  const passed = scored >= preview.view.passScore
  return (
    <section className="flex flex-col gap-3 p-[18px]" aria-labelledby="preview-result-title" data-testid="preview-result"
      data-outcome={survey ? 'survey' : outcome}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="preview-result-title" className="text-base font-semibold">{t('preview.resultTitle')}</h2>
        {/* No pass mark (a draft never published): no 合格 / 不合格 (its publication sets one). */}
        {!survey && preview.view.passScore > 0 && (
          <Badge variant={passed ? 'default' : 'outline'} data-testid="preview-passed">
            {passed ? t('preview.passed') : t('preview.notPassed')}
          </Badge>
        )}
      </div>
      {!survey && <p data-testid="preview-score">{t('preview.score', { score: scored, full })}</p>}
      {preview.pick !== null && (
        <p className="text-muted-foreground text-xs" data-testid="preview-drawn">
          {t('preview.drawnNote', { count: preview.pick, total: preview.questions.length })}
        </p>
      )}
    </section>
  )
}

/** The answers explained, as the result page lists them: each question, the answer given, the right one and why. */
function WhyScreen({ preview, outcome }: { preview: Preview; outcome: Outcome }) {
  const { t } = useTranslation(SPONSOR)
  const survey = preview.view.kind === 'SURVEY'
  const rows = outcomeAnswers(drawnOf(preview), survey ? 'full' : outcome, preview.view.passScore)
  const views = new Map(preview.questions.map((q) => [q.no, { no: q.no, stem: q.stem, image: q.image, points: q.points,
    selection: q.choice, options: q.options.map((o) => ({ no: o.no, text: o.text, image: o.image })) }]))
  return (
    <ol className="flex flex-col border-t" aria-label={t('previewPage.screen.why')} data-testid="preview-why">
      {rows.map((row, i) => survey
        ? <SurveyRow key={row.no} result={row} question={views.get(row.no)} index={i} />
        : <QuestionRow key={row.no} result={row} question={views.get(row.no)} index={i} />)}
    </ol>
  )
}

/**
 * What a pass earns for the outcome shown (S14 奖励与点亮的技能, as the Taker's result shows it in full): the reward (a
 * prize by its name and worth, else the amount), the skills it lights and the achievements. A draft's come from the
 * latest publication made from its quiz; never published, it says the publication decides.
 */
function RewardScreen({ preview, outcome, language }: { preview: Preview; outcome: Outcome; language: string }) {
  const { t } = useTranslation(SPONSOR)
  const author = useQuery({ queryKey: SPONSOR_QUERY, queryFn: readMySponsor }).data?.language ?? null
  const { score } = outcomesOf(preview)
  const p = preview.view
  const gain = useGain({ treeId: preview.outcome?.treeId ?? null, treeNodeId: preview.outcome?.treeNodeId ?? null })
  const line = 'flex gap-4 border-b py-3 text-[15px] last:border-b-0'
  if (preview.draft && !preview.outcome) {
    return <p className="text-muted-foreground p-[18px] text-sm" data-testid="preview-reward">{t('previewPage.reward.fromPublication')}</p>
  }
  const scored = score(outcome)
  if (p.kind !== 'SURVEY' && scored < p.passScore) {
    return <p className="text-muted-foreground p-[18px] text-sm" data-testid="preview-reward">{t('previewPage.reward.none')}</p>
  }
  const band = scoreBands(preview.tiers, p.pointsEach).find((b) => scored >= b.fromScore && scored <= b.toScore)
  const amount = band?.reward != null && Number(band.reward) > 0 ? band.reward : null
  const prizeName = preview.outcome?.prizeName?.trim()
  const prize = p.rewardMethod === 'OFFLINE_REDEEM' || p.rewardMethod === 'DIGITAL_PRIZE'
  const reward = amount === null ? t('previewPage.reward.noPrize')
    : prize && prizeName ? keepBracketsWhole(t('publishing.sectionLine.prizeWorth', { prize: prizeName,
      amount: formatKudos(amount) }))
      : formatKudos(amount)
  // Package 3: the Sponsor's own names in the language previewed, else as they wrote them (their language).
  // A platform's node the publication is bound to: as the platform wrote it (gain.original).
  const text = (value: Parameters<typeof pickText>[0]) => pickText(value, language, gain ? gain.original : author).text
  const nodes = gain ? gain.nodes.map(text).filter(Boolean)
    : p.nodeName ? [text(p.nodeName)] : []
  const achievements = gain?.achievements.map(text).filter(Boolean) ?? []
  const join = (names: string[]) => names.map((name) => t('publishing.sectionLine.quoted', { name }))
    .join(t('rows.publication.itemsJoin'))
  return (
    <dl className="flex flex-col px-[18px] py-2" data-testid="preview-reward">
      <div className={line}>
        <dt className="text-muted-foreground w-24 shrink-0">{t('previewPage.reward.prize')}</dt>
        <dd className="font-medium" data-testid="preview-reward-prize">{reward}</dd>
      </div>
      {nodes.length > 0 && (
        <div className={line}>
          <dt className="text-muted-foreground w-24 shrink-0">{t('previewPage.reward.skill')}</dt>
          <dd className="font-medium" data-testid="preview-reward-skill">
            {/* Q119v check: under the label 点亮的技能 the value does not say 点亮 again (「「茶山」的「遮阴树与生物多样性」」). */}
            {gain ? t('previewPage.reward.skillValue', { tree: text(gain.tree), nodes: join(nodes) }) : nodes[0]}
          </dd>
        </div>
      )}
      {achievements.length > 0 && (
        <div className={line}>
          <dt className="text-muted-foreground w-24 shrink-0">{t('previewPage.reward.achievement')}</dt>
          <dd className="font-medium" data-testid="preview-reward-achievement">{join(achievements)}</dd>
        </div>
      )}
    </dl>
  )
}

/** Where a screen's text comes from: what it is, where it is written, and the page where it is changed. */
interface Source { key: string; what: string; from: string; to: string; missing?: boolean }

/** A submitted publication's tab holding what a draft's section changes (its content is frozen once submitted). */
const TAB_OF_SECTION: Record<string, PublicationTab> = { name: 'overview', time: 'overview', reward: 'rewards',
  quiz: 'questions' }

function usePreview(target: PreviewTarget, chosen: ContentLanguage | null) {
  const sponsor = useQuery({ queryKey: SPONSOR_QUERY, queryFn: readMySponsor })
  // 2026-12-15: how many passed, as the App reads it (never a 0 written here for a live publication).
  const passed = useQuery({ queryKey: [...publicationQuery(target.id), 'passed'], queryFn: () => readPassed(target.id),
    enabled: target.kind === 'publication' })
  const publication = useQuery({ queryKey: publicationQuery(target.id), queryFn: () => readPublication(target.id),
    enabled: target.kind === 'publication' })
  const versionId = publication.data?.publication.versionId ?? null
  const version = useQuery({ queryKey: ['qb', 'quiz-version', versionId], queryFn: () => readVersion(versionId!),
    enabled: !!versionId })
  // F-S6c: with all its translations, read when the preview opens (the editor's draft has only the quiz's own).
  const draft = useQuery({ queryKey: [...draftQuery(target.id), 'all'], queryFn: () => readDraft(target.id, 'all'),
    enabled: target.kind === 'quiz' })
  // S14: a draft's pass mark and what a pass earns, from the latest publication made from the quiz.
  const latest = useQuery({ queryKey: [...draftQuery(target.id), 'latest-publication'],
    queryFn: () => readLatestPublicationOf(target.id), enabled: target.kind === 'quiz' })
  // Q119o (S14): what the draft changed since its version, for the header's line and the questions' runs.
  const versioned = target.kind === 'quiz' && (draft.data?.quiz.latestVersionNo ?? 0) > 0
    && !!draft.data?.quiz.changedSinceVersion
  const changes = useQuery({ queryKey: [...QUIZZES_QUERY, 'changes', [target.id]],
    queryFn: () => readQuizChanges([target.id]), enabled: versioned })
  // F-S12: the shared video the publication picked, which takes its card's video as on the App.
  const sharedVideoId = target.kind === 'publication' ? publication.data?.publication.sharedVideoId ?? null : null
  const shared = useSharedVideo(sharedVideoId)
  if (target.kind === 'quiz') {
    if (draft.isPending || sponsor.isPending || latest.isPending) return { state: 'loading' as const }
    if (draft.isError) return { state: 'error' as const, retry: () => void draft.refetch() }
    if (!draft.data) return { state: 'missing' as const }
    const data = draft.data
    // Q73a: the draft in any of its languages.
    const languages = [data.quiz.language, ...data.quiz.translationLanguages]
    const language = chosen && languages.includes(chosen) ? chosen : languages[0]
    const quizChanges: QuizChanges | undefined = versioned ? changes.data?.get(target.id) : undefined
    return { state: 'ready' as const, preview: draftPreview(draftIn(data, language), sponsor.data ?? null, undefined,
      latest.data ?? null),
      title: data.quiz.title, back: quizPath(target.id), languages, language, base: data.quiz.language,
      gapsIn: (l: ContentLanguage) => draftGaps(data, l), quizId: target.id, editable: true,
      draftState: { latestVersionNo: data.quiz.latestVersionNo, changedSinceVersion: data.quiz.changedSinceVersion },
      changes: quizChanges, timeLimitSec: data.quiz.timeLimitSec }
  }
  if (publication.isPending || sponsor.isPending || (versionId && version.isPending)
    || (sharedVideoId && shared.isPending)) return { state: 'loading' as const }
  if (publication.isError || version.isError || shared.isError) {
    return { state: 'error' as const, retry: () => {
      void publication.refetch(); void version.refetch(); if (sharedVideoId) void shared.refetch()
    } }
  }
  if (!publication.data) return { state: 'missing' as const }
  const { publication: p, tiers } = publication.data
  // Q73a: the version in any of its languages.
  const content = version.data?.content ?? null
  const base = version.data?.language ?? null
  const languages = base ? [base, ...CONTENT_LANGUAGES.filter((l) => l !== base && content?.translations?.[l])]
    : []
  const language = chosen && languages.includes(chosen) ? chosen : languages[0] ?? null
  return { state: 'ready' as const,
    preview: publicationPreview(p, tiers, content && language ? snapshotIn(content, language) : content,
      sponsor.data ?? null, undefined, shared.data ?? null, passed.data ?? 0),
    title: p.name, back: publicationPath(target.id), languages, language, base,
    editable: p.status === 'DRAFT',
    gapsIn: (l: ContentLanguage): Gap[] => (content ? snapshotGaps(content, l, base) : []), quizId: p.quizId,
    draftState: null, changes: undefined, timeLimitSec: content?.timeLimitSec ?? null }
}

/**
 * The preview of what Takers see (Q34b; Q119c; Q119o, board S14), a page of its own without the app's frame: a dark
 * header ("关闭预览", "预览 · 名", the draft's line, the language with what each other one lacks, phone or tablet); on the
 * left the screens as a Taker meets them (before answering, the questions in runs split at the ones the draft changed,
 * after), each marked with what is missing; in the middle the screen on a phone, drawn by the Taker app's own
 * components from the saved data, with the question before and after; on the right whom it is shown as (the right
 * answers marked, the result as passed, not passed or a full score), where the screen's texts come from with "去改",
 * and what Takers will meet. Nothing is started or counted.
 */
export function PreviewPage({ target }: { target: PreviewTarget }) {
  const { t, i18n: { language: uiLanguage } } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  // S9t: "用英文答一遍" opens the preview in that language (`?language=en`); one the quiz lacks falls to the first.
  const [chosen, setChosen] = useState<ContentLanguage | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('language')
    return CONTENT_LANGUAGES.find((l) => l === asked) ?? null
  })
  const [place, setPlace] = useState<Place>({ screen: 'page', no: 1 })
  const [outcome, setOutcome] = useState<Outcome>('pass')
  const [markCorrect, setMarkCorrect] = useState(false)
  const [tablet, setTablet] = useState(false)
  const result = usePreview(target, chosen)
  if (result.state === 'loading') return <PreviewPlaceholder />
  if (result.state === 'error') {
    return <PageState kind="error" titleAs="h1" description={tQb('failed')}
      action={<Button variant="outline" onClick={result.retry}>{tQb('retry')}</Button>} />
  }
  if (result.state === 'missing') return <PageState kind="notFound" titleAs="h1" description={t('preview.missing')} />
  const { preview, language, base } = result
  const survey = preview.view.kind === 'SURVEY'
  const { outcomes, score } = outcomesOf(preview)
  const shownOutcome = outcomes.includes(outcome) ? outcome : 'full'
  const total = preview.questions.length
  const runs = questionRuns(total, result.changes?.changedNos ?? [])
  const clock = clockOf(result.timeLimitSec)
  const baseGaps = base ? result.gapsIn(base) : []
  const others: LanguageGaps[] = result.languages.filter((l) => l !== base)
    .map((l) => ({ language: l, gaps: result.gapsIn(l) }))
  const met = base ? warnings(t, (l) => tQb(`languages.${l}`), base, baseGaps, others) : { count: 0, lines: [] }
  const unexplained = baseGaps.filter((gap) => gap.kind === 'explanation')
  const unexplainedIn = (from: number, to: number) =>
    unexplained.filter((gap) => gap.question !== null && gap.question >= from && gap.question <= to).length
  const question = preview.questions.find((q) => q.no === place.no) ?? preview.questions[0]
  const sources = sourcesOf(place, question, others)

  const go = (screen: Screen, no = place.no) => setPlace({ screen, no })
  const runOf = (no: number) => runs.find((run) => no >= run.from && no <= run.to)

  // Where each source is changed: a draft publication's section, a submitted one's tab, the quiz's section.
  function sourcesOf(at: Place, q: PreviewQuestion | undefined, otherGaps: LanguageGaps[]): Source[] {
    const draftPublication = result.state === 'ready' && result.editable
    const publication = target.kind !== 'publication' ? null
      : draftPublication ? (section: string) => `${publicationPath(target.id)}?section=${section}`
        : (section: string) => publicationTabPath(target.id, TAB_OF_SECTION[section] ?? 'overview')
    const quizId = result.state === 'ready' ? result.quizId : null
    const quiz = quizId ? (section: string) => `${quizPath(quizId)}?section=${section}` : null
    const plain = (key: string, to: string | null): Source | null => to
      ? { key, what: t(`previewPage.source.${key}`), from: t(`previewPage.source.${key}From`), to } : null
    const list: (Source | null)[] = (() => {
      switch (at.screen) {
        case 'home': return [plain('name', publication?.('name') ?? null), plain('quizTitle', quiz?.('quiz') ?? null),
          plain('video', quiz?.('materials') ?? null)]
        case 'page': return [plain('intro', quiz?.('quiz') ?? null), plain('materials', quiz?.('materials') ?? null),
          plain('reward', publication?.('reward') ?? null), plain('time', publication?.('time') ?? null),
          plain('sponsor', profilePath('basics'))]
        case 'materials': return [plain('materials', quiz?.('materials') ?? null)]
        case 'questions': {
          if (!q || !quiz) return []
          const points = preview.questions.every((other) => other.points === q.points)
            ? t('previewPage.source.pointsEach', { count: q.points })
            : t('previewPage.source.pointsThis', { count: q.points })
          const limit = result.state === 'ready' && result.timeLimitSec && result.timeLimitSec > 0
            ? result.timeLimitSec % 60 === 0 ? t('quizEditor.summary.limit', { minutes: result.timeLimitSec / 60 })
              : t('quizEditor.summary.limitSeconds', { minutes: Math.floor(result.timeLimitSec / 60),
                seconds: result.timeLimitSec % 60 })
            : null
          return [
            { key: 'questionTexts', what: t('previewPage.source.questionTexts', { count: q.options.length }),
              from: t(preview.draft ? 'previewPage.source.questionTextsDraft' : 'previewPage.source.questionTextsFrom',
                { no: q.no }), to: quiz('questions') },
            { key: 'points', what: t('previewPage.points', { kind: t(`previewPage.kind.${q.choice ?? 'none'}`),
              count: q.points }), from: t('previewPage.source.points', { points }), to: quiz('questions') },
            ...(clock && limit ? [{ key: 'limit', what: t('previewPage.source.limit', { clock }),
              from: t('previewPage.source.limitFrom', { limit }), to: quiz('quiz') }] : []),
            ...otherGaps.filter((other) => other.gaps.some((gap) => gap.kind === 'translation'
              && gap.screen === 'questions' && gap.question === q.no))
              .map((other) => ({ key: `language-${other.language}`, missing: true, to: quiz('questions'),
                what: t('previewPage.source.inLanguage', { language: t(`quizEditor.languageNames.${other.language}`) }),
                from: t('previewPage.notWritten') })),
          ]
        }
        case 'result': return [plain('passScore', publication?.('quiz') ?? null)]
        case 'why': return [plain('explanations', quiz?.('questions') ?? null)]
        case 'reward': return [plain('reward', publication?.('reward') ?? null)]
      }
    })()
    return list.filter((source): source is Source => !!source)
  }

  const item = (key: string, name: string, on: boolean, onClick: () => void, note?: string, warn = false) => (
    <button key={key} type="button" data-testid={`preview-screen-${key}`} aria-current={on ? 'page' : undefined}
      onClick={onClick}
      className={cn('hover:bg-accent flex items-center gap-2 rounded-[10px] px-2.5 py-2 text-start',
        'focus-visible:ring-ring outline-none focus-visible:ring-2', on && 'bg-secondary')}>
      <span className={cn('flex-1 text-sm', on ? 'font-extrabold' : 'font-medium')}>{name}</span>
      {note && <span className={cn('text-xs font-bold', warn ? 'text-warning' : 'text-muted-foreground')}
        data-testid="preview-screen-mark">{note}</span>}
    </button>
  )
  const head = (text: string) => <span className="text-muted-foreground px-2.5 pt-2.5 pb-1 text-xs font-extrabold">{text}</span>
  const resultName = survey ? t('previewPage.screen.resultSurvey')
    : t('previewPage.screen.result', { outcome: t(`previewPage.outcomeNames.${shownOutcome}`) })
  const materials = preview.view.materials ?? []
  const current = place.screen === 'questions' ? runOf(place.no) : undefined
  const prev = question ? preview.questions.find((q) => q.no === question.no - 1) : undefined
  const next = question ? preview.questions.find((q) => q.no === question.no + 1) : undefined
  const toggle = (on: boolean) => cn('h-[30px] rounded-full px-3 text-[13px]',
    'focus-visible:ring-ring outline-none focus-visible:ring-2',
    on ? 'bg-qb-desk-bar-foreground text-qb-desk-bar font-bold' : 'text-qb-desk-bar-foreground hover:bg-qb-desk-bar-foreground/15')

  return (
    <div className="bg-muted min-h-dvh" data-testid="preview">
      <header className="bg-qb-desk-bar text-qb-desk-bar-foreground" data-testid="preview-head">
        <div className="mx-auto flex min-h-16 max-w-[1360px] flex-wrap items-center gap-x-[18px] gap-y-2 px-4 py-2 sm:px-7">
          <Link to={result.back} data-testid="preview-close"
            className="border-qb-desk-bar-foreground/40 flex h-[38px] items-center rounded-full border px-3.5 text-sm font-bold focus-visible:ring-2">
            {t('previewPage.close')}
          </Link>
          <span className="flex flex-[1_1_360px] flex-col gap-0.5">
            <h1 className="flex items-center text-base font-extrabold">
              {t('previewPage.title', { name: result.title })}
              {/* Decision 1 (aced): the outline's sentence on the order, behind an ⓘ after the page title. */}
              {/* 8199: on the dark head, S0i's dark ⓘ. */}
              {preview.shuffled && <InfoTip label={t('previewPage.title', { name: result.title })} tone="dark"
                testId="preview-shuffled">{t('previewPage.shuffled')}</InfoTip>}
            </h1>
            <span className="text-[13px] opacity-80" data-testid="preview-line">
              {headerLine(t, result.draftState, result.changes)}
            </span>
          </span>
          {result.languages.length > 1 && language && (
            <div role="group" aria-label={t('previewPage.language')} data-testid="preview-language"
              className="bg-qb-desk-bar-foreground/10 flex flex-wrap items-center gap-1 rounded-full p-1">
              {result.languages.map((l) => {
                const left = l === base ? 0 : others.find((o) => o.language === l)?.gaps
                  .filter((gap) => gap.kind === 'translation').length ?? 0
                return (
                  <button key={l} type="button" aria-pressed={l === language} className={toggle(l === language)}
                    data-testid={`preview-language-${l}`} onClick={() => setChosen(l)}>
                    {left > 0 ? t('previewPage.languageLeft', { name: tQb(`languages.${l}`), count: left })
                      : tQb(`languages.${l}`)}
                  </button>
                )
              })}
            </div>
          )}
          <div role="group" aria-label={t('previewPage.device')} data-testid="preview-device"
            className="bg-qb-desk-bar-foreground/10 flex items-center gap-1 rounded-full p-1">
            <button type="button" aria-pressed={!tablet} className={toggle(!tablet)} onClick={() => setTablet(false)}>
              {t('previewPage.phone')}
            </button>
            <button type="button" aria-pressed={tablet} className={toggle(tablet)} onClick={() => setTablet(true)}
              data-testid="preview-tablet">
              {t('previewPage.tablet')}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1360px] flex-wrap items-start gap-6 px-4 pt-6 pb-14 sm:px-7">
        <nav aria-label={t('previewPage.screens')} data-testid="preview-screens"
          className="bg-card flex flex-[0_1_260px] flex-col max-lg:basis-full gap-0.5 rounded-2xl p-2.5">
          {head(t('previewPage.groups.before'))}
          {item('home', t('previewPage.screen.home'), place.screen === 'home', () => go('home'))}
          {item('page', t('previewPage.screen.page'), place.screen === 'page', () => go('page'))}
          {materials.length > 0
            && item('materials', materialsScreen(t, materials), place.screen === 'materials', () => go('materials'))}
          {total > 0 && head(t('previewPage.groups.answering', { count: total }))}
          {runs.map((run) => {
            const missing = survey ? 0 : unexplainedIn(run.from, run.to)
            return item(`q${run.from}`, runName(t, run), current === run, () => go('questions', run.from),
              // P29 (S14-1): a changed question keeps 「改过」, and says 「没解析」 beside it when it has none.
              run.changed ? t(missing > 0 ? 'previewPage.changedUnexplained' : 'previewPage.changed')
                : missing > 0 ? t('previewPage.unexplained', { count: missing }) : undefined,
              missing > 0)
          })}
          {head(t('previewPage.groups.after'))}
          {item('result', resultName, place.screen === 'result', () => go('result'))}
          {!survey && item('why', t('previewPage.screen.why'), place.screen === 'why', () => go('why'),
            unexplained.length > 0 ? t('previewPage.unexplained', { count: unexplained.length }) : undefined, true)}
          {item('reward', t('previewPage.screen.reward'), place.screen === 'reward', () => go('reward'))}
        </nav>

        <main aria-label={place.screen === 'questions' && question ? t('previewPage.screen.question', { no: question.no })
          : undefined} className="flex flex-[1_1_380px] flex-col items-center gap-3.5">
          <div className={cn('bg-card flex max-w-full flex-col overflow-hidden rounded-[40px] border-[10px] border-qb-device-frame shadow-xl',
            tablet ? 'w-[720px]' : 'w-[360px]')} data-testid="preview-frame" data-screen={place.screen}
            data-device={tablet ? 'tablet' : 'phone'} lang={language ?? undefined}>
            {place.screen === 'home' && (
              // Q63: one card a row, as on the app's home; the video's play mark, the video not started.
              <ul className="flex flex-col p-3" aria-label={t('previewPage.screen.home')}>
                <FeedCardView card={{ ...preview.view, video: preview.video, videoVertical: preview.videoVertical }} href={null}
                  draftNote={preview.draft ? t('previewPage.reward.cardNote') : undefined} />
              </ul>
            )}
            {place.screen === 'page' && (
              <article className="flex flex-col gap-3 p-[18px]" aria-labelledby="detail-title" data-testid="detail">
                <PublicationContent publication={preview.view} tiers={preview.tiers} titleAs="h2" draft={preview.draft} />
                {/* Q121b (board ②): the start as the App's, at the end of the page. */}
                <Button className="bg-foreground text-background h-[52px] w-full rounded-full text-[17px] font-bold disabled:opacity-100" disabled
                  data-testid="preview-start">
                  {t('preview.start')}
                </Button>
              </article>
            )}
            {place.screen === 'materials' && (
              <div className="flex flex-col gap-3 p-[18px]" data-testid="preview-materials">
                <Materials materials={materials} />
              </div>
            )}
            {place.screen === 'questions' && (question
              ? <QuestionScreen question={question} total={total} clock={clock} markCorrect={markCorrect} />
              : <p className="text-muted-foreground p-[18px] text-sm">{t('preview.noQuestions')}</p>)}
            {place.screen === 'result' && <ResultScreen preview={preview} outcome={shownOutcome} />}
            {place.screen === 'why' && <WhyScreen preview={preview} outcome={shownOutcome} />}
            {place.screen === 'reward' && <RewardScreen preview={preview} outcome={shownOutcome} language={language ?? uiLanguage} />}
          </div>
          {place.screen === 'questions' && (prev || next) && (
            <div className="flex gap-2">
              {prev && (
                <Button variant="outline" className="rounded-full font-bold" data-testid="preview-prev"
                  onClick={() => go('questions', prev.no)}>{t('previewPage.previous', { no: prev.no })}</Button>
              )}
              {next && (
                <Button variant="outline" className="rounded-full font-bold" data-testid="preview-next"
                  onClick={() => go('questions', next.no)}>{t('previewPage.following', { no: next.no })}</Button>
              )}
            </div>
          )}
        </main>

        <aside aria-label={t('previewPage.panel')} className="flex flex-[0_1_380px] flex-col max-lg:basis-full gap-3.5" data-testid="preview-panel">
          {!survey && (
            <section aria-labelledby={`${id}-as`} className="bg-card flex flex-col gap-2.5 rounded-2xl p-[18px]">
              <h2 id={`${id}-as`} className="text-base font-extrabold">{t('previewPage.viewAs')}</h2>
              <div className="flex items-center gap-2.5">
                <Checkbox id={`${id}-correct`} checked={markCorrect} onCheckedChange={(on) => setMarkCorrect(on === true)}
                  data-testid="preview-mark-correct" />
                <Label htmlFor={`${id}-correct`} className="font-normal">{t('previewPage.markCorrect')}</Label>
                {/* Decision 6 (aced): 「学者看不到」 behind an ⓘ, outside the label. */}
                <InfoTip label={t('previewPage.markCorrect')} className="-ms-1"
                  testId="preview-mark-correct-hint">{t('previewPage.markCorrectHint')}</InfoTip>
              </div>
              {outcomes.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${id}-outcome`} className="font-bold">{t('previewPage.outcome')}</Label>
                  <Select value={shownOutcome} onValueChange={(value) => setOutcome(value as Outcome)}>
                    <SelectTrigger id={`${id}-outcome`} data-testid="preview-outcome"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {outcomes.map((o) => (
                        <SelectItem key={o} value={o}>{t(`previewPage.outcomes.${o}`, { score: score(o) })}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </section>
          )}
          {sources.length > 0 && (
            <section aria-labelledby={`${id}-sources`} className="bg-card overflow-hidden rounded-2xl" data-testid="preview-sources">
              <h2 id={`${id}-sources`} className="px-[18px] pt-4 pb-2 text-base font-extrabold">{t('previewPage.sources')}</h2>
              <ul className="flex flex-col">
                {sources.map((source) => (
                  <li key={source.key} data-testid="preview-source" className="border-t">
                    {/* The whole line goes where it is changed (no loose text links). */}
                    <Link to={source.to} className="hover:bg-accent flex items-baseline gap-2.5 px-[18px] py-2.5">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-bold">{source.what}</span>
                        <span className={cn('text-[13px]', source.missing ? 'text-warning' : 'text-muted-foreground')}>
                          {source.from}
                        </span>
                      </span>
                      <span className="text-primary shrink-0 text-[13px] font-bold">
                        {result.editable || !source.to.startsWith(PUBLICATIONS_PATH) ? t('previewPage.edit') : t('previewPage.see')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby={`${id}-gaps`} data-testid="preview-gaps" data-count={met.count}
            className={cn('flex flex-col gap-2 rounded-2xl px-[18px] py-4',
              met.count > 0 ? 'bg-qb-caution text-qb-caution-foreground' : 'bg-card')}>
            <h2 id={`${id}-gaps`} className="text-base font-extrabold">
              {met.count > 0 ? t('previewPage.warnings', { count: met.count }) : t('previewPage.noWarnings')}
            </h2>
            {met.lines.map((line, i) => (
              <p key={i} className="text-sm leading-relaxed" data-testid="preview-gap">· {line}</p>
            ))}
          </section>
        </aside>
      </div>
    </div>
  )
}

/**
 * The preview's grey placeholder (S14, no spinner): the dark head with the way back and the title, then the screens
 * on the left, the phone in the middle and where the words come from on the right.
 */
function PreviewPlaceholder() {
  const onDark = 'bg-qb-desk-bar-foreground/20'
  return (
    <Loading data-testid="preview-placeholder" className="bg-muted min-h-dvh gap-0">
      <div className="bg-qb-desk-bar" data-testid="preview-placeholder-head">
        <div className="mx-auto flex min-h-16 max-w-[1360px] items-center gap-[18px] px-4 py-2 sm:px-7">
          <Block className={cn(onDark, 'h-[38px] w-20 rounded-full')} />
          <div className="flex flex-1 flex-col gap-2">
            <Bar width="16rem" className={cn(onDark, 'h-4')} />
            <Bar width="10rem" className={cn(onDark, 'h-3')} />
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-start gap-6 px-4 pt-6 pb-14 sm:px-7">
        <div className="bg-card flex flex-[0_1_260px] flex-col gap-3 rounded-2xl p-4 max-lg:basis-full">
          {[0, 1, 2, 3, 4].map((i) => <Bar key={i} width={i % 2 ? '55%' : '75%'} className="h-4" />)}
        </div>
        <div className="flex flex-[1_1_380px] justify-center">
          <div className="bg-card border-qb-device-frame flex h-[640px] w-[360px] max-w-full flex-col gap-3 rounded-[40px]
            border-[10px] p-5" data-testid="preview-placeholder-phone">
            <Bar width="60%" className="h-4" />
            <Block className="aspect-video w-full rounded-xl" />
            <Bar width="85%" />
            <Bar width="65%" />
          </div>
        </div>
        <div className="flex flex-[0_1_300px] flex-col gap-3 max-lg:basis-full">
          <Bar width="60%" className="h-5" />
          <Bar width="90%" />
          <Bar width="75%" />
        </div>
      </div>
    </Loading>
  )
}
