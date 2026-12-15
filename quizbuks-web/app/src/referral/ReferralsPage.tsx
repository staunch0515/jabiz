import { i18n } from '@jabiz/client'
import { Button, notify, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { GiftIcon, KudosIcon, ShareIcon } from '../frame/icons'
import { TitleLead } from '../frame/PageLead'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { passShowPath } from '../frame/areas'
import { APP } from '../messages'
import { shownLanguages } from '../qb/api'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { useSoundSetting } from '../qb/SoundSettings'
import { CoverPlaceholder } from '../qb/Illustrations'
import { LazyImage } from '../qb/view/LazyImage'
import { formatPrice } from '../qb/products'
import { prizeName } from '../qb/view/timeLeft'
import { CashReward, DigitalPrize, type Outcome } from '../pages/ResultPage'
import { dayText } from '../frame/days'
import { daysLeft, monthDay } from '../pages/result/model'
import { postUrl } from '../share/SharePostButton'
import { sharePath } from '../share/share'
import '../frame/messages'
import { readMyLinks, readReferral, REFERRALS_QUERY, referralQueryKey, referralUrl, type MyLink, type ReferralView } from './api'

/**
 * Share (board ⑳, Q123b): how many friends came through the caller's links and how many passed (never who), then a
 * row a quiz with what the caller got for it and a round button to share it again, then how sharing works. The rows
 * lead nowhere (decision 7 of the plan): a reward of its own is opened from the notices, the prizes and the Kudos.
 */
export function ReferralsPage() {
  const { t } = useTranslation(APP)
  return (
    <div className="flex flex-col" data-testid="referrals-page">
      <TitleLead icon={ShareIcon} title={t('referral.page.title')} />
      <ReferralsContent />
    </div>
  )
}

/** A cover of 96 × 54 with a thin edge (⑳ ⑳b): the card's picture, else the drawn placeholder. */
function Cover({ fileId, seed, radius = 'rounded-[10px]' }: { fileId: string | null; seed: string; radius?: string }) {
  return (
    <span className={`bg-muted border-qb-outline relative h-[54px] w-24 shrink-0 overflow-hidden border ${radius}`}
      aria-hidden data-testid="referral-cover">
      {fileId
        ? <LazyImage fileId={fileId} variant="w320" alt="" className="absolute inset-0 size-full" />
        : <CoverPlaceholder seed={seed} className="absolute inset-0 size-full" />}
    </span>
  )
}

/** What the caller got through one link, in gold (⑳); null before any friend's pass earned them something. */
export function useBonus() {
  const { t } = useTranslation(APP)
  return (link: MyLink): string | null => {
    if (link.passedByMe <= 0 || !link.referral) return null
    if (link.referral.method === 'PLATFORM') return t('referral.page.bonusKudos', { amount: formatKudos(link.rewardWorth) })
    // The prize as the Sponsor wrote it ("古树普洱试饮装 1 份"): its count is in its words, so the page adds none
    // (walk 12-08: "1 份 1 份"); only more than one pass says how many times.
    const prize = link.referral.method === 'SPONSOR_CASH'
      ? t('referral.page.cashName', { cash: formatPrice(link.rewardWorth, 'JPY', i18n.language, true) })
      : prizeName(link.referral.description) ?? t(`referral.reward.${link.referral.method}`)
    const times = link.referral.method !== 'SPONSOR_CASH' && link.passedByMe > 1
    return t(times ? 'referral.page.bonusPrizeTimes' : 'referral.page.bonusPrize',
      { prize, count: link.passedByMe, amount: formatKudos(link.rewardWorth) })
  }
}

/**
 * The round share button of a row: the link that carries the caller while it can still bring a friend (live, places
 * left), else the quiz's plain link, as the home's share does: the device's sheet, else copied.
 */
function ShareButton({ link }: { link: MyLink }) {
  const { t } = useTranslation(APP)
  const share = async () => {
    const url = link.status === 'LIVE' && link.placesLeft > 0 ? referralUrl(link.publicationId, link.linkKey)
      : postUrl(link.publicationId)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: link.publicationName, url })
      } catch {
        // Cancelled, or not possible here: nothing to say.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('referral.page.shareCopied'))
    } catch {
      notify.error(t('referral.page.shareFailed'))
    }
  }
  return (
    <Button type="button" variant="outline" size="icon" className="border-qb-outline size-10 shrink-0 rounded-full"
      aria-label={t('referral.page.shareLink', { name: link.publicationName })} data-testid="referral-share"
      onClick={() => void share()}>
      <ShareIcon aria-hidden className="size-[18px]" />
    </Button>
  )
}

/** The totals, the rows and the note (Q113d-2: also the "share" tab of My page). */
export function ReferralsContent() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const bonus = useBonus()
  const settings = useSoundSetting()
  const languages = shownLanguages(i18n.language)
  const links = useQuery({ queryKey: [...REFERRALS_QUERY, 'links', languages], queryFn: () => readMyLinks(languages),
    enabled: !settings.isPending })
  if (links.isPending) {
    return <Loading className="px-4 pt-3" data-testid="referrals-loading"><RowPlaceholder count={3} /></Loading>
  }
  if (links.isError) {
    return (
      <div className="flex items-center gap-3 py-3" role="alert" data-testid="referrals-failed">
        <span className="text-muted-foreground min-w-0 flex-1 text-[14px]">
          {t('referral.page.failed')} {problemText(links.error)}</span>
        <Button variant="outline" size="sm" className="rounded-full" onClick={() => void links.refetch()}>
          {tQb('retry')}</Button>
      </div>
    )
  }
  if (links.data.length === 0) {
    return (
      <EmptyState className="px-6" title={t('referral.page.empty.title')} description={t('referral.page.empty.description')}
        action={{ label: t('referral.page.empty.action'), to: '/', testId: 'referrals-empty-action' }}
        data-testid="referrals-empty" />
    )
  }
  const came = links.data.reduce((sum, link) => sum + link.broughtByMe, 0)
  const passed = links.data.reduce((sum, link) => sum + link.passedByMe, 0)
  return (
    <div className="flex flex-col" data-testid="referrals">
      <section className="flex flex-col gap-1 pt-1 pb-4" data-testid="referrals-total">
        {came === 0
          // ⑦c ⑳ (rule 2): nobody has come yet is said in words, not "0"; the links below are shown as usual.
          ? <span className="text-muted-foreground text-[15px] font-semibold" data-testid="referrals-none-came">{t('referral.page.noneCame')}</span>
          : <>
            <span className="text-[28px] leading-tight font-extrabold">
              {came}{' '}
              <span className="text-muted-foreground text-base font-semibold">{t('referral.page.totalUnit', { count: came })}</span>
            </span>
            <span className="text-muted-foreground text-sm">{t('referral.page.totalPassed', { count: passed })}</span>
          </>}
      </section>
      <div aria-hidden className="bg-border h-px" />
      <ul className="-mx-4 flex flex-col">
        {links.data.map((link) => {
          const gold = bonus(link)
          return (
            <li key={link.linkKey} className="border-border flex items-center gap-3 border-b p-3.5" data-testid="referral-link-row"
              data-publication={link.publicationId}>
              <Cover fileId={link.cover} seed={link.publicationId} />
              <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="truncate text-[15px] font-bold" data-testid="referral-link-title">{link.publicationName}</span>
                <span className="text-muted-foreground text-[13px]" data-testid="referral-link-stats">
                  {/* ⑦c rule 2: nobody yet is said in words; with no friend come, nothing about passing. */}
                  {link.broughtByMe === 0 ? t('referral.page.statsCame', { count: 0 })
                    : `${t('referral.page.statsCame', { count: link.broughtByMe })} · ${t('referral.page.statsPassed', { count: link.passedByMe })}`}</span>
                {gold && <span className="text-qb-reward-foreground text-[13px] font-semibold" data-testid="referral-link-bonus">
                  {gold}</span>}
              </div>
              <ShareButton link={link} />
            </li>
          )
        })}
      </ul>
      <p className="text-muted-foreground py-4 text-[13px] leading-relaxed" data-testid="referrals-note">{t('referral.page.note')}</p>
    </div>
  )
}

/**
 * One share reward (boards ⑳b ⑳c, Q123b): what it is for (the quiz, its Sponsor and the day the friend passed, leading
 * to the quiz), then the reward in a gold card and what to do with it: a prize to collect shows the pass to the staff,
 * platform-paid Kudos lead to the Kudos. Cash and a digital prize keep their own parts under the card (decision 5);
 * a referral not rewarded says where it stands in a grey line.
 */
export function ReferralPage({ referralId }: { referralId: string }) {
  const { t } = useTranslation(APP)
  const view = useQuery({ queryKey: referralQueryKey(referralId), queryFn: () => readReferral(referralId) })
  return (
    <article className="flex flex-col" data-testid="referral-page" aria-labelledby="referral-page-title">
      <TitleLead icon={ShareIcon} title={t('referral.page.reward')} id="referral-page-title" />
      <p className="text-muted-foreground pt-2.5 text-[15px] leading-relaxed">{t('referral.page.rewardIntro')}</p>
      {view.isPending ? (
        <Loading className="pt-3" data-testid="referral-loading"><RowPlaceholder count={2} /></Loading>
      ) : view.isError ? (
        <PageState kind="error" description={problemText(view.error)} />
      ) : (
        <RewardBody r={view.data} referralId={referralId} />
      )}
    </article>
  )
}

function RewardBody({ r, referralId }: { r: ReferralView; referralId: string }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const sponsor = r.sponsorName ?? r.redeem?.sponsorCompany ?? r.cash?.sponsorCompany ?? r.digital?.sponsorCompany ?? ''
  const outcome: Outcome = {
    status: 'SUBMITTED', score: 0, fullScore: 0, passScore: null, passed: true, reward: r.amount,
    rewardStatus: r.rewardMethod === 'SPONSOR_CASH' ? 'CASH' : r.rewardMethod === 'OFFLINE_REDEEM' ? 'REDEEM'
      : r.rewardMethod === 'DIGITAL_PRIZE' ? 'DIGITAL' : 'PAID',
    message: null, questions: [], cash: r.cash, redeem: r.redeem, digital: r.digital,
  }
  return (
    <>
      <FrameLink to={sharePath(r.publicationId)} data-testid="referral-publication"
        className="border-border text-foreground mt-3 flex gap-3 rounded-[14px] border p-2.5 no-underline">
        <Cover fileId={r.cover} seed={r.publicationId} radius="rounded-[8px]" />
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="truncate text-[15px] font-bold">{r.publicationName}</span>
          <span className="text-muted-foreground text-[13px]">
            {t('referral.page.friendPassed', { sponsor, date: monthDay(r.rewardedAt ?? r.referredAt, language) })}</span>
        </span>
      </FrameLink>
      {r.status !== 'REWARDED' ? (
        <p className="text-muted-foreground mt-4 text-sm" data-testid="referral-status" data-status={r.status}>
          {t(`referral.status.${r.status}`)}</p>
      ) : r.rewardMethod === 'OFFLINE_REDEEM' ? (
        <RedeemReward r={r} sponsor={sponsor} />
      ) : r.rewardMethod === 'PLATFORM' ? (
        <>
          <GoldCard icon={<KudosIcon className="size-[22px]" />} name={formatKudos(r.amount)}
            line={t('referral.page.kudosLine')}
            status={r.rewardedAt ? t('referral.page.arrived', { date: monthDay(r.rewardedAt, language) }) : null}
            statusClass="text-primary" />
          <FrameLink to="/wallet" data-testid="referral-see-kudos"
            className="border-qb-outline text-foreground mt-6 flex h-12 items-center justify-center rounded-full border text-base font-bold no-underline">
            {t('referral.page.seeKudos')}</FrameLink>
        </>
      ) : r.rewardMethod === 'SPONSOR_CASH' ? (
        <>
          <GoldCard icon={<GiftIcon className="size-[22px]" />} name={t('referral.page.cashName', { cash: formatPrice(r.amount, 'JPY', language, true) })}
            line={t('referral.page.cashLine', { amount: formatKudos(r.amount) })} status={null} />
          <div className="mt-4"><CashReward cash={r.cash} attemptId={referralId} outcome={outcome} /></div>
        </>
      ) : (
        <>
          <GoldCard icon={<GiftIcon className="size-[22px]" />}
            name={prizeName(r.digital?.description) ?? t('referral.reward.DIGITAL_PRIZE')}
            line={t('referral.page.digitalLine', { amount: formatKudos(r.amount) })} status={null} />
          <div className="mt-4"><DigitalPrize digital={r.digital} attemptId={referralId} outcome={outcome} /></div>
        </>
      )}
    </>
  )
}

/** The gold card (⑳b ⑳c): a white round of 44 px with the icon, the name of 17 px, a grey line, where it stands. */
function GoldCard({ icon, name, line, status, statusClass = 'text-qb-reward-foreground' }: { icon: ReactNode; name: string;
  line: string; status: string | null; statusClass?: string }) {
  return (
    <div className="bg-qb-reward/15 mt-4 flex items-center gap-3 rounded-[14px] p-3.5" data-testid="referral-reward">
      <span className="bg-background text-qb-reward-foreground flex size-11 shrink-0 items-center justify-center rounded-full"
        aria-hidden>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[17px] font-extrabold" data-testid="referral-reward-name">{name}</span>
        <span className="text-muted-foreground text-sm" data-testid="referral-reward-line">{line}</span>
        {status && <span className={`text-sm font-bold ${statusClass}`} data-testid="referral-reward-status">{status}</span>}
      </span>
    </div>
  )
}

/** ⑳b: a prize to collect at the Sponsor's place: how long is left, and the pass to show while it can be collected. */
function RedeemReward({ r, sponsor }: { r: ReferralView; sponsor: string }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const redeem = r.redeem
  const status = redeem?.status ?? 'DUE'
  const left = status === 'DUE' || status === 'CLAIMED' ? daysLeft(redeem?.expiresAt, new Date()) : null
  const state = left !== null
    // As ⑪ writes it: the year only when it is not this year ("2027年1月6日截止").
    ? t('result.deadline', { count: left, date: redeem?.expiresAt
      ? dayText(redeem.expiresAt, new Date().toISOString(), language, monthDay(redeem.expiresAt, language)) : '' })
    : status === 'REDEEMED' && redeem?.redeemedAt ? t('referral.page.collected', { date: monthDay(redeem.redeemedAt, language) })
      : status === 'EXPIRED' && redeem?.expiresAt ? t('referral.page.expired', { date: monthDay(redeem.expiresAt, language) })
        : t(`result.redeemState.${status}`)
  return (
    <>
      <GoldCard icon={<GiftIcon className="size-[22px]" />}
        name={prizeName(redeem?.description) ?? t('referral.reward.OFFLINE_REDEEM')}
        line={t('referral.page.redeemLine', { amount: formatKudos(r.amount) })} status={state} />
      {redeem && status === 'DUE' && (
        <>
          <FrameLink to={passShowPath(redeem.redemptionId)} data-testid="referral-show-pass"
            className="bg-foreground text-background mt-6 flex h-12 items-center justify-center rounded-full text-base font-bold no-underline">
            {t('referral.page.showPass')}</FrameLink>
          <p className="text-muted-foreground pt-2.5 text-[13px] leading-relaxed" data-testid="referral-pass-hint">
            {t('referral.page.passHint', { sponsor })}</p>
        </>
      )}
    </>
  )
}
