import { ApiError } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  notify,
  PageState,
  Skeleton,
  Textarea,
  cn,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { Banknote, Check, ChevronRight, CircleCheck, Copy, ExternalLink, Gift, Hourglass, ListChecks, Minus, Share,
  Ticket, Trophy } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sponsorShown } from '../qb/sponsorShown'
import { reviewPath } from '../frame/areas'
import { TopBar, useHideNav } from '../frame/Header'
import { mapPath } from '../maps/paths'
import { brandName } from '../become/messages'
import { ResultInstallOffer } from '../install'
import { APP } from '../messages'
import { PassButton } from '../pass/PassDialog'
import { autoSubmitted, storedResult, storedStart } from '../play/storage'
import { referralLink } from '../referral/api'
import { LinkCard, useReferralReward } from '../referral/ReferralPanel'
import { SurveyRow } from '../qb/answer/QuestionReview'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { confirmCashReward, confirmDigitalPrize, disputeCashReward, disputeDigitalPrize, NO_LIGHTING, openDigitalPrize,
  readAttemptResult, readPublication, type AttemptResult, type CashView, type DigitalView, type PublicationView,
  type QuestionResult, type RedeemView, type RewardStatus, type StartOutput, type SubmitOutput } from '../qb/play'
import { problemText } from '../qb/problems'
import { hrefOf, Link, Redirect } from '../qb/router'
import { SoundOnce } from '../qb/SoundSettings'
import { playSound, type SoundCue } from '../qb/sound'
import { formatWhen } from '../qb/when'
import { SCAN_PATH } from '../scan/path'
import { LitGains } from './result/LitGains'
import { becomeSponsorQuery, gateOfParam, readBecomeSponsor } from '../become/api'
import { BECOME_SPONSOR_PATH } from '../become/paths'
import '../become/messages'
import { daysLeft, durationSec, monthDay, pointsShort, shownCorrectCount } from './result/model'
import { useStartAttempt } from '../play/useStartAttempt'
import { prizeNamed } from '../qb/view/prize'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { SponsorMore } from './result/SponsorMore'
import { resultPublication } from './resultPublication'
import { openReviewFromResult } from './ReviewPage'
import { OUTLINE_PILL } from '../share/site/style'
import { QB_OUTLINE_ON_NOTE } from '../qb/outline'

/** How often the page asks again while the server finishes an attempt whose time ran out. */
export const FINISHING_POLL_MS = 5_000
/** How often a prize claim waiting for the sponsor is read again. */
const CLAIM_POLL_MS = 4_000

/**
 * The submission's own answer, with this tab's copy of the start, as a result: what the page shows when the server's
 * result cannot be read right after finishing (a phone's connection dropped, a busy quiz).
 */
function fromSubmission(submitted: SubmitOutput, start: StartOutput | null): AttemptResult {
  return { attemptId: submitted.attemptId, publicationId: start?.publicationId ?? '', name: null,
    status: submitted.status, kind: submitted.kind, deadline: null, serverTime: '', score: submitted.score,
    fullScore: submitted.fullScore, passScore: submitted.kind === 'SURVEY' ? null : submitted.passScore,
    passed: submitted.passed, reward: submitted.reward, rewardStatus: submitted.rewardStatus,
    questions: start?.questions ?? [], result: submitted.questions,
    rewardMethod: submitted.rewardStatus === 'CASH' ? 'SPONSOR_CASH'
      : submitted.rewardStatus === 'REDEEM' ? 'OFFLINE_REDEEM'
        : submitted.rewardStatus === 'DIGITAL' ? 'DIGITAL_PRIZE' : 'PLATFORM', cash: null, redeem: null, digital: null,
    startedAt: null, submittedAt: null, lighting: NO_LIGHTING, rightCount: submitted.rightCount ?? null,
    retakeable: submitted.retakeable === true, retakeOpen: submitted.retakeOpen === true }
}

/** A finished attempt as the page shows it, from the server's result. */
export interface Outcome {
  status: string
  score: number
  fullScore: number
  passScore: number | null
  passed: boolean
  reward: unknown
  rewardStatus: RewardStatus
  /** The server's notice of a pending reward, in the caller's language (the submission's answer, this tab only). */
  message: string | null
  questions: QuestionResult[]
  /** Q22: the cash reward's or the prize's record, once the server has it. */
  cash: CashView | null
  redeem: RedeemView | null
  /** Q33: the digital prize's record, once the server has it. */
  digital: DigitalView | null
}

/** The content as a web address to open, when it is one (http or https only, as the materials' links); else null. */
export function prizeLink(content: string): string | null {
  const text = content.trim()
  if (!/^https?:\/\/\S+$/i.test(text)) return null
  try {
    new URL(text)
    return text
  } catch {
    return null
  }
}

/** The taker says what is wrong with the cash reward (Q22); an administrator decides. */
function DisputeDialog({ cash, onDone }: { cash: CashView; onDone: () => void }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [note, setNote] = useState('')
  const dispute = useMutation({
    mutationFn: () => disputeCashReward(cash.cashRewardId, note),
    onSuccess: () => {
      notify.success(t('cash.disputed'))
      onDone()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => {
      if (!open && !dispute.isPending) onDone()
    }}>
      <DialogContent data-testid="cash-dispute-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (note.trim() && !dispute.isPending) dispute.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{t('cash.disputeTitle', { code: cash.code })}</DialogTitle>
            <DialogDescription>{t('cash.disputeText')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-note`}>{t('cash.disputeNote')}</Label>
            <Textarea id={`${id}-note`} value={note} rows={3} maxLength={500} required data-testid="cash-dispute-note"
              onChange={(event) => setNote(event.target.value)} />
          </div>
          {dispute.isError && <p className="text-destructive text-sm" role="alert">{problemText(dispute.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={dispute.isPending} onClick={onDone}>{t('cash.cancel')}</Button>
            <Button type="submit" variant="destructive" disabled={dispute.isPending || !note.trim()}
              aria-busy={dispute.isPending || undefined} data-testid="cash-dispute-send">
              {t('cash.disputeSend')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Q114 C8: a reward's line with its time in the body's colour and bold (the rest in the box's colour), so the date
 * stands out from the words around it. A line without the time is as it is.
 */
function WithTime({ text, time }: { text: string; time: string }) {
  const at = time ? text.indexOf(time) : -1
  if (at < 0) return <span>{text}</span>
  return (
    <span>
      {text.slice(0, at)}
      <b className="text-foreground font-bold" data-testid="reward-time">{time}</b>
      {text.slice(at + time.length)}
    </span>
  )
}

/** Q114 C8: the code to show, in the body's colour and bold. */
const CODE = 'bg-muted text-foreground rounded-full px-3 py-0.5 font-mono text-base font-bold'

/** Q114 C8: what to do next, in grey under the rest. */
const HINT = 'text-muted-foreground text-xs'

/**
 * A reward the sponsor pays in cash (Q22): the code to show, where it stands, and the taker's confirm or report once
 * the sponsor marked it paid (or before, when they say nothing is coming).
 */
/** ③ (taker canvas v250): what the Sponsor wrote when marking the cash paid or sending the prize, under its status. */
function SponsorNote({ note }: { note: string | null | undefined }) {
  const { t } = useTranslation(APP)
  if (!note) return null
  return (
    <span className="text-muted-foreground text-[13px] leading-normal whitespace-pre-line break-words"
      data-testid="reward-sponsor-note">{t('result.sponsorNote', { note })}</span>
  )
}

export function CashReward({ cash, attemptId, outcome }: { cash: CashView | null; attemptId: string; outcome: Outcome }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [disputing, setDisputing] = useState(false)
  const confirm = useMutation({
    mutationFn: () => confirmCashReward(cash!.cashRewardId),
    onSuccess: async () => {
      notify.success(t('cash.confirmed'))
      playSound('reward')
      await queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
      await queryClient.invalidateQueries({ queryKey: ['qb', 'cash-rewards'] })
    },
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
    void queryClient.invalidateQueries({ queryKey: ['qb', 'cash-rewards'] })
  }
  const status = cash?.status ?? 'DUE'
  const variant = status === 'CONFIRMED' ? 'success' : status === 'OVERDUE' || status === 'DISPUTED' ? 'warning' : 'default'
  // ⑯d (v226): the Sponsor pays outside the app, so the taker confirms as soon as they have it.
  const canConfirm = status === 'DUE' || status === 'MARKED_PAID' || status === 'OVERDUE'
  const canDispute = status === 'DUE' || status === 'MARKED_PAID' || status === 'OVERDUE'
  return (
    <Alert variant={variant} data-testid="result-reward" data-status="CASH" data-cash-status={status}>
      <Banknote aria-hidden />
      <AlertTitle>{t('result.cashTitle', { amount: formatKudos(outcome.reward) })}</AlertTitle>
      <AlertDescription className="text-current flex flex-col gap-2">
        <WithTime time={cash?.confirmBy ? formatWhen(cash.confirmBy) : ''}
          text={t(`cash.status.${status}`, { sponsor: cash?.sponsorCompany ?? t('cash.theSponsor'),
            time: cash?.confirmBy ? formatWhen(cash.confirmBy) : '' })} />
        <SponsorNote note={cash?.sponsorNote} />
        {cash && (
          <span className="flex items-center gap-2">
            <span>{t('cash.code')}</span>
            <span className={CODE} data-testid="cash-code">
              {cash.code}
            </span>
          </span>
        )}
        {outcome.message && !cash && <span>{outcome.message}</span>}
        {cash && (canConfirm || canDispute) && (
          <span className="flex flex-wrap gap-2">
            {canConfirm && (
              <Button size="sm" disabled={confirm.isPending} aria-busy={confirm.isPending || undefined}
                data-testid="cash-confirm" onClick={() => confirm.mutate()}>
                <CircleCheck aria-hidden />
                {t('cash.confirm')}
              </Button>
            )}
            {canDispute && (
              <Button size="sm" variant="outline" data-testid="cash-dispute" onClick={() => setDisputing(true)}>
                {t('cash.dispute')}
              </Button>
            )}
          </span>
        )}
        {confirm.isError && <span className="text-destructive" role="alert">{problemText(confirm.error)}</span>}
        {disputing && cash && <DisputeDialog cash={cash} onDone={() => {
          setDisputing(false)
          refresh()
        }} />}
      </AlertDescription>
    </Alert>
  )
}

/**
 * A prize to collect at the sponsor's place (Q22): what it is, until when, and the code; collected by scanning the
 * sponsor's code (Q22b), or claimed by their printed one and waiting for them (the page asks again while it waits).
 */
export function Redemption({ redeem, outcome }: { redeem: RedeemView | null; outcome: Outcome }) {
  const { t } = useTranslation(APP)
  const status = redeem?.status ?? 'DUE'
  const time = formatWhen(status === 'CLAIMED' ? redeem?.confirmBy ?? '' : status === 'REDEEMED'
    ? redeem?.redeemedAt ?? '' : redeem?.expiresAt ?? '')
  const variant = status === 'REDEEMED' ? 'success' : status === 'EXPIRED' || status === 'VOID' ? 'default'
    : status === 'CLAIMED' ? 'warning' : 'success'
  return (
    <Alert variant={variant} data-testid="result-reward" data-status="REDEEM" data-redeem-status={status}>
      <Gift aria-hidden />
      <AlertTitle>{t('redeem.title', { amount: formatKudos(outcome.reward) })}</AlertTitle>
      <AlertDescription className="text-current flex flex-col gap-1">
        <WithTime time={time} text={t(`redeem.status.${status}`, { sponsor: redeem?.sponsorCompany ?? t('cash.theSponsor'), time })} />
        {redeem?.description && <span className="text-foreground whitespace-pre-line font-medium" data-testid="redeem-prize">{redeem.description}</span>}
        {redeem && (status === 'DUE' || status === 'CLAIMED') && (
          <span className="flex items-center gap-2">
            <span>{t('cash.code')}</span>
            <span className={CODE} data-testid="redeem-code">
              {redeem.code}
            </span>
          </span>
        )}
        {status === 'DUE' && <span className={HINT} data-testid="redeem-hint">{t('redeem.scanHint')}</span>}
        {/* Q89c: or the other way round, the counter scans the taker's pass. */}
        {redeem && status !== 'EXPIRED' && status !== 'VOID' && (
          <PassButton redemptionId={redeem.redemptionId} collected={status === 'REDEEMED'} />
        )}
        {outcome.message && !redeem && <span>{outcome.message}</span>}
      </AlertDescription>
    </Alert>
  )
}

/** The winner says what is wrong with the digital prize (Q33): nothing came, the code does not work; an administrator decides. */
function DigitalDisputeDialog({ digital, onDone }: { digital: DigitalView; onDone: () => void }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [note, setNote] = useState('')
  const dispute = useMutation({
    mutationFn: () => disputeDigitalPrize(digital.digitalPrizeId, note),
    onSuccess: () => {
      notify.success(t('digital.disputed'))
      onDone()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => {
      if (!open && !dispute.isPending) onDone()
    }}>
      <DialogContent data-testid="digital-dispute-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (note.trim() && !dispute.isPending) dispute.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{t('digital.disputeTitle')}</DialogTitle>
            <DialogDescription>{t('digital.disputeText')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-note`}>{t('digital.disputeNote')}</Label>
            <Textarea id={`${id}-note`} value={note} rows={3} maxLength={500} required data-testid="digital-dispute-note"
              onChange={(event) => setNote(event.target.value)} />
          </div>
          {dispute.isError && <p className="text-destructive text-sm" role="alert">{problemText(dispute.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={dispute.isPending} onClick={onDone}>{t('cash.cancel')}</Button>
            <Button type="submit" variant="destructive" disabled={dispute.isPending || !note.trim()}
              aria-busy={dispute.isPending || undefined} data-testid="digital-dispute-send">
              {t('digital.disputeSend')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * A digital prize (Q33): what it is and where it stands, and once it is delivered the winner's "Show prize". The
 * content is read only then (`QB_DIGITAL_PRIZE_OPEN`, which records the opening; D-Q33-3), never with the result,
 * and lives in this component alone: shown for the rest of the page's life, never kept in storage. While delivered
 * the winner confirms it works or reports a problem; while due or overdue they can only report.
 */
export function DigitalPrize({ digital, attemptId, outcome }: { digital: DigitalView | null; attemptId: string;
  outcome: Outcome }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [disputing, setDisputing] = useState(false)
  const [content, setContent] = useState<string | null>(null)
  const open = useMutation({
    mutationFn: () => openDigitalPrize(digital!.digitalPrizeId),
    onSuccess: (opened) => setContent(opened.prizeContent),
  })
  const confirm = useMutation({
    mutationFn: () => confirmDigitalPrize(digital!.digitalPrizeId),
    onSuccess: async () => {
      notify.success(t('digital.confirmed'))
      playSound('reward')
      await queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
    },
  })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
  // The clipboard is denied in some browsers and insecure contexts: the content stays on screen to copy by hand.
  const copy = async () => {
    if (content === null) return
    try {
      await navigator.clipboard.writeText(content)
      notify.success(t('digital.copied'))
    } catch {
      notify.error(t('digital.copyFailed'))
    }
  }
  const status = digital?.status ?? null
  const variant = status === 'CONFIRMED' || status === 'DELIVERED' ? 'success'
    : status === 'OVERDUE' || status === 'DISPUTED' ? 'warning' : 'default'
  const canShow = status === 'DELIVERED' || status === 'CONFIRMED' || status === 'DISPUTED'
  const canConfirm = status === 'DELIVERED'
  const canDispute = status === 'DUE' || status === 'DELIVERED' || status === 'OVERDUE'
  const link = content === null ? null : prizeLink(content)
  // Q123e: the prize's name first ("奖品名 / 电子奖品 · 值 N 学分"), as the redeem card has it.
  const name = prizeNamed(digital?.prizeName, digital?.description)
  return (
    <Alert variant={variant} data-testid="result-reward" data-status="DIGITAL" data-digital-status={status ?? ''}>
      <Ticket aria-hidden />
      <AlertTitle>
        {name
          ? <span className="block truncate" data-testid="reward-name">{name}</span>
          : t('digital.title', { amount: formatKudos(outcome.reward) })}
      </AlertTitle>
      <AlertDescription className="text-current flex flex-col gap-2">
        {name && <span data-testid="reward-line">{t('result.digitalLine', { amount: formatKudos(outcome.reward) })}</span>}
        {digital?.description && (
          <span className="text-foreground whitespace-pre-line font-medium" data-testid="digital-prize">{digital.description}</span>
        )}
        {digital && status && (
          <WithTime time={formatWhen(status === 'CONFIRMED' ? digital.confirmedAt ?? '' : digital.sendBy ?? '')}
            text={t(`digital.status.${status}`, { sponsor: digital.sponsorCompany ?? t('cash.theSponsor'),
              time: formatWhen(status === 'CONFIRMED' ? digital.confirmedAt ?? '' : digital.sendBy ?? '') })} />
        )}
        <SponsorNote note={digital?.sponsorNote} />
        {digital?.hint && content === null && canShow && (
          <span className={HINT} data-testid="digital-hint">{t('digital.hint', { hint: digital.hint })}</span>
        )}
        {digital && canShow && content === null && (
          <span className="flex flex-wrap gap-2">
            <Button size="sm" disabled={open.isPending} aria-busy={open.isPending || undefined} data-testid="digital-show"
              onClick={() => open.mutate()}>
              <Ticket aria-hidden />
              {t('digital.show')}
            </Button>
          </span>
        )}
        {open.isError && <span className="text-destructive" role="alert">{problemText(open.error)}</span>}
        {content !== null && (
          <span className="flex flex-col gap-2">
            <span className={HINT}>{t('digital.shown')}</span>
            <span className="rounded-full bg-muted px-3 py-1 font-mono text-base font-semibold break-all select-all"
              data-testid="digital-content">
              {content}
            </span>
            <span className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" data-testid="digital-copy" onClick={() => void copy()}>
                <Copy aria-hidden />
                {t('digital.copy')}
              </Button>
              {link && (
                <Button asChild size="sm" variant="outline">
                  <a href={link} target="_blank" rel="noopener noreferrer" data-testid="digital-link">
                    <ExternalLink aria-hidden />
                    {t('digital.openLink')}
                  </a>
                </Button>
              )}
            </span>
          </span>
        )}
        {outcome.message && !digital && <span>{outcome.message}</span>}
        {digital && (canConfirm || canDispute) && (
          <span className="flex flex-wrap gap-2">
            {canConfirm && (
              <Button size="sm" disabled={confirm.isPending} aria-busy={confirm.isPending || undefined}
                data-testid="digital-confirm" onClick={() => confirm.mutate()}>
                <CircleCheck aria-hidden />
                {t('digital.confirm')}
              </Button>
            )}
            {canDispute && (
              <Button size="sm" variant="outline" data-testid="digital-dispute" onClick={() => setDisputing(true)}>
                {t('digital.dispute')}
              </Button>
            )}
          </span>
        )}
        {confirm.isError && <span className="text-destructive" role="alert">{problemText(confirm.error)}</span>}
        {disputing && digital && <DigitalDisputeDialog digital={digital} onDone={() => {
          setDisputing(false)
          refresh()
        }} />}
      </AlertDescription>
    </Alert>
  )
}

/** ③'s outline buttons on the gold card (显示奖品, 复制, 反馈问题): white in the light appearance, as v253 draws them, no fill in the dark. */
const ON_CARD = cn(QB_OUTLINE_ON_NOTE, 'rounded-full font-bold')

/**
 * The content once shown, as board ③ (v253) writes it, inline in the card: a single word is a code (「兑换码
 * YL-8K2Q-4M7P」), a web address a link to tap (in place of the old 「打开链接」), anything else the text as the Sponsor
 * wrote it; a small outline 「复制」 at the right of the line. The clipboard is refused in some browsers: the text stays
 * selectable to copy by hand.
 */
function DigitalContent({ content }: { content: string }) {
  const { t } = useTranslation(APP)
  const link = prizeLink(content)
  const text = content.trim()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      notify.success(t('digital.copied'))
    } catch {
      notify.error(t('digital.copyFailed'))
    }
  }
  const shown = link ? (
    <a href={link} target="_blank" rel="noopener noreferrer" className="font-bold break-all underline-offset-2"
      data-testid="digital-content">
      <span data-testid="digital-link">{link}</span>
    </a>
  ) : /^\S{1,80}$/.test(text) ? (
    <span data-testid="digital-content">{t('digital.codeLabel')} <b className="break-all select-all">{text}</b></span>
  ) : (
    <span className="font-bold whitespace-pre-line break-words" data-testid="digital-content">{text}</span>
  )
  return (
    <span className="flex items-center gap-3">
      <span className="min-w-0 flex-1">{shown}</span>
      <Button variant="outline" className={cn(ON_CARD, 'h-7 shrink-0 px-3 text-[13px]')} data-testid="digital-copy"
        onClick={() => void copy()}>
        {t('digital.copy')}
      </Button>
    </span>
  )
}

/**
 * A digital prize as board ③ (taker canvas v253) draws it: its name and "电子奖品 · 值 N", where it stands on the right;
 * once it came, an outline 「显示奖品」 where the content goes, the content after the tap, and the Sponsor's note; what
 * the pass lit; one black 「确认收到」 and the outlined 「反馈问题」 under it. The content is read only when the winner asks
 * (`QB_DIGITAL_PRIZE_OPEN` records the opening, D-Q33-3) and lives in this component alone.
 */
function DigitalCard({ digital, outcome, attemptId, lit }: { digital: DigitalView | null; outcome: Outcome
  attemptId: string; lit: ReactNode }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [disputing, setDisputing] = useState(false)
  const [content, setContent] = useState<string | null>(null)
  const status = digital?.status ?? 'DUE'
  const open = useMutation({
    mutationFn: () => openDigitalPrize(digital!.digitalPrizeId),
    onSuccess: (opened) => setContent(opened.prizeContent),
  })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
  const confirm = useMutation({
    mutationFn: () => confirmDigitalPrize(digital!.digitalPrizeId),
    onSuccess: async () => {
      notify.success(t('digital.confirmed'))
      playSound('reward')
      await queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', attemptId] })
    },
  })
  const came = status === 'DELIVERED' || status === 'CONFIRMED' || status === 'DISPUTED'
  const canDispute = status === 'DUE' || status === 'DELIVERED' || status === 'OVERDUE'
  const name = prizeNamed(digital?.prizeName, digital?.description)
  // The optional how-to-use text (2026-12-16; prototype review of #1129): shown where the winner opens the code when
  // the Sponsor wrote one, nothing at all when not; not repeated when it is all the name is made of.
  const howToUse = digital?.description?.trim() || null
  const time = formatWhen(status === 'CONFIRMED' ? digital?.confirmedAt ?? '' : digital?.sendBy ?? '')
  return (
    <div className={CARD} data-testid="result-reward" data-status="DIGITAL" data-digital-status={digital ? status : ''}>
      <div className="flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {name && <span className="truncate text-base font-bold" data-testid="reward-name">{name}</span>}
          <span className="text-qb-reward-foreground text-[13px]" data-testid="reward-line">
            {t('result.digitalLine', { amount: formatKudos(outcome.reward) })}
          </span>
        </span>
        {digital && (
          <span className="text-qb-reward-foreground shrink-0 text-sm font-semibold" data-testid="reward-state">
            {t(`result.digitalState.${status}`)}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm leading-normal">
        {howToUse && howToUse !== name && (
          <span className="text-foreground whitespace-pre-line" data-testid="digital-prize">{howToUse}</span>
        )}
        {digital && came && (content !== null ? <DigitalContent content={content} /> : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button variant="outline" className={cn(ON_CARD, 'h-9 px-4 text-sm')} disabled={open.isPending}
              aria-busy={open.isPending || undefined} data-testid="digital-show" onClick={() => open.mutate()}>
              {t('digital.show')}
            </Button>
            {digital.hint && <span className={HINT} data-testid="digital-hint">{t('digital.hint', { hint: digital.hint })}</span>}
          </span>
        ))}
        {open.isError && <span className="text-destructive" role="alert">{problemText(open.error)}</span>}
        {digital && !(came && status === 'DELIVERED') && (
          <span data-testid="reward-how">{t(`digital.status.${status}`, { sponsor: digital.sponsorCompany
            ?? t('cash.theSponsor'), time })}</span>
        )}
        {!digital && outcome.message && <span>{outcome.message}</span>}
        <SponsorNote note={digital?.sponsorNote} />
      </div>
      {lit}
      {digital && status === 'DELIVERED' && (
        <Button className="bg-foreground text-background hover:bg-foreground/90 h-10 w-full rounded-full text-[15px] font-bold"
          disabled={confirm.isPending} aria-busy={confirm.isPending || undefined} data-testid="digital-confirm"
          onClick={() => confirm.mutate()}>
          {t('digital.confirmReceived')}
        </Button>
      )}
      {confirm.isError && <span className="text-destructive text-sm" role="alert">{problemText(confirm.error)}</span>}
      {digital && canDispute && (
        <Button variant="outline" className={cn(ON_CARD, 'h-10 w-full text-[15px]')} data-testid="digital-dispute"
          onClick={() => setDisputing(true)}>
          {t('digital.dispute')}
        </Button>
      )}
      {disputing && digital && <DigitalDisputeDialog digital={digital} onDone={() => {
        setDisputing(false)
        refresh()
      }} />}
    </div>
  )
}

/** The gold card of the reward (board ③): 16 px corners, the reward's colour for its edge and a tint of it behind. */
const CARD = 'border-qb-reward bg-qb-reward/10 flex flex-col gap-3 rounded-[16px] border p-3.5'
/** T2 (㊹c ㉕c): the platform's own quiz pays nothing: its box is the quiet ground of the boards, not the prize's beige. */
/** The foot's outline buttons (看答案解析, 看技能图): `OUTLINE_PILL` at the foot's size, as links. */
const FOOT_OUTLINE = 'flex h-12 flex-1 items-center justify-center border text-base no-underline'

/**
 * Who issued the achievement just got (v277 ㊹c): the publication's issuer (its owner's company and picture, the
 * official Sponsor's as any Sponsor's) when it is that achievement; none otherwise.
 */
function issuerOf(publication: PublicationView | null | undefined, achievementId: string | null | undefined) {
  if (!publication?.achievementIssuer || !achievementId || publication.achievementId !== achievementId) return null
  return { name: publication.achievementIssuer, avatar: publication.achievementIssuerAvatar ?? null }
}

const OFFICIAL_CARD = 'bg-primary/5 flex flex-col gap-3 rounded-[16px] p-3.5'

/**
 * A prize to collect at the Sponsor's place, as board ③ draws it: its name (the first sentence of what the Sponsor
 * wrote, cut with an ellipsis), "collect in store · worth N" and where it stands; how to collect it and how long is
 * left; then what the pass lit and the button to scan. The code and the pass (Q22, Q89c) stay under the words.
 */
function RedeemCard({ redeem, outcome, sponsor, lit, now }: { redeem: RedeemView | null; outcome: Outcome;
  sponsor: string | null; lit: ReactNode; now: Date }) {
  const { t, i18n } = useTranslation(APP)
  const status = redeem?.status ?? 'DUE'
  const name = prizeNamed(redeem?.prizeName, redeem?.description)
  const left = status === 'DUE' || status === 'CLAIMED' ? daysLeft(redeem?.expiresAt, now) : null
  return (
    <div className={CARD} data-testid="result-reward" data-status="REDEEM" data-redeem-status={status}>
      <div className="flex items-center gap-3">
        <Gift aria-hidden className="text-qb-reward-foreground size-[22px] shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {name && <span className="truncate text-base font-bold" data-testid="reward-name">{name}</span>}
          <span className="text-qb-reward-foreground text-[13px]" data-testid="reward-line">
            {t('result.redeemLine', { amount: formatKudos(outcome.reward) })}
          </span>
        </span>
        <span className="text-qb-reward-foreground shrink-0 text-sm font-semibold" data-testid="reward-state">
          {t(`result.redeemState.${status}`)}
        </span>
      </div>
      <div className="flex flex-col gap-1 text-sm leading-normal">
        {status === 'DUE' && (
          <span data-testid="reward-how">{t('result.redeemHow', { sponsor: redeem?.sponsorCompany ?? sponsor
            ?? t('cash.theSponsor') })}</span>
        )}
        {status !== 'DUE' && (
          <span data-testid="reward-how">{t(`redeem.status.${status}`, { sponsor: redeem?.sponsorCompany ?? sponsor
            ?? t('cash.theSponsor'), time: formatWhen(status === 'CLAIMED' ? redeem?.confirmBy ?? ''
            : redeem?.redeemedAt ?? '') })}</span>
        )}
        {left !== null && (
          <span className="text-qb-reward-foreground font-semibold" data-testid="reward-deadline">
            {t('result.deadline', { count: left, date: monthDay(redeem?.expiresAt, i18n.language) })}
          </span>
        )}
        {outcome.message && !redeem && <span>{outcome.message}</span>}
      </div>
      {lit}
      {/* Board ③: only "scan in store"; no code and no pass to show (the requester, 2026-12-04): the counter's flow is
          ⑩ ⑬, the prize stays in the list of prizes to collect (⑨). */}
      {redeem && status === 'DUE' && (
        <Link to={SCAN_PATH} data-testid="reward-scan"
          className="bg-foreground text-background flex h-10 items-center justify-center rounded-full text-[15px] font-bold no-underline">
          {t('result.scan')}
        </Link>
      )}
    </div>
  )
}

/**
 * Every other reward in the same gold card (plan §1, kept from before): Kudos paid or pending, the Sponsor's cash
 * (Q22) and a digital prize (Q33), each with its words and buttons as they were; the lighting under them.
 */
function OtherReward({ outcome, survey, attemptId, lit, official = false }: { outcome: Outcome; survey: boolean
  attemptId: string; lit: ReactNode
  /** Q123a: the platform's own quiz, which says under the card that it has no reward (㊹c ㉕c). */
  official?: boolean }) {
  const { t } = useTranslation(APP)
  // The record's own box inside the card: no edge or fill of its own, the card is the box.
  const inner = '[&>[data-slot=alert]]:border-0 [&>[data-slot=alert]]:bg-transparent [&>[data-slot=alert]]:p-0 [&_[data-slot=button]]:rounded-full'
  let body: ReactNode
  if (outcome.rewardStatus === 'CASH') body = <CashReward cash={outcome.cash} attemptId={attemptId} outcome={outcome} />
  else if (outcome.rewardStatus === 'DIGITAL') {
    body = <DigitalPrize digital={outcome.digital} attemptId={attemptId} outcome={outcome} />
  } else if (outcome.rewardStatus === 'PENDING') {
    body = (
      <Alert data-testid="result-reward" data-status="PENDING">
        <Hourglass aria-hidden />
        <AlertTitle>{t('result.pendingTitle', { amount: formatKudos(outcome.reward) })}</AlertTitle>
        <AlertDescription className="text-current">{outcome.message ?? t('result.pending')}</AlertDescription>
      </Alert>
    )
  } else if (outcome.rewardStatus === 'PAID') {
    body = (
      <Alert data-testid="result-reward" data-status="PAID">
        <Trophy aria-hidden />
        <AlertTitle>{t('result.paid', { amount: formatKudos(outcome.reward) })}</AlertTitle>
        <AlertDescription className="text-current">{t('result.paidHint')}</AlertDescription>
      </Alert>
    )
  } else if (survey) {
    body = (
      <p className="text-sm" data-testid="result-reward" data-status="NONE">
        {outcome.passed ? t('result.nonePassed') : t('result.surveyIncomplete')}
      </p>
    )
  } else body = null
  // A pass that brought nothing: says so, without the card.
  if (!body && !lit) {
    return <p className="text-sm font-bold" data-testid="result-reward" data-status="NONE">{t('result.nonePassed')}</p>
  }
  return (
    <div className={cn(official && !body ? OFFICIAL_CARD : CARD, inner)} data-testid="result-reward-card">
      {/* Board ③ (Q126 check, prototype v268): the card lists what the pass gave; with no prize it says no "这次没有
          奖励" above the lit skill points and achievements (that would contradict them). */}
      {body}
      {lit}
    </div>
  )
}

/** "Share with friends" (board ③): the publication's referral offer; the link is made when the card is opened. */
function ShareCard({ publication }: { publication: PublicationView }) {
  const { t } = useTranslation(APP)
  const reward = useReferralReward()
  const [open, setOpen] = useState(false)
  const make = useMutation({ mutationFn: () => referralLink(publication.publicationId) })
  const policy = publication.referral
  if (!policy) return null
  // The reward already ends in "· 值 N 学分" for a prize (useReferralReward): not again here.
  const line = t('result.shareLine', { days: policy.days, reward: reward(policy) })
  return (
    <>
      <button type="button" data-testid="result-referral" aria-label={`${t('result.shareTitle')}: ${line}`}
        onClick={() => {
          setOpen(true)
          if (!make.data && !make.isPending) make.mutate()
        }}
        className="border-qb-outline focus-visible:ring-ring flex w-full items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left outline-none focus-visible:ring-2">
        <span className="bg-accent flex size-10 shrink-0 items-center justify-center rounded-full">
          <Share aria-hidden className="text-primary size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-bold">{t('result.shareTitle')}</span>
          <span className="text-qb-reward-foreground text-[13px] leading-normal" data-testid="result-referral-line">{line}</span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="result-referral-dialog">
          <DialogHeader>
            <DialogTitle>{t('result.shareTitle')}</DialogTitle>
            <DialogDescription>{line}</DialogDescription>
          </DialogHeader>
          {make.data && <LinkCard link={make.data} publicationName={publication.name} />}
          {make.isPending && <Skeleton className="h-24 w-full motion-reduce:animate-none" />}
          {make.isError && <p className="text-destructive text-sm" role="alert">{problemText(make.error)}</p>}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The top bar's share (⑦e: 「分享成绩」; decision 6): the publication's address, by the system's share, else copied. */
function ShareButton({ publicationId, name }: { publicationId: string; name: string | null }) {
  const { t } = useTranslation(APP)
  const share = async () => {
    const url = new URL(hrefOf(`/p/${encodeURIComponent(publicationId)}`), window.location.origin).toString()
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url, title: name ?? undefined })
        return
      } catch (error) {
        // Closed by the person: nothing to do.
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('result.shareCopied'))
    } catch {
      notify.error(t('result.shareFailed'))
    }
  }
  return (
    <button type="button" aria-label={t('result.shareScore')} data-testid="result-share" onClick={() => void share()}
      className="text-foreground focus-visible:ring-ring -mr-1.5 flex size-10 items-center justify-center rounded-full outline-none focus-visible:ring-2">
      <Share aria-hidden className="size-5" />
    </button>
  )
}

/**
 * The publishing Sponsor under the top bar (③ ③b ㊹c, v289): the round picture of 32 px, the name 15 bold, then
 * "· 12月2日 14:05 答完" in grey that never wraps away; the row leads to the Sponsor's page.
 */
function SponsorRow({ sponsor, avatar, to, when }: { sponsor: string; avatar: string | null; to?: string
  when: string | null }) {
  const body = (
    <>
      <SponsorPicture avatar={avatar} name={sponsor} size={32} />
      <span className="truncate text-[15px] leading-5 font-bold" data-testid="result-sponsor">{sponsor}</span>
      {when && <span className="text-muted-foreground shrink-0 text-[13px]" data-testid="result-when">
        <span aria-hidden>· </span>{when}</span>}
    </>
  )
  const row = 'flex min-w-0 items-center gap-2'
  return to
    ? <Link to={to} className={cn(row, 'text-foreground self-start rounded-md no-underline')} data-testid="result-sponsor-row">{body}</Link>
    : <div className={row} data-testid="result-sponsor-row">{body}</div>
}

/** Grey placeholders in the page's shape while it is read (⑦d): the first row, the name, the score and the card. */
export function ResultLoading({ title, testId = 'result-loading' }: { title?: string; testId?: string }) {
  const { t } = useTranslation(APP)
  return (
    <>
    {/* The same top bar as the page read (⑦e), so nothing moves when it arrives. */}
    <TopBar id="result-title" title={t('result.bar')} />
    <section className="flex flex-col gap-4" role="status" aria-busy="true" aria-label={title ?? t('result.loading')}
      data-testid={testId}>
      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 rounded-full motion-reduce:animate-none" />
          <Skeleton className="h-4 w-2/5 motion-reduce:animate-none" />
        </div>
        <Skeleton className="h-7 w-3/5 motion-reduce:animate-none" />
      </div>
      <div className="flex items-center gap-4 py-3">
        <Skeleton className="size-13 rounded-full motion-reduce:animate-none" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-8 w-2/5 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-3/5 motion-reduce:animate-none" />
        </div>
      </div>
      <Skeleton className="h-36 w-full rounded-[16px] motion-reduce:animate-none" />
      {title && <p className="text-muted-foreground text-center text-sm">{title}</p>}
    </section>
    </>
  )
}

/** "Correct 9 · pass mark 40 · took 3 min 12 s" (board ③): each part left out when it is not known. */
export function scoreLine(t: TFunction, data: AttemptResult,
  outcome: Pick<Outcome, 'questions' | 'passScore'> = { questions: data.result, passScore: data.passScore }): string {
  const parts: string[] = []
  const correct = shownCorrectCount(outcome.questions, data.questions, data.rightCount)
  if (correct !== null) parts.push(t('result.correct', { count: correct }))
  if (outcome.passScore !== null) parts.push(t('result.passMark', { score: outcome.passScore }))
  const seconds = durationSec(data.startedAt, data.submittedAt)
  if (seconds !== null) {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    parts.push(t('result.took', { time: m > 0
      ? t('result.minSec', { m, s: String(s).padStart(2, '0') }) : t('result.sec', { s }) }))
  }
  return parts.join(t('result.separator'))
}

/**
 * Q126 (board ㉕+f): what a fail that may be retaken says in place of ③b: how far from the pass mark, and that it may be
 * tried again as often as wanted, shuffled anew (with a video, after watching it again).
 */
function RetakeNote({ score, passScore, video, open }: { score: number; passScore: number | null; video: boolean;
  open: boolean }) {
  const { t } = useTranslation(APP)
  const short = pointsShort(score, passScore)
  return (
    <section className="flex flex-col gap-1.5 pt-[18px] pb-4" data-testid="result-retake" aria-label={t('result.rewardLabel')}>
      <p className="text-[17px] font-bold">
        {short !== null ? t('result.retake.short', { count: short }) : t('result.retake.failed')}
      </p>
      <p className="text-muted-foreground text-[15px] leading-relaxed">
        {t(!open ? 'result.retake.closed' : video ? 'result.retake.hintVideo' : 'result.retake.hint')}
      </p>
    </section>
  )
}

/**
 * Q126 (board ㉕+f): the foot of a fail that may be retaken: 再挑战 starts the next round (only while the publication
 * takes new attempts: once it has ended, only the video stays), 重看视频 opens the quiz's page.
 */
function RetakeFoot({ publicationId, language, video, open }: { publicationId: string
  /** The language the publication is shown in (the interface language when it offers it): the next round's. */
  language: string | null; video: boolean; open: boolean }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const start = useStartAttempt()
  if (!open && !video) return null
  return (
    <div data-testid="result-actions"
      className="bg-background border-border sticky bottom-[calc(var(--bottom-bar-offset,0px)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-auto flex flex-col gap-2.5 border-t px-4 pt-3 pb-6 md:bottom-0">
      {open && (
        <Button className="bg-foreground text-background h-[50px] rounded-full text-[17px] font-bold"
          disabled={!publicationId || start.isPending} aria-busy={start.isPending || undefined}
          data-testid="result-retake-start" onClick={() => start.mutate({ publicationId, language })}>
          {t('result.retake.again')}
        </Button>
      )}
      {video && (
        <Link to={`/p/${encodeURIComponent(publicationId)}`} data-testid="result-retake-video"
          className={cn(OUTLINE_PILL, 'flex h-12 items-center justify-center border text-base font-bold no-underline')}>
          {t('result.retake.video')}
        </Link>
      )}
      <p className="text-muted-foreground text-center text-sm empty:hidden" role="status">
        {start.busy ? t('play.busy') : ''}
      </p>
      {start.isError && (
        <p className="text-destructive text-center text-sm" role="alert" data-testid="result-retake-error">
          {problemText(start.error) || tQb('failed')}
        </p>
      )}
    </div>
  )
}

/** How long the lighting is waited for before the page says it comes later (decision 1). */
export const LIT_WAIT_MS = 30_000
/** How often the result is read again while the lighting is pending (decision 1). */
export const LIT_POLL_MS = 2_000

/**
 * The result (boards ③ ③b, docs/quizbuks/plans/impl/Q121c.md): the Sponsor's row with when it was finished and the
 * share, the publication's name, the score with right answers, pass mark and time taken, the reward in a gold card
 * with what the pass lit, sharing with friends, the Sponsor's other publications, and at the foot the explanations
 * and more quizzes. Everything comes from the server (`QB_ATTEMPT_RESULT`); the submission's own answer stands in
 * when the server cannot be read right after finishing. An attempt whose time ran out and is not finished yet is
 * waited for; a lighting still to come is read again every 2 seconds for 30. A survey's result (Q12) says whether it
 * was complete and its reward, never right or wrong.
 */
export function ResultPage({ attemptId, country = null }: { attemptId: string; country?: string | null }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [submitted] = useState(() => storedResult(attemptId))
  const [arrived] = useState(() => Date.now())
  const [slow, setSlow] = useState(false)
  // Q123e: the lighting that follows the bound node goes on a level at a time; the first DONE read is read once more
  // (as soon as a PENDING one would be), and then no more.
  const firstDone = useRef<number | null>(null)
  const litDoneOnce = (state: string | undefined, updatedAt: number) => {
    if (state !== 'DONE') return false
    if (firstDone.current === null) firstDone.current = updatedAt
    return firstDone.current === updatedAt
  }
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), LIT_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [arrived])
  const result = useQuery({
    queryKey: ['qb', 'attempt-result', attemptId],
    queryFn: () => readAttemptResult(attemptId),
    // A copy of this attempt in progress may be cached from before it was finished: always read again on arrival.
    refetchOnMount: 'always',
    // Still finishing, a prize claim waiting for the Sponsor (Q22b), or the lighting still to come (Q121c): asked
    // again until it settles (the lighting for 30 seconds).
    refetchInterval: (query) => (query.state.data?.status === 'IN_PROGRESS' ? FINISHING_POLL_MS
      : query.state.data?.redeem?.status === 'CLAIMED' ? CLAIM_POLL_MS
        : query.state.data?.lighting?.state === 'PENDING' && Date.now() - arrived < LIT_WAIT_MS ? LIT_POLL_MS
          : litDoneOnce(query.state.data?.lighting?.state, query.state.dataUpdatedAt) ? LIT_POLL_MS : false),
  })
  const publicationId = result.data?.publicationId
  if (publicationId) resultPublication.remember(attemptId, publicationId)
  // Q64: the Sponsor's page, from the publication (found by the caller's attempt whatever its state now).
  const [at] = useState(() => new Date().toISOString())
  const publication = useQuery({ queryKey: ['qb', 'result-publication', publicationId],
    queryFn: () => readPublication({ publicationId: publicationId!, at, country: null }), enabled: !!publicationId,
    retry: false })

  // Q124: the gate quiz of becoming a Sponsor has its own result pages (㉕+d ㉕+f), the page of becoming a Sponsor.
  const gate = useQuery({ queryKey: becomeSponsorQuery(null), queryFn: () => readBecomeSponsor(null), retry: false,
    refetchOnMount: 'always' })
  if (result.isPending || gate.isPending) return <ResultLoading />
  if (gate.data?.attemptId === attemptId && result.data?.status !== 'IN_PROGRESS') return <Redirect to={BECOME_SPONSOR_PATH} />
  // The submission's own answer stands in only when the server could not answer (not when it refused: a 404 or 403 is
  // another user's or no attempt, and must not show what this tab kept).
  const refused = result.error instanceof ApiError && result.error.status < 500
  const data = result.data ?? (submitted && !refused ? fromSubmission(submitted, storedStart(attemptId)) : null)
  if (!data) {
    if (result.error instanceof ApiError && result.error.status === 404) {
      return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />
    }
    return <PageState kind="error" description={problemText(result.error)}
      action={<Button variant="outline" onClick={() => void result.refetch()}>{tQb('retry')}</Button>} />
  }
  if (data.status === 'IN_PROGRESS') {
    // What is cached may be stale (the attempt was finished since): wait for the read under way before deciding.
    if (result.isFetching) return <ResultLoading />
    // Still in time by the server's clock: back to answering; else the server is finishing it with the saved answers.
    const inTime = !!data.deadline && Date.parse(data.deadline) > Date.parse(data.serverTime)
    if (inTime) return <Redirect to={`/play/${attemptId}`} />
    return <ResultLoading title={t('result.finishing')} testId="result-finishing" />
  }
  return (
    <ResultView data={data} submitted={submitted} publication={publication.data ?? null} country={country}
      slow={slow} automatic={data.status === 'EXPIRED' || autoSubmitted(attemptId)} />
  )
}

/** The page once read (apart, so that a test can draw the boards' own data). */
export function ResultView({ data, submitted, publication, country, slow, automatic, now = new Date() }: {
  data: AttemptResult
  submitted: SubmitOutput | null
  publication: PublicationView | null
  country: string | null
  slow: boolean
  automatic: boolean
  now?: Date
}) {
  const { t, i18n } = useTranslation(APP)
  const attemptId = data.attemptId
  const outcome: Outcome = {
    status: data.status,
    score: data.score ?? 0,
    fullScore: data.fullScore ?? 0,
    passScore: data.passScore,
    passed: data.passed === true,
    reward: data.reward,
    rewardStatus: data.rewardStatus ?? 'NONE',
    message: submitted?.message ?? null,
    questions: data.result,
    cash: data.cash ?? null,
    redeem: data.redeem ?? null,
    digital: data.digital ?? null,
  }
  const sponsor = sponsorShown(publication)
  const name = data.name ?? publication?.name ?? null
  // A survey (Q12) has no score to show: complete (every question answered) or not, and what was chosen.
  const survey = data.kind === 'SURVEY'
  const byNo = new Map(data.questions.map((q) => [q.no, q]))
  const lighting = data.lighting ?? NO_LIGHTING
  // Q123a (㊹c ㉕c): what a quiz of the platform's own map (the data's PLATFORM, not who publishes it) opened, and the
  // way on from it.
  const platformMap = publication?.treeOwnerKind === 'PLATFORM'
  const gates = platformMap && lighting.state === 'DONE'
    ? (publication?.nodeGates ?? []).map(gateOfParam).filter((gate) => gate !== null) : []
  const gateRows = gates.map((gate) => ({ title: t('become.gates.opened', { what: t(`become.gates.${gate}`) }),
    hint: t(`become.gates.${gate}Hint`) }))
  // T2 (㊹c ㉕c): the platform's own quiz stands alone (no bottom menu) and reads as the platform's, the way on inside
  // its box; the foot is the explanations and the platform's map.
  useHideNav(platformMap)
  const brand = brandName(i18n.language)
  const gateAction = gates.includes('scholar') ? (
    <Link to="/" data-testid="result-gate-action"
      className="bg-foreground text-background dark:bg-primary dark:text-primary-foreground mt-1 flex h-[46px] items-center justify-center rounded-full text-base font-bold no-underline">
      {t('become.gates.goHome')}
    </Link>
  ) : null
  const lit = lighting.state === 'NONE' ? null : <LitGains lighting={lighting} slow={slow} gates={gateRows}
    official={platformMap ? { brand, action: gateAction, issuer: issuerOf(publication, lighting.achievementId) } : undefined} />
  const failed = !survey && !outcome.passed
  // Q126 (board ㉕+f): a fail that does not count; the count only, and the way to try again.
  const retake = failed && data.retakeable === true
  // Q57: a sound for the result just submitted in this tab (not for an old result opened from the history).
  const cue: SoundCue | null = !submitted ? null
    : survey ? (outcome.passed ? 'success' : null)
      : !outcome.passed ? 'wrong' : outcome.rewardStatus !== 'NONE' ? 'reward' : 'success'
  const line = survey ? '' : scoreLine(t, data, outcome)

  return (
    <section className="flex flex-1 flex-col" aria-labelledby="result-title" data-testid="result">
      <SoundOnce cue={cue} />
      {/* Board ⑦e (v289): the one top bar, 「答题结果」 in the middle and the share at the right; under it the
          publication (③ ③b ㊹c): the publishing Sponsor's row made small (32 px round picture, the name 15 bold · when
          it was finished), then the publication's name, 21 bold, the largest words of the page. */}
      <TopBar id="result-title" title={t('result.bar')}
        actions={data.publicationId ? <ShareButton publicationId={data.publicationId} name={name} /> : undefined} />
      <div className="flex flex-col gap-2 pt-1" data-testid="result-head">
        {(sponsor || platformMap) && <SponsorRow sponsor={sponsor ?? brand} avatar={publication?.sponsorAvatar ?? null}
          to={publication?.sponsorHandle ? sponsorPagePath(publication.sponsorHandle) : undefined}
          when={data.submittedAt ? t('result.lead', { when: monthDay(data.submittedAt, i18n.language, true) }) : null} />}
        {name && <h2 className="text-[21px] leading-[1.35] font-extrabold break-words" data-testid="result-name">{name}</h2>}
      </div>
      <div className="border-border mt-3.5 border-t" aria-hidden data-testid="result-head-line" />
      {survey ? (
        <div className="flex items-center gap-4 py-5" data-testid="result-survey" data-complete={outcome.passed ? 'true' : 'false'}>
          <span className={cn('flex size-13 shrink-0 items-center justify-center rounded-full',
            outcome.passed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
            <ListChecks aria-hidden className="size-6" />
          </span>
          <p className="font-bold">{outcome.passed ? t('result.surveyDone') : t('result.surveyIncomplete')}</p>
        </div>
      ) : (
        <div className="flex items-center gap-4 py-5">
          <span aria-hidden data-testid="result-score-mark"
            className={cn('flex size-13 shrink-0 items-center justify-center rounded-full',
              outcome.passed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
            {outcome.passed ? <Check className="size-[26px]" strokeWidth={2.6} /> : <Minus className="size-[26px]" />}
          </span>
          <p className="flex min-w-0 flex-col gap-0.5">
            <span className="sr-only">{t('result.score')}</span>
            <span className="text-[30px] leading-none font-extrabold tabular-nums" data-testid="result-score"
              data-passed={outcome.passed ? 'true' : 'false'}>
              {outcome.score}{' '}
              <span className="text-muted-foreground text-[17px] font-semibold">
                {t('result.outOf', { full: outcome.fullScore,
                  verdict: outcome.passed ? t('result.verdictPassed') : t('result.verdictFailed') })}
              </span>
            </span>
            {line && <span className="text-muted-foreground text-sm" data-testid="result-score-line">{line}</span>}
            {automatic && (
              <span className="text-muted-foreground text-sm" data-testid="result-automatic">{t('result.automaticLine')}</span>
            )}
          </p>
        </div>
      )}
      <div className="border-border border-t" aria-hidden />
      {retake ? (
        <RetakeNote score={outcome.score} passScore={outcome.passScore} video={!!publication?.video}
          open={data.retakeOpen === true} />
      ) : failed ? (
        // ③b: no reward and nothing lit; one try each, the explanations help the next one.
        <section className="flex flex-col gap-2 py-4" data-testid="result-none" aria-label={t('result.rewardLabel')}>
          <p className="text-base font-bold">{t('result.noneFailed')}</p>
          <p className="text-muted-foreground text-sm leading-normal">{t('result.noneHint', { count: 1 })}</p>
        </section>
      ) : (
        <section className="py-4" aria-label={t('result.rewardLabel')} data-testid="result-reward-box">
          {outcome.rewardStatus === 'REDEEM'
            ? <RedeemCard redeem={outcome.redeem} outcome={outcome} sponsor={sponsor} lit={lit} now={now} />
            : outcome.rewardStatus === 'DIGITAL'
              ? <DigitalCard digital={outcome.digital} outcome={outcome} attemptId={attemptId} lit={lit} />
              : <OtherReward outcome={outcome} survey={survey} attemptId={attemptId} lit={lit} official={platformMap} />}
        </section>
      )}
      {/* A survey has no review page (nothing right or wrong): its answers stay here (Q12). */}
      {survey && outcome.questions.length > 0 && (
        <section aria-labelledby="result-questions-title" className="flex flex-col pb-3">
          <h2 id="result-questions-title" className="text-xl font-extrabold">{t('result.surveyAnswers')}</h2>
          <ol className="border-border -mx-4 mt-3 flex flex-col border-t">
            {outcome.questions.map((result, i) => (
              <SurveyRow key={result.no} result={result} question={byNo.get(result.no)} index={i} />
            ))}
          </ol>
        </section>
      )}
      {publication && !failed && !platformMap && <div className="pb-3"><ShareCard publication={publication} /></div>}
      {publication && sponsor && data.publicationId && !platformMap && !retake && (
        <SponsorMore publicationId={data.publicationId} now={now} sponsor={sponsor} handle={publication.sponsorHandle ?? null}
          country={country} />
      )}
      {/* Nothing to offer leaves no band (the blank under the last section, v289 check). */}
      <div className="flex flex-col gap-3 pt-4 pb-4 empty:hidden">
        <ResultInstallOffer />
        {/* T3: boards ③ ③b have no "联系发起方" here; the conversation with a Sponsor is ㉒'s. */}
      </div>
      {/* The foot (decision 5): right on the bottom menu (its height is `--bottom-bar-offset`); on a short page (③b) at the bottom of the
          screen all the same (`mt-auto` in a page as tall as the screen), not right under the content. */}
      {retake ? <RetakeFoot publicationId={data.publicationId} language={publication?.displayLanguage ?? null}
        video={!!publication?.video}
        open={data.retakeOpen === true} /> : (
      <div data-testid="result-actions"
        className="bg-background border-border sticky bottom-[calc(var(--bottom-bar-offset,0px)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-auto flex gap-2.5 border-t px-3.5 pt-3 pb-3 md:bottom-0">
        {!survey && (
          // The outline pill of the other pages (#946's OUTLINE_PILL): a line and no fill, in the dark appearance too.
          <Link to={reviewPath(attemptId)} onNavigate={() => openReviewFromResult(attemptId)} data-testid="result-review"
            className={cn(OUTLINE_PILL, FOOT_OUTLINE)}>
            {t('result.review')}
          </Link>
        )}
        {platformMap ? (
          // T2 (㊹c ㉕c): the way on is inside the box; the foot leads to the platform's map.
          <Link to={mapPath(lighting.treeId ?? publication?.treeId ?? '')} data-testid="result-map"
            className={cn(OUTLINE_PILL, FOOT_OUTLINE)}>
            {t('result.seeMap')}
          </Link>
        ) : (
          <Link to="/" data-testid="result-feed"
            className="bg-foreground text-background flex h-12 flex-1 items-center justify-center rounded-full text-base font-bold no-underline">
            {t('result.feed')}
          </Link>
        )}
      </div>
      )}
    </section>
  )
}
