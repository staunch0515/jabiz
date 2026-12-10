import { ApiError } from '@jabiz/client'
import { Alert, AlertDescription, Button, PageState, cn } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Gift, Hourglass } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { EntityLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { PRIZES_QUERY } from '../frame/prizes'
import { useHidePhoneNav } from '../frame/Header'
import { APP } from '../messages'
import { leftOf } from '../pass/left'
import { formatKudos } from '../qb/kudos'
import { serverNow } from '../qb/legal'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { checkRedeemCode, claimRedemption, readAttemptResult, type RedeemPrize, type RedemptionStatus } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { useSoundOnce } from '../qb/SoundSettings'
import { dayAndTime } from '../staff/format'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { forgetRedeem } from '../redeemReturn'
import { SCAN_PATH } from '../scan/path'
import { sitePath } from '../share/site/paths'

/** How often the page asks whether the staff handed over a claim from the printed code. */
const WAIT_POLL = 4_000

/** ⑩: the 72 px round mark above a state's title. */
function StateMark({ done }: { done: boolean }) {
  return (
    <span aria-hidden className={cn('flex size-18 items-center justify-center rounded-full',
      done ? 'bg-primary text-primary-foreground' : 'bg-qb-reward/15 text-qb-reward-foreground')}>
      {done ? <Check className="size-9" strokeWidth={2.6} /> : <Hourglass className="size-8" />}
    </span>
  )
}

/**
 * After a claim (⑩): collected at once ("已领取 · prize · when"), or waiting for the staff to hand it over (a printed
 * code's claim, polled until they do).
 */
function Claimed({ prize, status }: { prize: RedeemPrize; status: RedemptionStatus }) {
  const { t, i18n } = useTranslation(APP)
  const result = useQuery({
    queryKey: ['qb', 'redeem-wait', prize.redemptionId],
    queryFn: () => readAttemptResult(prize.attemptId),
    refetchInterval: (query) => (query.state.data?.redeem?.status === 'CLAIMED' ? WAIT_POLL : false),
  })
  const now = result.data?.redeem?.status ?? status
  const collected = now === 'REDEEMED'
  const redeemedAt = result.data?.redeem?.redeemedAt ?? null
  // Q57: the prize handed over.
  useSoundOnce(collected ? 'reward' : null)
  return (
    <div className="mt-8 flex flex-col items-center gap-2.5 px-6 text-center" data-testid="redeem-done" data-status={now}
      role="status">
      <StateMark done={collected} />
      <span className="text-xl font-extrabold">{t(collected ? 'redeemPage.collected' : 'redeemPage.waiting')}</span>
      {collected ? (
        <span className="text-muted-foreground text-[15px]" data-testid="redeem-done-text">
          {redeemedAt ? `${prize.prizeName ?? prize.description} · ${dayAndTime(redeemedAt, i18n.language)}`
            : prize.prizeName ?? prize.description}
        </span>
      ) : (
        <span className="text-muted-foreground flex flex-col text-[15px] leading-normal" data-testid="redeem-done-text">
          <span className="whitespace-pre-line">{prize.prizeName ?? prize.description}</span>
          <span>{t(now === 'DUE' ? 'redeemPage.declinedText' : 'redeemPage.waitingText')}</span>
        </span>
      )}
    </div>
  )
}

/** ⑩: one prize to collect, a gold card: what it is, what it is worth, where from and how long it is good for. */
function PrizeCard({ prize, now }: { prize: RedeemPrize; now: number }) {
  const { t } = useTranslation(APP)
  const left = leftOf(prize.expiresAt, now)
  return (
    <div className="border-qb-reward bg-qb-reward/10 flex items-center gap-3 rounded-[16px] border p-4" data-testid="redeem-prize"
      data-status={prize.status}>
      <Gift aria-hidden className="text-qb-reward-foreground size-7 shrink-0" strokeWidth={1.8} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-lg font-extrabold whitespace-pre-line" data-testid="redeem-prize-name">{prize.prizeName ?? prize.description}</span>
        <span className="text-qb-reward-foreground text-[13px]" data-testid="redeem-prize-worth">
          {t('redeemPage.worth', { amount: formatKudos(prize.amount) })}
        </span>
        <span className="text-qb-reward-foreground text-[13px]" data-testid="redeem-prize-from">
          {[prize.publicationName ? t('redeemPage.from', { name: prize.publicationName }) : null,
            left ? <span key="left" className={cn(left.soon && 'text-warning font-semibold')} data-testid="redeem-prize-left"
              data-soon={left.soon || undefined}>{t(`pass.remaining.${left.unit}`, { count: left.count })}</span> : null]
            .filter(Boolean).flatMap((part, i) => (i === 0 ? [part] : [' · ', part]))}
        </span>
      </div>
    </div>
  )
}

/**
 * The page a scanned counter code opens (Q22b; Q121e board ⑩): the sponsor's counter and the caller's prizes to
 * collect there, each with a button to collect it. The rotating code collects at once; a printed code makes a claim
 * the staff hand over, which the page waits for.
 */
export function RedeemPage({ scannedKey }: { scannedKey: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  // Boards ㊶ ⑩ (v202) draw no bottom menu: the phone's is left out, the wide screen's columns stay.
  useHidePhoneNav()
  // The scanned code's page is reached: signing in no longer leads back here.
  useEffect(() => forgetRedeem(), [])
  const check = useQuery({ queryKey: ['qb', 'redeem-check', scannedKey], queryFn: () => checkRedeemCode(scannedKey),
    retry: false })
  const [claimed, setClaimed] = useState<{ prize: RedeemPrize; status: RedemptionStatus } | null>(null)
  const claim = useMutation({
    mutationFn: (prize: RedeemPrize) => claimRedemption(scannedKey, prize.redemptionId).then((output) =>
      ({ prize, status: output.status })),
    onSuccess: (outcome) => {
      setClaimed(outcome)
      void queryClient.invalidateQueries({ queryKey: ['qb', 'redemptions'] })
      void queryClient.invalidateQueries({ queryKey: PRIZES_QUERY })
      void queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', outcome.prize.attemptId] })
    },
  })

  if (check.isPending) {
    return (
      <Loading>
        <div className="flex flex-col gap-3.5 pt-8">
          <Bone.Bar width={55} />
          <Bone.Media className="aspect-auto h-24 rounded-[16px]" />
          <Bone.Media className="aspect-auto h-13 rounded-full" />
        </div>
      </Loading>
    )
  }
  if (check.isError) {
    const invalid = check.error instanceof ApiError && check.error.status === 422
    return (
      <PageState kind={invalid ? 'empty' : 'error'} titleAs="h1" title={invalid ? t('redeemPage.invalidTitle') : undefined}
        description={invalid ? t('redeemPage.invalid') : problemText(check.error)}
        action={invalid ? (
          // A screen's code renews every minute: scanning the current one again is what the person needs (Q52).
          <span className="flex w-full flex-col items-stretch gap-3">
            <Button asChild className="h-13 rounded-full text-[17px] font-bold">
              <Link to={SCAN_PATH} data-testid="redeem-scan-again">{t('scan.scanAgain')}</Link>
            </Button>
            <Button asChild variant="outline" className="h-11 rounded-full">
              <Link to="/">{t('redeemPage.home')}</Link>
            </Button>
          </span>
        ) : <Button variant="outline" onClick={() => void check.refetch()}>{tQb('retry')}</Button>} />
    )
  }
  const sponsor = check.data.sponsorCompany ?? t('cash.theSponsor')
  const handle = check.data.sponsorHandle
  const lead = (
    <EntityLead id="redeem-title" name={sponsor} note={t('redeemPage.lead')}
      to={handle ? sponsorPagePath(handle) : undefined}
      avatar={<SponsorPicture avatar={check.data.sponsorAvatar} name={sponsor} className="size-full text-xl" />} />
  )
  if (claimed) {
    return (
      <section className="flex flex-col gap-4" aria-labelledby="redeem-title" data-testid="redeem-page">
        {lead}
        <Claimed {...claimed} />
      </section>
    )
  }
  const now = serverNow()
  const open = check.data.prizes.filter((prize) => prize.status === 'DUE' || prize.status === 'CLAIMED')
  return (
    <section className="flex flex-col gap-4" aria-labelledby="redeem-title" data-testid="redeem-page"
      data-kind={check.data.kind}>
      {lead}
      {open.length === 0 ? (
        <EmptyState title={t('redeemPage.noneTitle')} description={t('redeemPage.none')}
          action={handle ? (
            <Button asChild className="h-13 w-full rounded-full text-[17px] font-bold">
              <Link to={sitePath(handle, 'publications')} data-testid="redeem-see-publications">{t('redeemPage.seePublications')}</Link>
            </Button>
          ) : undefined} />
      ) : (
        <div className="mt-3 flex flex-col gap-3.5">
          <span className="text-muted-foreground text-[15px]" data-testid="redeem-count">
            {t('redeemPage.count', { count: open.length })}
          </span>
          {claim.isError && (
            <Alert variant="destructive" data-testid="redeem-failed">
              <AlertDescription className="flex flex-col items-stretch gap-2">
                <span>{problemText(claim.error)}</span>
                {/* The code expired while the prize was chosen: the screen shows a new one. */}
                <Button asChild variant="outline" className="rounded-full">
                  <Link to={SCAN_PATH} data-testid="redeem-failed-scan">{t('scan.scanAgain')}</Link>
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {open.map((prize) => (
            <div key={prize.redemptionId} className="flex flex-col gap-3.5">
              <PrizeCard prize={prize} now={now} />
              {/* A claim by the printed code waits for the staff; the rotating code hands it over at once. */}
              {prize.status === 'CLAIMED' && check.data.kind !== 'ROTATING' ? (
                <span className="text-muted-foreground text-[15px]" data-testid="redeem-claimed">{t('redeemPage.alreadyClaimed')}</span>
              ) : (
                <>
                  {/* ⑩: black like ⑨'s 出示领奖码 (#0f1a17 on white in the light appearance). */}
                  <Button className="bg-foreground text-background hover:bg-foreground/90 h-13 rounded-full text-[17px] font-bold"
                    disabled={claim.isPending}
                    aria-busy={claim.isPending || undefined} data-testid="redeem-collect" onClick={() => claim.mutate(prize)}>
                    {t('redeemPage.collect')}
                  </Button>
                  <span className="text-muted-foreground text-[13px]">{t('redeemPage.afterCollect')}</span>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
