import { Alert, AlertDescription, Button, Input, notify } from '@jabiz/ui'
import { formatWhen } from '../qb/when'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Handshake, Share2, UserRoundPlus } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import type { PublicationView, ReferralPolicy } from '../qb/play'
import { pickText } from '../qb/legal'
import { problemText } from '../qb/problems'
import { REFERRALS_QUERY, readReferrerGate, referralLink, referralUrl, type ReferralLink, type ReferrerGate } from './api'

/**
 * What a referral earns, in words: Kudos, or the Sponsor's cash or prize and what it is worth in Kudos (board ②:
 * "古树普洱试饮装 1 份 · 值 100 学分"; cash as "现金奖励 · 值 N 学分", never in yen: the decision of 2026-12-03).
 */
export function useReferralReward() {
  const { t } = useTranslation(APP)
  return (policy: Pick<ReferralPolicy, 'method' | 'amount' | 'description'>) => {
    if (policy.method === 'PLATFORM') return formatKudos(policy.amount)
    const prize = policy.method === 'SPONSOR_CASH' ? t('referral.reward.cash')
      : policy.description ?? t(`referral.reward.${policy.method}`)
    return policy.amount > 0 ? t('referral.reward.worth', { prize, amount: formatKudos(policy.amount) }) : prize
  }
}

/** The offer in the board's words: "朋友经你的链接来，7 天内答题合格，你也得到…" (and where a prize is collected). */
export function useReferralOffer() {
  const { t } = useTranslation(APP)
  const reward = useReferralReward()
  return (policy: Pick<ReferralPolicy, 'method' | 'amount' | 'description' | 'days'>) =>
    t(policy.method === 'OFFLINE_REDEEM' ? 'referral.offerRedeem' : 'referral.offer',
      { reward: reward(policy), days: policy.days })
}

/**
 * Q121b (board ②): why the caller cannot share yet, in one grey line (null when they can): the publication's own
 * requirement (answer it, pass it) and the node that unlocks referring, by its map's and its own names.
 */
export function lockedReason(policy: ReferralPolicy, gate: ReferrerGate, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): string | null {
  const own = policy.referrerRequires === 'PASSED' ? (gate.passed ? null : 'Passed')
    : policy.referrerRequires === 'ANSWERED' ? (gate.answered ? null : 'Answered') : null
  if (gate.gateOpen) return own ? t(`referral.locked.${own}`) : null
  const node = gate.nodeName ? pickText(gate.nodeName, language).text : ''
  const map = gate.treeName ? pickText(gate.treeName, language).text : ''
  // No node set to unlock it (an empty parameter: closed for everybody): not yet, without a way to name.
  if (!node) return t('referral.locked.Closed')
  return t(`referral.locked.${own ?? ''}Node`, { map, node })
}

/** The link as an SVG image URL for `<img>`, drawn on the device (the CSP allows `data:` images). */
async function qrImageUrl(link: string): Promise<string> {
  const svg = await QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** The referrer's link with its copy button and code: shown, never sent for them (D-Q70-19b). */
export function LinkCard({ link, publicationName }: { link: ReferralLink; publicationName: string }) {
  const { t } = useTranslation(APP)
  const url = referralUrl(link.publicationId, link.linkKey)
  const [qr, setQr] = useState<string | null>(null)
  const inputId = useId()
  useEffect(() => {
    let live = true
    void qrImageUrl(url).then((image) => live && setQr(image)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [url])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('referral.copied'))
    } catch {
      notify.error(t('referral.copyFailed'))
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: publicationName, url })
    } catch {
      // Cancelled, or not possible: the link is on the page to copy.
    }
  }
  return (
    <div className="flex flex-col gap-2" data-testid="referral-link">
      <label htmlFor={inputId} className="text-sm font-medium">{t('referral.yourLink')}</label>
      <div className="flex gap-2">
        <Input id={inputId} readOnly value={url} onFocus={(e) => e.currentTarget.select()} data-testid="referral-url" />
        <Button variant="outline" size="icon" onClick={() => void copy()} aria-label={t('referral.copy')}
          data-testid="referral-copy">
          <Copy aria-hidden />
        </Button>
        {typeof navigator.share === 'function' && (
          <Button variant="outline" size="icon" onClick={() => void share()} aria-label={t('referral.share')}>
            <Share2 aria-hidden />
          </Button>
        )}
      </div>
      {qr && <img src={qr} alt={t('referral.qr', { name: publicationName })} className="size-40 self-center"
        data-testid="referral-qr" />}
      <p className="text-muted-foreground text-xs">{t('referral.placesLeft', { count: link.quotaLeft })}</p>
      <p className="text-muted-foreground text-xs">{t('referral.friendsOnly')}</p>
    </div>
  )
}

/**
 * "Referrals welcome" on a publication's page (Q70): to a referee, that a friend referred them and until when a pass
 * counts; to everybody else, what a friend's pass earns and the link to send (made on request; the server checks the
 * node that unlocks referring (F-S2c) and the publication's requirement, and says why not).
 */
export function ReferralPanel({ publication }: { publication: PublicationView }) {
  const { t, i18n } = useTranslation(APP)
  const offer = useReferralOffer()
  const queryClient = useQueryClient()
  const make = useMutation({
    mutationFn: () => referralLink(publication.publicationId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: REFERRALS_QUERY }),
  })
  const policy = publication.referral
  // Read again after the caller's own attempt changes (answered, passed): the page's own read says so.
  const gate = useQuery({ queryKey: ['qb', 'referrer-gate', publication.publicationId, publication.myStatus],
    queryFn: () => readReferrerGate(publication.publicationId), enabled: !!policy, retry: false })
  // Unread (a failure): the button as before, and the link's process says why not.
  const locked = policy && gate.data ? lockedReason(policy, gate.data, i18n.language, t) : null
  const referred = publication.myReferralStatus === 'REFERRED' && !publication.myAttemptId
    || publication.myReferralStatus === 'REFERRED' && publication.myStatus === 'IN_PROGRESS'
  if (!policy && !referred) return null
  return (
    <section className="flex flex-col gap-2" aria-labelledby="referral-title" data-testid="referral-panel">
      {referred && publication.myReferralExpiresAt && (
        <Alert data-testid="referral-referred">
          <Handshake aria-hidden />
          <AlertDescription className="text-current">
            {t('referral.referred', { time: formatWhen(publication.myReferralExpiresAt) })}
          </AlertDescription>
        </Alert>
      )}
      {/* Q121b (board ②): an outlined card under the reward; while the caller cannot share yet, a grey line says what to
          do first (as the board draws it). Once they can, a full-width row makes the link (decision 5 of 2026-12-03,
          not drawn on the board); "我的推荐" is reached from the drawer, not from here. */}
      {policy && (
        <div className="border-qb-outline flex flex-col gap-2 rounded-[16px] border p-4">
          <h3 id="referral-title" className="flex items-center gap-2 text-[16px] font-bold">
            <UserRoundPlus aria-hidden className="size-5" />
            {t('referral.title')}
          </h3>
          <p className="text-[15px]" data-testid="referral-offer">{offer(policy)}</p>
          {make.data ? (
            <LinkCard link={make.data} publicationName={publication.name} />
          ) : locked ? (
            // Board ②: not yet, and what to do first; no button.
            <p className="text-muted-foreground text-[13px]" data-testid="referral-locked">{locked}</p>
          ) : gate.isPending ? null : (
            <Button variant="outline" className="h-11 w-full rounded-full text-[15px] font-bold" disabled={make.isPending}
              aria-busy={make.isPending || undefined} onClick={() => make.mutate()} data-testid="referral-make">
              {t('referral.make')}
            </Button>
          )}
          {make.isError && <p className="text-destructive text-sm" role="alert" data-testid="referral-error">
            {problemText(make.error)}</p>}
        </div>
      )}
    </section>
  )
}
