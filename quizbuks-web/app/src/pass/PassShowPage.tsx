import { Button, PageState } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { MY_PASSES_PATH } from '../frame/areas'
import { EntityLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { PRIZES_QUERY, readPrize, type Prize } from '../frame/prizes'
import { useHidePhoneNav } from '../frame/Header'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { serverNow } from '../qb/legal'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { useSoundOnce } from '../qb/SoundSettings'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { dayAndTime } from '../staff/format'
import { issuePass, passLink } from '../staff/api'
import './messages'

/** While the pass is shown, the prize is read again this often: the page turns to "已领取" once the counter hands it over. */
export const POLL_EVERY = 3_000

/** The pass's link as an SVG image URL for `<img>` (the CSP allows `data:` images); drawn here, nothing sent. */
async function qrImageUrl(link: string): Promise<string> {
  const svg = await QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** `123456` as `123 456`, easier to read out. */
export const spaced = (digits: string) => `${digits.slice(0, 3)} ${digits.slice(3)}`

/** Whether the page is on screen: a pass is not renewed for a phone in a pocket. */
function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden')
  useEffect(() => {
    const changed = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  }, [])
  return visible
}

/** ㊶ live: the QR, the digits, how long it is good for, and the hint. A new pass when it runs out, while on screen. */
function LivePass({ prize }: { prize: Prize }) {
  const { t } = useTranslation(APP)
  const visible = useVisible()
  const issue = useMutation({ mutationFn: () => issuePass(prize.prizeId) })
  const pass = issue.data
  const [now, setNow] = useState(() => serverNow())
  const asked = useRef(false)
  const left = pass ? Math.max(0, Math.ceil((Date.parse(pass.expiresAt) - now) / 1000)) : 0
  const image = useQuery({ queryKey: ['pass-qr', pass?.passKey], queryFn: () => qrImageUrl(passLink(pass!.passKey)),
    enabled: !!pass, staleTime: Infinity, gcTime: 0 })

  // The first pass, and a new one whenever the shown one runs out (or the page comes back on screen after it did).
  const { mutate, isPending, isError } = issue
  useEffect(() => {
    if (!visible || isPending || isError) return
    if (!asked.current || (pass && left === 0)) {
      asked.current = true
      mutate()
    }
  }, [visible, pass, left, isPending, isError, mutate])

  useEffect(() => {
    if (!visible || !pass) return
    const tick = window.setInterval(() => setNow(serverNow()), 1000)
    return () => window.clearInterval(tick)
  }, [visible, pass])

  if (issue.isError) {
    return (
      <PageState kind="error" description={problemText(issue.error)}
        action={<Button variant="outline" onClick={() => issue.mutate()}>{t('scan.again')}</Button>} />
    )
  }
  const showing = !!pass && left > 0
  return (
    <div className="flex flex-col items-center gap-3 text-center" data-testid="pass-live">
      {showing && image.data ? (
        // The image carries its own light background: it stays scannable in the dark appearance.
        <img src={image.data} alt={t('pass.qrAlt')} width={240} height={240}
          className="border-qb-outline size-60 rounded-[16px] border" data-testid="pass-qr" />
      ) : showing && image.isError ? (
        <p role="alert" className="text-destructive text-sm">{t('pass.qrFailed')}</p>
      ) : (
        <Loading data-testid="pass-qr-loading"><Bone.Media className="aspect-square size-60 rounded-[16px]" /></Loading>
      )}
      <span className="text-muted-foreground text-[13px]">{t('pass.page.cantScan')}</span>
      <span className="text-[36px] leading-tight font-extrabold tracking-normal" data-testid="pass-digits">
        <span className="sr-only">{t('pass.digitsLabel')} </span>
        {showing ? spaced(pass.passDigits) : '··· ···'}
      </span>
      <span role="timer" aria-live="off" className="text-warning text-[15px] font-bold" data-testid="pass-left">
        {showing ? t('pass.page.validFor', { count: left }) : ' '}
      </span>
      <span className="text-muted-foreground text-[13px] leading-normal" data-testid="pass-hint">{t('pass.page.hint')}</span>
    </div>
  )
}

/** ㊶ done: the counter handed it over. */
function Collected({ prize }: { prize: Prize }) {
  const { t, i18n } = useTranslation(APP)
  useSoundOnce('reward')
  return (
    <div role="status" className="flex flex-col items-center gap-2.5 pt-6 text-center" data-testid="pass-collected">
      <span aria-hidden className="bg-primary text-primary-foreground flex size-18 items-center justify-center rounded-full">
        <Check className="size-9" strokeWidth={2.6} />
      </span>
      <span className="text-xl font-extrabold">{t('pass.page.done')}</span>
      {prize.redeemedAt && (
        <span className="text-muted-foreground text-[15px]" data-testid="pass-collected-at">
          {dayAndTime(prize.redeemedAt, i18n.language)}
        </span>
      )}
    </div>
  )
}

/**
 * A prize's pass at the counter (Q89c; Q121e board ㊶, a page of its own in place of the dialog): the sponsor, the
 * prize and its worth, the QR and the six digits, good for a minute and once, renewed by itself while the page is on
 * screen. The prize is read again every few seconds; once the counter hands it over the page says so.
 */
export function PassShowPage({ redemptionId }: { redemptionId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  // Boards ㊶ ⑩ (v202) draw no bottom menu: the phone's is left out, the wide screen's columns stay.
  useHidePhoneNav()
  const visible = useVisible()
  const prize = useQuery({
    queryKey: [...PRIZES_QUERY, 'one', redemptionId],
    queryFn: () => readPrize(redemptionId),
    refetchInterval: (query) => (visible && query.state.data?.status === 'DUE' ? POLL_EVERY : false),
  })
  const status = prize.data?.status
  useEffect(() => {
    // Handed over: the lists and badges say so too.
    if (status === 'REDEEMED') void queryClient.invalidateQueries({ queryKey: PRIZES_QUERY })
  }, [status, queryClient])

  if (prize.isPending) {
    return (
      <Loading>
        <div className="flex flex-col items-center gap-3.5 pt-4">
          <Bone.Bar width={60} title />
          <Bone.Media className="aspect-square size-60 rounded-[16px]" />
          <Bone.Bar width={40} />
        </div>
      </Loading>
    )
  }
  if (prize.isError) {
    return (
      <PageState kind="error" titleAs="h1" description={problemText(prize.error)}
        action={<Button variant="outline" onClick={() => void prize.refetch()}>{tQb('retry')}</Button>} />
    )
  }
  if (!prize.data) return <PageState kind="notFound" titleAs="h1" description={t('pass.page.gone')} />
  const p = prize.data
  const sponsor = p.sponsorCompany ?? t('cash.theSponsor')
  return (
    <section className="flex flex-col gap-5" aria-labelledby="pass-title" data-testid="pass-page" data-status={p.status}>
      <EntityLead id="pass-title" name={sponsor} note={t('pass.page.lead')}
        to={p.sponsorHandle ? sponsorPagePath(p.sponsorHandle) : undefined}
        avatar={<SponsorPicture avatar={p.sponsorAvatar} name={sponsor} className="size-full text-xl" />} />
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-[22px] leading-tight font-extrabold whitespace-pre-line" data-testid="pass-prize">
          {p.prizeName ?? p.description ?? p.publicationName}
        </h2>
        <span className="text-qb-reward-foreground text-[14px] font-semibold" data-testid="pass-worth">
          {t('pass.page.worth', { amount: formatKudos(p.amount) })}
        </span>
      </div>
      {p.status === 'REDEEMED' ? <Collected prize={p} />
        : p.status === 'DUE' ? <LivePass prize={p} />
          : (
            <EmptyState title={t('pass.page.gone')} data-testid="pass-gone"
              action={<Button asChild className="h-12 w-full rounded-full font-bold"><Link to={MY_PASSES_PATH}>{t('frame.tabs.pass')}</Link></Button>} />
          )}
    </section>
  )
}
