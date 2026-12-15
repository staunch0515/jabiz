import { ApiError } from '@jabiz/client'
import { Button, ConfirmDialog, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useClaimHead } from '../frame/Header'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { clockOffset } from '../play/countdown'
import { markAutoSubmitted, storedStart, storeResult, storeStart, takeHandedOver, type Started } from '../play/storage'
import { useLeaveGuard } from '../play/leaveGuard'
import { Player, PlayPlaceholder, refusedWith, type AnswerFlow, type PlayHead } from '../qb/answer/Player'
import { CODE } from '../qb/ids'
import { QB } from '../qb/messages'
import { readAttemptResult, readPublication, saveAttempt, startAttempt, submitAttempt } from '../qb/play'
import { Link, Redirect } from '../qb/router'
import { sponsorShown } from '../qb/sponsorShown'
import { playProblemText, retryWhenBusy } from '../play/busy'

export { letter, SUBMIT_GRACE_MS } from '../qb/answer/Player'

/** The Taker's answering (F-S4c: the player is shared with the Sponsor app's challenges). */
const TAKER_FLOW: AnswerFlow = {
  save: saveAttempt,
  submit: submitAttempt,
  resultPath: (attemptId) => `/result/${attemptId}`,
  onSubmitted: storeResult,
  onAutoSubmitted: markAutoSubmitted,
}

/** Where the play page goes instead of playing: the attempt's result, or nothing (it plays). */
type Resolved = { started: Started } | { result: string } | { expired: string }

/**
 * The attempt to play: handed over by the page that started it, else continued from the server (`QB_ATTEMPT_START`
 * returns the attempt in progress with its answers and current question: a reload resumes it). The publication comes
 * from this tab's copy of the start, else from the attempt's result (its state). A finished attempt goes to its result.
 */
async function resolve(attemptId: string, onBusy: (busy: boolean) => void, signal?: AbortSignal):
  Promise<Resolved> {
  const handed = takeHandedOver(attemptId)
  if (handed) return { started: handed }
  let publicationId = storedStart(attemptId)?.publicationId
  if (!publicationId) {
    const record = await readAttemptResult(attemptId)
    if (record.status !== 'IN_PROGRESS') return { result: attemptId }
    publicationId = record.publicationId
  }
  try {
    // A hot quiz may answer busy (its queue is full): try again with the same key (play/busy.ts).
    const key = crypto.randomUUID()
    const from = publicationId
    const output = await retryWhenBusy(() => startAttempt(from, key), { onBusy, signal })
    storeStart(output)
    return { started: { output, offset: clockOffset(output.serverTime) } }
  } catch (error) {
    if (refusedWith(error, CODE.attemptAlreadyTaken)) return { result: attemptId }
    if (refusedWith(error, CODE.attemptExpired)) return { expired: attemptId }
    throw error
  }
}

/**
 * One question per page (U-30 – U-32, U-41; docs/quizbuks/plans/QP-pages.md): the progress, the countdown by the
 * server's clock, the options as check boxes (the start never says which questions have several correct options, so
 * any number may be chosen; a survey's single choice as radio buttons), previous and next; answers saved as they change, the current question on every move.
 * Submitting asks first; when the time runs out the answers are submitted without asking.
 */
export function PlayPage({ attemptId }: { attemptId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [busy, setBusy] = useState(false)
  // Board ⑧: the page draws its own first row; the frame's head stands back.
  useClaimHead()
  const resolved = useQuery({ queryKey: ['qb', 'play', attemptId], queryFn: ({ signal }) => resolve(attemptId, setBusy, signal),
    staleTime: Infinity, gcTime: 0 })
  if (resolved.isPending) {
    return <PlayPlaceholder note={busy ? t('play.busy') : undefined} data-testid="play-loading" />
  }
  if (resolved.isError) {
    if (resolved.error instanceof ApiError && resolved.error.status === 404) {
      return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')}
        action={<Button asChild variant="outline"><Link to="/history">{t('nav.history')}</Link></Button>} />
    }
    return <PageState kind="error" description={playProblemText(resolved.error)}
      action={<Button variant="outline" onClick={() => void resolved.refetch()}>{tQb('retry')}</Button>} />
  }
  const data = resolved.data
  if ('result' in data) return <Redirect to={`/result/${data.result}`} />
  if ('expired' in data) {
    return (
      <PageState kind="warning" titleAs="h1" title={t('play.expiredTitle')} description={t('play.expired')}
        data-testid="play-expired"
        action={<Button asChild><Link to={`/result/${data.expired}`}>{t('play.toResult')}</Link></Button>} />
    )
  }
  return <Playing key={attemptId} started={data.started} />
}

/**
 * The attempt being answered, with board ⑧'s first row (the sponsor and the quiz's title, read from the publication
 * as the result page reads it: the start's output has neither) and the question before leaving by the back gesture.
 */
function Playing({ started }: { started: Started }) {
  const { t, i18n } = useTranslation(APP)
  const publicationId = started.output.publicationId
  const [at] = useState(() => new Date().toISOString())
  const publication = useQuery({ queryKey: ['qb', 'play-publication', publicationId],
    queryFn: () => readPublication({ publicationId, at, country: null }), staleTime: Infinity, retry: false })
  const head: PlayHead = publication.isPending ? 'loading' : publication.data
    // T3: the company (or, for the platform's own quizzes, the brand), as on every other page; never the contact person.
    ? { sponsorName: sponsorShown(publication.data, i18n.language) ?? '',
      sponsorAvatar: publication.data.treeOwnerKind === 'PLATFORM' ? null : publication.data.sponsorAvatar ?? null,
      // Q126: the platform's mark, as the quiz's page and its result page head it (never a letter).
      official: publication.data.treeOwnerKind === 'PLATFORM' || publication.data.officialPublisher === true,
      title: publication.data.name }
    : null
  const [leaving, setLeaving] = useState(false)
  const guard = useLeaveGuard(() => setLeaving(true))
  const flow = useMemo<AnswerFlow>(() => ({ ...TAKER_FLOW, beforeLeave: guard.release }), [guard.release])
  return (
    <>
      <Player started={started} flow={flow} head={head} />
      {/* Q114 D8: leaving first says what it means (the time runs on; the answers chosen are submitted when it is up). */}
      <ConfirmDialog open={leaving} onOpenChange={(open) => {
        setLeaving(open)
        if (!open) guard.stay()
      }} title={t('frame.leave.title')} description={t('frame.leave.text')} cancelLabel={t('frame.leave.stay')}
        confirmLabel={t('frame.leave.leave')} onConfirm={guard.leave} />
    </>
  )
}

