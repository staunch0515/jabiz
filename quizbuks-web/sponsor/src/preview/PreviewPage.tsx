import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  cn,
  Label,
  PageHeader,
  PageState,
  SegmentedControl,
  Switch,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronLeft, ChevronRight, Eye, Play } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { readDraft, readVersion } from '../content/api'
import { draftQuery, quizPath } from '../content/paths'
import { SPONSOR } from '../messages'
import { readPublication } from '../publishing/api'
import { PUBLICATIONS_PATH, publicationPath, publicationQuery, publicationTabPath, type PublicationTab }
  from '../publishing/paths'
import { SPONSOR_QUERY } from '../profile/api'
import { readMySponsor } from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import { FeedCardView } from '../qb/view/FeedCard'
import { PublicationContent, type ContentTab, type ContentTabs } from '../qb/view/PublicationContent'
import { QuestionRow, SurveyRow } from '../qb/answer/QuestionReview'
import { profilePath } from '../profile/paths'
import { draftGaps, draftIn, draftPreview, outcomeAnswers, publicationPreview, snapshotGaps, snapshotIn,
  type Gap, type Outcome, type Preview, type PreviewQuestion, type Screen } from './model'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import type { PreviewTarget } from './paths'
import { useSharedVideo } from '../sharedvideos/SharedVideoField'

/** One question as a taker reads it: no timer, nothing to choose, no right answer shown. */
function QuestionScreen({ questions, markCorrect }: { questions: PreviewQuestion[]; markCorrect: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const [index, setIndex] = useState(0)
  if (questions.length === 0) return <p className="text-muted-foreground text-sm">{t('preview.noQuestions')}</p>
  const q = questions[Math.min(index, questions.length - 1)]
  const letter = (i: number) => String.fromCharCode(65 + i)
  return (
    <section className="flex flex-col gap-3" aria-labelledby="preview-question" data-testid="preview-question">
      <p className="text-muted-foreground text-sm" data-testid="preview-progress">
        {t('preview.progress', { n: index + 1, total: questions.length })}
      </p>
      <div className="bg-card flex flex-col gap-3 border p-4">
        <h2 id="preview-question" className="text-base font-semibold whitespace-pre-line">{q.stem}</h2>
        {q.image && <FileImage fileId={q.image} variant="w640" alt={t('preview.questionImage')} className="w-full" />}
        <ul className="flex flex-col gap-2">
          {q.options.map((o, i) => (
            <li key={o.no} data-testid="preview-option" data-correct={markCorrect ? String(o.correct) : undefined}
              className={cn('flex items-center gap-3 border px-3 py-2', markCorrect && o.correct && 'border-success bg-success/10')}>
              <span aria-hidden className="bg-muted flex size-7 shrink-0 items-center justify-center text-sm font-semibold">
                {letter(i)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                {o.text && <span>{o.text}</span>}
                {o.image && <FileImage fileId={o.image} variant="w320" alt={t('preview.optionImage', { letter: letter(i) })}
                  className="max-h-32 w-auto self-start" />}
              </span>
              {markCorrect && o.correct && (
                <span className="text-success flex shrink-0 items-center gap-1 text-xs font-semibold">
                  <Check aria-hidden className="size-4" />{t('preview.correct')}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs" data-testid="preview-choice" data-choice={q.choice ?? 'none'}>
          {q.choice && <>{t(`questions.selections.${q.choice}`)} · </>}{t('preview.points', { count: q.points })}
        </p>
      </div>
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)} data-testid="preview-prev">
          <ChevronLeft aria-hidden />{t('preview.previous')}
        </Button>
        <Button variant="outline" disabled={index + 1 >= questions.length} onClick={() => setIndex(index + 1)}
          data-testid="preview-next">
          {t('preview.next')}<ChevronRight aria-hidden />
        </Button>
      </div>
    </section>
  )
}

/** The result page a Taker sees once finished (Q119c, S14): the score, passed or not, and each question explained. */
function ResultScreen({ preview, outcome }: { preview: Preview; outcome: Outcome }) {
  const { t } = useTranslation(SPONSOR)
  const survey = preview.view.kind === 'SURVEY'
  // F-S7: a Taker of a drawn publication answers only so many of them: the result shows the first ones.
  const drawn = preview.pick !== null ? preview.questions.slice(0, preview.pick) : preview.questions
  const rows = outcomeAnswers(drawn, survey ? 'full' : outcome, preview.view.passScore)
  const score = rows.reduce((sum, row) => sum + row.earned, 0)
  const full = drawn.reduce((sum, q) => sum + q.points, 0)
  const passed = score >= preview.view.passScore
  const views = new Map(preview.questions.map((q) => [q.no, { no: q.no, stem: q.stem, image: q.image, points: q.points,
    selection: q.choice, options: q.options.map((o) => ({ no: o.no, text: o.text, image: o.image })) }]))
  if (preview.questions.length === 0) return <p className="text-muted-foreground text-sm">{t('preview.noQuestions')}</p>
  return (
    <section className="flex flex-col gap-3" aria-labelledby="preview-result-title" data-testid="preview-result"
      data-outcome={survey ? 'survey' : outcome}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="preview-result-title" className="text-base font-semibold">{t('preview.resultTitle')}</h2>
        {!survey && (
          <Badge variant={passed ? 'default' : 'outline'} data-testid="preview-passed">
            {passed ? t('preview.passed') : t('preview.notPassed')}
          </Badge>
        )}
      </div>
      {!survey && (
        <p data-testid="preview-score">{t('preview.score', { score, full })}</p>
      )}
      {preview.pick !== null && (
        <p className="text-muted-foreground text-xs" data-testid="preview-drawn">
          {t('preview.drawnNote', { count: preview.pick, total: preview.questions.length })}
        </p>
      )}
      <ol className="border-border -mx-4 flex flex-col border-t" aria-label={t('preview.questions')}>
        {rows.map((row, i) => survey
          ? <SurveyRow key={row.no} result={row} question={views.get(row.no)} index={i} />
          : <QuestionRow key={row.no} result={row} question={views.get(row.no)} index={i} />)}
      </ol>
    </section>
  )
}

/** The screens grouped as a Taker meets them, each marked with what a Taker in this language will meet there. */
function ScreenOutline({ screen, onScreen, gaps }: { screen: Screen; onScreen: (screen: Screen) => void; gaps: Gap[] }) {
  const { t } = useTranslation(SPONSOR)
  const groups: { key: string; screens: Screen[] }[] = [
    { key: 'before', screens: ['home', 'page'] }, { key: 'answering', screens: ['questions'] },
    { key: 'after', screens: ['result'] }]
  return (
    <nav aria-label={t('preview.screens')} data-testid="preview-screens" className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-0.5">
          <p className="text-muted-foreground px-3 text-xs font-semibold">{t(`preview.groups.${group.key}`)}</p>
          {group.screens.map((key) => {
            const here = gaps.filter((gap) => gap.screen === key)
            const unexplained = here.filter((gap) => gap.kind === 'explanation').length
            const untranslated = here.filter((gap) => gap.kind === 'translation').length
            return (
              <button key={key} type="button" data-testid={`preview-screen-${key}`}
                aria-current={screen === key ? 'page' : undefined} onClick={() => onScreen(key)}
                className={cn('hover:bg-accent flex flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-start text-sm',
                  'focus-visible:ring-ring outline-none focus-visible:ring-2', screen === key && 'bg-secondary font-semibold')}>
                <span>{t(`preview.${key}`)}</span>
                {(unexplained > 0 || untranslated > 0) && (
                  <span className="text-warning text-xs font-normal" data-testid="preview-screen-mark">
                    {[unexplained > 0 && t('preview.marks.unexplained', { count: unexplained }),
                      untranslated > 0 && t('preview.marks.untranslated', { count: untranslated })]
                      .filter(Boolean).join(' · ')}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

/** Where a screen's texts come from, each with the page where it is changed (or, once submitted, read). */
interface Source { key: string; to: string }

/** A submitted publication's tab holding what a draft's section changes (its content is frozen once submitted). */
const TAB_OF_SECTION: Record<string, PublicationTab> = { name: 'overview', time: 'overview', reward: 'rewards',
  quiz: 'questions' }

function sourcesOf(screen: Screen, target: PreviewTarget, quizId: string | null, draft: boolean): Source[] {
  const publication = target.kind !== 'publication' ? null
    : draft ? (section: string) => `${publicationPath(target.id)}?section=${section}`
      : (section: string) => publicationTabPath(target.id, TAB_OF_SECTION[section] ?? 'overview')
  const quiz = quizId ? (section: string) => `${quizPath(quizId)}?section=${section}` : null
  const list: (Source | null)[] = (() => {
    switch (screen) {
      case 'home': return [publication && { key: 'name', to: publication('name') },
        quiz && { key: 'quizTitle', to: quiz('quiz') }, quiz && { key: 'video', to: quiz('materials') }]
      case 'page': return [quiz && { key: 'intro', to: quiz('quiz') }, quiz && { key: 'materials', to: quiz('materials') },
        publication && { key: 'reward', to: publication('reward') }, publication && { key: 'time', to: publication('time') },
        { key: 'sponsor', to: profilePath('basics') }]
      case 'questions': return [quiz && { key: 'questionTexts', to: quiz('questions') }]
      case 'result': return [publication && { key: 'passScore', to: publication('quiz') },
        quiz && { key: 'explanations', to: quiz('questions') }]
    }
  })()
  return list.filter((source): source is Source => !!source)
}

/** One gap as a line: what is missing, and on which screen. */
function useGapText() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  return (gap: Gap, language: ContentLanguage | null) => {
    const name = language ? tQb(`languages.${language}`) : ''
    if (gap.kind === 'explanation') return t('preview.gap.explanation', { n: gap.question })
    if (gap.question === null) return t(`preview.gap.${gap.screen === 'home' ? 'title' : 'intro'}`, { language: name })
    return gap.screen === 'result' ? t('preview.gap.explanationText', { n: gap.question, language: name })
      : t('preview.gap.question', { n: gap.question, language: name })
  }
}
function usePreview(target: PreviewTarget, chosen: ContentLanguage | null) {
  const sponsor = useQuery({ queryKey: SPONSOR_QUERY, queryFn: readMySponsor })
  const publication = useQuery({ queryKey: publicationQuery(target.id), queryFn: () => readPublication(target.id),
    enabled: target.kind === 'publication' })
  const versionId = publication.data?.publication.versionId ?? null
  const version = useQuery({ queryKey: ['qb', 'quiz-version', versionId], queryFn: () => readVersion(versionId!),
    enabled: !!versionId })
  // F-S6c: with all its translations, read when the preview opens (the editor's draft has only the quiz's own).
  const draft = useQuery({ queryKey: [...draftQuery(target.id), 'all'], queryFn: () => readDraft(target.id, 'all'),
    enabled: target.kind === 'quiz' })
  // F-S12: the shared video the publication picked, which takes its card's video as on the App.
  const sharedVideoId = target.kind === 'publication' ? publication.data?.publication.sharedVideoId ?? null : null
  const shared = useSharedVideo(sharedVideoId)
  if (target.kind === 'quiz') {
    if (draft.isPending || sponsor.isPending) return { state: 'loading' as const }
    if (draft.isError) return { state: 'error' as const, retry: () => void draft.refetch() }
    if (!draft.data) return { state: 'missing' as const }
    // Q73a: the draft in any of its languages.
    const languages = [draft.data.quiz.language, ...draft.data.quiz.translationLanguages]
    const language = chosen && languages.includes(chosen) ? chosen : languages[0]
    return { state: 'ready' as const, preview: draftPreview(draftIn(draft.data, language), sponsor.data ?? null),
      title: draft.data.quiz.title, back: quizPath(target.id), languages, language,
      gaps: draftGaps(draft.data, language), quizId: target.id, editable: true }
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
  const base = version.data?.language
  const languages = base ? [base, ...CONTENT_LANGUAGES.filter((l) => l !== base && content?.translations?.[l])]
    : []
  const language = chosen && languages.includes(chosen) ? chosen : languages[0] ?? null
  return { state: 'ready' as const,
    preview: publicationPreview(p, tiers, content && language ? snapshotIn(content, language) : content,
      sponsor.data ?? null, undefined, shared.data ?? null),
    title: p.name, back: publicationPath(target.id), languages, language, editable: p.status === 'DRAFT',
    gaps: content ? snapshotGaps(content, language, base ?? null) : [], quizId: p.quizId }
}

/**
 * The preview of what takers see (Q34b; Q119c, S14): on the left the screens as a Taker meets them (before answering,
 * answering, after), each marked with what a Taker of the language shown will meet; in the middle the screen, drawn by
 * the taker app's own components from the Sponsor's saved data; on the right whom it is shown as (the language, and the
 * result as passed, not passed or a full score), the right answers marked (Takers never see them), where the screen's
 * texts come from with a link to change each, and the gaps a Taker will meet. Nothing is started or counted.
 */
export function PreviewPage({ target }: { target: PreviewTarget }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const gapText = useGapText()
  const [chosen, setChosen] = useState<ContentLanguage | null>(null)
  const [screen, setScreen] = useState<Screen>('page')
  const [outcome, setOutcome] = useState<Outcome>('pass')
  const [markCorrect, setMarkCorrect] = useState(false)
  // F-F3c: the page in the tabs the App has; the preview has no address per tab, so they are buttons.
  const [tab, setTab] = useState<ContentTab>('materials')
  const result = usePreview(target, chosen)
  if (result.state === 'loading') return <PageState kind="loading" />
  if (result.state === 'error') {
    return <PageState kind="error" titleAs="h1" description={tQb('failed')}
      action={<Button variant="outline" onClick={result.retry}>{tQb('retry')}</Button>} />
  }
  if (result.state === 'missing') return <PageState kind="notFound" titleAs="h1" description={t('preview.missing')} />
  const { preview, gaps, language } = result
  const tabs: ContentTabs = {
    current: tab,
    path: (key) => `#${key}`,
    renderLink: (item, { children, ...props }) => (
      <button type="button" {...props} onClick={() => setTab(item.key as ContentTab)}>{children}</button>
    ),
  }
  const survey = preview.view.kind === 'SURVEY'
  const full = preview.view.fullScore
  const pass = preview.view.passScore
  // Only the outcomes this quiz can have: a pass mark of 0 cannot be missed, one above the full score cannot be met.
  const outcomes: Outcome[] = survey ? [] : [
    ...(pass > 0 && pass <= full ? ['pass' as const, 'fail' as const] : []), 'full']
  const shownOutcome = outcomes.includes(outcome) ? outcome : 'full'
  const sources = sourcesOf(screen, target, result.quizId, result.editable)
  return (
    <section className="flex flex-col gap-4" data-testid="preview">
      <PageHeader title={t('preview.title', { name: result.title })}
        description={<span className="flex items-center gap-1.5"><Eye aria-hidden className="size-4" />{t('preview.intro')}</span>}
        actions={<Button asChild variant="outline"><Link to={result.back}>{t('preview.back')}</Link></Button>} />
      {preview.draft && (
        <Alert data-testid="preview-draft"><AlertDescription>{t('preview.draftNote')}</AlertDescription></Alert>
      )}
      {preview.shuffled && (
        <Alert data-testid="preview-shuffled"><AlertDescription>{t('preview.shuffledNote')}</AlertDescription></Alert>
      )}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_18rem] lg:items-start xl:grid-cols-[14rem_minmax(0,1fr)_20rem]">
        <aside className="lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
          <ScreenOutline screen={screen} onScreen={setScreen} gaps={gaps} />
        </aside>
        {/* The taker's phone (and the phone-sized window): 468 pixels wide at most. */}
        <div className="flex justify-center">
          <div className="bg-background w-full max-w-[468px] border p-4 shadow-sm" data-testid="preview-frame"
            data-screen={screen}>
            {screen === 'home' && (
              // Q63: one card a row, as on the app's home; the video's play mark, the video not started.
              <ul className="flex flex-col" aria-label={t('preview.home')}>
                <FeedCardView card={{ ...preview.view, video: preview.video, videoVertical: preview.videoVertical }} href={null} />
              </ul>
            )}
            {screen === 'page' && (
              <article className="flex flex-col gap-3" aria-labelledby="detail-title" data-testid="detail">
                <PublicationContent publication={preview.view} tiers={preview.tiers} titleAs="h2" draft={preview.draft} tabs={tabs} />
                <Button size="lg" className="w-full" disabled data-testid="preview-start">
                  <Play aria-hidden />{t('preview.start')}
                </Button>
              </article>
            )}
            {screen === 'questions' && <QuestionScreen questions={preview.questions} markCorrect={markCorrect} />}
            {screen === 'result' && <ResultScreen preview={preview} outcome={shownOutcome} />}
          </div>
        </div>
        <aside className="bg-card flex flex-col gap-5 rounded-2xl border p-4 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]"
          data-testid="preview-panel">
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">{t('preview.viewAs')}</h2>
            {result.languages.length > 1 && language && (
              <SegmentedControl<ContentLanguage> value={language} onChange={setChosen}
                aria-label={t('translations.choose')} data-testid="preview-language"
                options={result.languages.map((l) => ({ value: l, label: tQb(`languages.${l}`) }))} />
            )}
            {screen === 'result' && outcomes.length > 1 && (
              <SegmentedControl<Outcome> value={shownOutcome} onChange={setOutcome} aria-label={t('preview.outcome')}
                data-testid="preview-outcome"
                options={outcomes.map((o) => ({ value: o, label: t(`preview.outcomes.${o}`) }))} />
            )}
            {!survey && (
              <div className="flex items-center gap-2">
                <Switch id={`${id}-correct`} checked={markCorrect} onCheckedChange={setMarkCorrect}
                  data-testid="preview-mark-correct" />
                <Label htmlFor={`${id}-correct`} className="font-normal">{t('preview.markCorrect')}</Label>
              </div>
            )}
          </div>
          {sources.length > 0 && (
            <section className="flex flex-col gap-2" aria-labelledby={`${id}-sources`} data-testid="preview-sources">
              <h2 id={`${id}-sources`} className="text-sm font-semibold">{t('preview.sources')}</h2>
              <ul className="divide-border flex flex-col divide-y">
                {sources.map((source) => (
                  <li key={source.key} data-testid="preview-source">
                    {/* The whole line goes where it is changed (no loose text links). */}
                    <Link to={source.to} className="hover:bg-accent -mx-2 flex items-center gap-2 rounded-md px-2 py-2 text-sm">
                      <span className="min-w-0 flex-1">{t(`preview.source.${source.key}`)}</span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {result.editable || !source.to.startsWith(PUBLICATIONS_PATH) ? t('preview.edit') : t('preview.see')}
                      </span>
                      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
              {preview.draft && <p className="text-muted-foreground text-xs">{t('preview.fromPublication')}</p>}
            </section>
          )}
          <section className="flex flex-col gap-2" aria-labelledby={`${id}-gaps`} data-testid="preview-gaps"
            data-count={gaps.length}>
            <h2 id={`${id}-gaps`} className="text-sm font-semibold">{t('preview.gaps', { count: gaps.length })}</h2>
            {gaps.length === 0
              ? <p className="text-muted-foreground text-sm">{t('preview.noGaps')}</p>
              : (
                <ul className="divide-border flex flex-col divide-y">
                  {gaps.map((gap, i) => (
                    <li key={i}>
                      <button type="button" data-testid="preview-gap" onClick={() => setScreen(gap.screen)}
                        className="hover:bg-accent -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-2 text-start text-sm">
                        <span className="min-w-0 flex-1">{gapText(gap, language)}</span>
                        <span className="text-muted-foreground shrink-0 text-xs">{t(`preview.${gap.screen}`)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </section>
        </aside>
      </div>
    </section>
  )
}
