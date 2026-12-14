import { ApiError } from '@jabiz/client'
import { Button, PageState, Skeleton, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { brandNameIn, sponsorShown } from '../qb/sponsorShown'
import { BrandMark } from '../qb/Illustrations'
import { useClaimHead } from '../frame/Header'
import { reviewPath } from '../frame/areas'
import { ReviewQuestion, reviewOutcome, reviewedWrong } from '../qb/answer/QuestionReview'
import '../qb/answer/messages'
import { QB } from '../qb/messages'
import { readAttemptResult, readPublication, type AttemptResult } from '../qb/play'
import { problemText } from '../qb/problems'
import { canGoBack, hrefOf, navigate, Redirect, useLocation } from '../qb/router'
import { LazyImage } from '../qb/view/LazyImage'
import { sponsorBackground } from '../qb/avatarColour'

/**
 * The attempts whose review was opened from their result page in this tab: there the way back is the browser's back
 * (the result is the page before); opened first (a link, a reload), it goes to the result instead.
 */
const openedFromResult = new Set<string>()

/** Told by the result page's "See the answers explained", just before it goes to the review. */
export function openReviewFromResult(attemptId: string) {
  openedFromResult.add(attemptId)
}

const resultPath = (attemptId: string) => `/result/${encodeURIComponent(attemptId)}`

function backToResult(attemptId: string) {
  if (openedFromResult.has(attemptId) && canGoBack()) window.history.back()
  else navigate(resultPath(attemptId), { replace: true })
}

/**
 * A finished attempt's answers explained (Q120c, boards ③c ③d ③e, docs/quizbuks/plans/impl/Q120c.md): the first row
 * is the Sponsor and the quiz, then the title and the score; two tabs, every question
 * or only those answered wrong or not at all (one tab when none was), with the counts beside them; each question with
 * every option marked as chosen and correct and the Sponsor's explanation; at the end who wrote the explanations and
 * the way back. It reads the result the result page reads (the same query, so coming from it costs nothing).
 */
export function ReviewPage({ attemptId }: { attemptId: string }) {
  const { t, i18n } = useTranslation(QB)
  // The page's first row is its head (the prototype): no bar of the frame's above it.
  useClaimHead()
  const { search } = useLocation()
  const onlyWrong = new URLSearchParams(search).get('show') === 'wrong'
  const result = useQuery({ queryKey: ['qb', 'attempt-result', attemptId], queryFn: () => readAttemptResult(attemptId) })
  const publicationId = result.data?.publicationId
  const [at] = useState(() => new Date().toISOString())
  const publication = useQuery({ queryKey: ['qb', 'result-publication', publicationId],
    queryFn: () => readPublication({ publicationId: publicationId!, at, country: null }), enabled: !!publicationId,
    retry: false })

  if (result.isPending) return <ReviewLoading />
  if (result.isError) {
    if (result.error instanceof ApiError && result.error.status === 404) {
      return <PageState kind="notFound" titleAs="h1" description={t('notFound')} />
    }
    return <PageState kind="error" description={problemText(result.error)}
      action={<Button variant="outline" onClick={() => void result.refetch()}>{t('retry')}</Button>} />
  }
  const data = result.data
  // A survey has nothing right or wrong, and an attempt not finished has nothing to explain: the result page says so.
  if (data.kind === 'SURVEY' || data.status === 'IN_PROGRESS') return <Redirect to={resultPath(attemptId)} />
  // ㊹f ㉕f: the platform's own quiz reads as the platform's (its mark and name, as ㊹c), not as the account publishing it.
  const official = publication.data?.treeOwnerKind === 'PLATFORM'
  const sponsor = official ? brandNameIn(i18n.language) : sponsorShown(publication.data, i18n.language)
  return (
    // Q126: the official Sponsor's own quizzes have its mark too (their name stays the Sponsor's).
    <ReviewView attempt={data} sponsor={sponsor} avatar={publication.data?.sponsorAvatar ?? null}
      official={official || publication.data?.officialPublisher === true}
      quizName={data.name ?? publication.data?.name ?? null} onlyWrong={onlyWrong} />
  )
}

/** The page once read (apart, so that a test can draw the boards' own data). */
export function ReviewView({ attempt, sponsor, avatar, quizName, onlyWrong, official = false }: {
  attempt: AttemptResult
  sponsor: string | null
  avatar: string | null
  /** The platform's own quiz (㊹f ㉕f): the brand's square mark in place of the Sponsor's picture. */
  official?: boolean
  quizName: string | null
  onlyWrong: boolean
}) {
  const { t } = useTranslation(QB)
  const byNo = new Map(attempt.questions.map((q) => [q.no, q]))
  const rows = attempt.result.map((result, index) => ({ result, index, outcome: reviewOutcome(result, byNo.get(result.no)) }))
  const right = rows.filter((row) => row.outcome.kind === 'right').length
  const none = rows.filter((row) => row.outcome.kind === 'none').length
  const wrong = rows.length - right - none
  const wrongOrNone = rows.filter((row) => reviewedWrong(row.outcome))
  // The second tab only when there is something in it (all right: one tab, ㉕f).
  const showWrong = onlyWrong && wrongOrNone.length > 0
  const shown = showWrong ? wrongOrNone : rows
  const counts = [
    right > 0 && t('review.counts.right', { count: right }),
    wrong > 0 && t('review.counts.wrong', { count: wrong }),
    none > 0 && t('review.counts.none', { count: none }),
  ].filter(Boolean).join(t('review.counts.separator'))
  // ㊹f ㉕f: all right says so ("5 题全对") instead of a count of one kind.
  const allRight = rows.length > 0 && right === rows.length
  const explained = attempt.result.some((r) => !!r.explanation)
  const pick = (wrongTab: boolean) => navigate(reviewPath(attempt.attemptId, wrongTab), { replace: true })
  const tab = (label: string, on: boolean, wrongTab: boolean, testId: string) => (
    <button type="button" role="tab" aria-selected={on} onClick={() => pick(wrongTab)} data-testid={testId}
      className={cn('focus-visible:ring-ring h-[34px] shrink-0 rounded-full border px-3.5 text-sm font-bold outline-none focus-visible:ring-2',
        on ? 'border-foreground bg-foreground text-background' : 'border-input bg-background text-foreground')}>
      {label}
    </button>
  )
  return (
    <section className="-mx-4 -mt-4 flex flex-col" aria-labelledby="review-title" data-testid="review">
      {/* No ‹ in the first row (the requester's decision of 12-03, prototype v209): back is the gesture, or the
          button at the end. */}
      <div className="flex flex-col gap-1.5 px-3.5 pt-2.5 pb-3" data-testid="review-head">
        <div className="flex items-center gap-1">
          {official
            ? <BrandMark className="mr-1 size-13 shrink-0 overflow-hidden rounded-(--x-lead-mark-radius)" />
            : sponsor && <SponsorAvatar avatar={avatar} name={sponsor} />}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {sponsor && <span className="truncate text-[19px] leading-6 font-extrabold" data-testid="review-sponsor-name">{sponsor}</span>}
            {quizName && <span className="text-muted-foreground truncate text-sm" data-testid="review-quiz-name">{quizName}</span>}
          </div>
        </div>
        <div className="flex items-baseline gap-2">
          <h1 id="review-title" data-slot="page-title" tabIndex={-1}
            className="text-[21px] leading-7 font-extrabold outline-none">{t('review.title')}</h1>
          <span className="text-muted-foreground text-sm" data-testid="review-score">
            {t('review.score', { score: attempt.score ?? 0, full: attempt.fullScore ?? 0,
              verdict: attempt.passed ? t('review.passed') : t('review.failed') })}
          </span>
        </div>
      </div>
      <div className="border-border mx-3.5 flex items-center gap-2 border-b pb-3">
        <div role="tablist" aria-label={t('review.tabs.label')} className="flex gap-2">
          {tab(t('review.tabs.all', { count: rows.length }), !showWrong, false, 'review-tab-all')}
          {wrongOrNone.length > 0
            && tab(t('review.tabs.wrong', { count: wrongOrNone.length }), showWrong, true, 'review-tab-wrong')}
        </div>
        <span className="text-muted-foreground ml-auto text-[13px]" data-testid="review-counts">
          {allRight ? <span data-testid="review-all-right">{t('review.counts.allRight', { count: rows.length })}</span> : counts}
        </span>
      </div>
      <ol className="flex flex-col" data-testid="review-questions">
        {shown.map(({ result, index }) => (
          <ReviewQuestion key={result.no} result={result} question={byNo.get(result.no)} index={index} />
        ))}
      </ol>
      <div className="flex flex-col gap-2.5 px-3.5 pt-[18px] pb-7">
        {sponsor && explained && (
          <span className="text-muted-foreground text-center text-[13px]" data-testid="review-author">
            {t('review.author', { sponsor })}
          </span>
        )}
        {/* Back to the result (the browser's back when that is the page before). */}
        <a href={hrefOf(resultPath(attempt.attemptId))} data-testid="review-to-result"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            backToResult(attempt.attemptId)
          }}
          className="bg-foreground text-background focus-visible:ring-ring flex h-12 items-center justify-center rounded-full text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-offset-2">
          {t('review.back')}
        </a>
      </div>
    </section>
  )
}

/** The Sponsor's picture at the head's size (52 px), else the first letter of their name. */
function SponsorAvatar({ avatar, name }: { avatar: string | null; name: string }) {
  const box = 'mr-1 size-13 shrink-0 rounded-full'
  return avatar
    ? <LazyImage fileId={avatar} variant="w128" alt="" className={box} />
    : <span aria-hidden
      data-testid="sponsor-initial" className={cn(box, sponsorBackground(name), 'text-qb-avatar-foreground flex items-center justify-center text-xl font-bold')}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
}

/** Grey placeholders in the page's shape while it is read (the prototype's ⑦c). */
function ReviewLoading() {
  const { t } = useTranslation(QB)
  return (
    <section className="-mx-4 -mt-4 flex flex-col gap-4 px-3.5 pt-3" aria-busy="true" aria-label={t('review.loading')}
      data-testid="review-loading">
      <div className="flex items-center gap-3">
        <Skeleton className="size-13 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
      <Skeleton className="h-6 w-1/3" />
      <div className="flex gap-2"><Skeleton className="h-[34px] w-20 rounded-full" /><Skeleton className="h-[34px] w-28 rounded-full" /></div>
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-2 pt-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-5 w-4/5" />
          {[0, 1, 2, 3].map((j) => <Skeleton key={j} className="h-[50px] w-full" />)}
        </div>
      ))}
    </section>
  )
}
