import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { useMySponsor } from '../../profile/api'
import { profilePath } from '../../profile/paths'
import { issueRedeemCode, readStaff } from '../../publishing/api'
import { redeemLink } from '../../publishing/paths'
import { qrImageUrl } from '../../publishing/qr'
import { problemText } from '../../qb/problems'
import { spaLink } from '../../shell/links'
import { PRIZE_STOCK_QUERY, readPrizeStock } from './api'
import { PRIZES_IDS } from './ids'
import './messages'

const ROTATING_QUERY = ['qb', 'redeem-code', 'rotating'] as const
const STAFF_QUERY = ['qb', 'staff'] as const
/** The console asks for a new rotating code every minute; the server's lasts two. */
const ROTATE_EVERY = 60_000

/** A card of the right column (the board's white card with its title). */
function AsideCard({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${testId}-title`} data-testid={testId}
      className="bg-card flex flex-col items-start gap-2.5 rounded-xl border p-[18px]">
      <h2 id={`${testId}-title`} className="font-desk-serif text-[17px] font-bold">{title}</h2>
      {children}
    </section>
  )
}

/**
 * The right column (board S15–17, "柜台"): the counter's rotating code with its full screen, the staff who confirm on
 * their phones, and the prizes left of the running publications.
 */
export function CounterAside() {
  const { t } = useTranslation(SPONSOR)
  return (
    <aside aria-label={t('prizes.counter.label')} className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
      <HowTo />
      <CounterCode />
      <Staff />
      <Stock />
    </aside>
  )
}

/** 「标了以后」 (board S15–17b): what follows marking cash paid and sending a digital prize, three steps each. */
function HowTo() {
  const { t } = useTranslation(SPONSOR)
  const steps = (kind: 'cash' | 'digital') => (
    <>
      <h3 className="text-[15px] font-bold">{t(`prizes.howTo.${kind}`)}</h3>
      <ol className="text-foreground/85 m-0 list-decimal pl-5 text-sm leading-[1.7]">
        {[1, 2, 3].map((n) => <li key={n}>{t(`prizes.howTo.${kind}${n}`)}</li>)}
      </ol>
    </>
  )
  return (
    <AsideCard title={t('prizes.howTo.title')} testId={PRIZES_IDS.howTo}>
      {steps('cash')}
      <div className="mt-1 flex flex-col gap-2.5">{steps('digital')}</div>
      <p className="text-muted-foreground text-[13px] leading-relaxed">{t('prizes.howTo.late')}</p>
    </AsideCard>
  )
}

/** The rotating code (Q22b): a fresh one every minute; a Taker who scans it collects the prize at once. */
function useRotatingCode() {
  const code = useQuery({ queryKey: ROTATING_QUERY, queryFn: () => issueRedeemCode('ROTATING'),
    refetchInterval: ROTATE_EVERY, refetchIntervalInBackground: false, staleTime: ROTATE_EVERY })
  const link = code.data ? redeemLink(code.data.redeemKey) : null
  const image = useQuery({ queryKey: ['redeem-qr', link], queryFn: () => qrImageUrl(link!), enabled: !!link,
    staleTime: Infinity })
  return { code, link, image }
}

function CounterCode() {
  const { t } = useTranslation(SPONSOR)
  const { code, link, image } = useRotatingCode()
  const [full, setFull] = useState(false)
  return (
    <AsideCard title={t('prizes.counter.title')} testId={PRIZES_IDS.counterCode}>
      <p className="text-sm leading-relaxed">{t('prizes.counter.text')}</p>
      {code.isError ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <span className="text-destructive text-sm">{problemText(code.error)}</span>
          <Button variant="outline" onClick={() => void code.refetch()}>{t('prizes.retry')}</Button>
        </div>
      ) : image.data && link ? (
        // The image carries its own light background: it stays scannable in the dark appearance.
        <img src={image.data} alt={t('prizes.counter.alt')} width={160} height={160} data-link={link}
          className="rounded-lg border" data-testid={PRIZES_IDS.counterImage} />
      ) : (
        <Skeleton className="size-40 rounded-lg" />
      )}
      <Button variant="outline" className="h-auto min-h-10 max-w-full rounded-full font-bold whitespace-normal" disabled={!link}
        data-testid={PRIZES_IDS.fullscreen} onClick={() => setFull(true)}>
        {t('prizes.counter.fullscreen')}
      </Button>
      {full && <FullScreen image={image.data ?? null} link={link} onClose={() => setFull(false)} />}
    </AsideCard>
  )
}

/**
 * The code alone, as large as the screen: the browser's full screen where it lets the page have it (a refusal leaves
 * the dialog filling the window). The code keeps rotating underneath.
 */
function FullScreen({ image, link, onClose }: { image: string | null; link: string | null; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  useEffect(() => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined)
    }
  }, [])
  return (
    <Dialog open onOpenChange={(open) => {
      if (!open) onClose()
    }}>
      <DialogContent className="flex h-dvh w-screen max-w-none flex-col items-center justify-center gap-6 rounded-none sm:max-w-none"
        data-testid="counter-fullscreen-dialog">
        <DialogTitle className="font-desk-serif text-3xl font-bold">{t('prizes.counter.fullscreenTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('prizes.counter.text')}</DialogDescription>
        {image && link ? (
          <img src={image} alt={t('prizes.counter.alt')} width={640} height={640} data-link={link}
            className="aspect-square h-auto max-h-[70dvh] w-auto max-w-full rounded-lg" />
        ) : <Skeleton className="size-[min(70dvh,90vw)] rounded-lg" />}
        <Button variant="outline" className="h-10 rounded-full" onClick={onClose}>
          {t('prizes.counter.exitFullscreen')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}

/** "N 位店员可以在自己的手机上替你确认：名字……" and the way to the staff page under the Sponsor's name. */
function Staff() {
  const { t } = useTranslation(SPONSOR)
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaff })
  const sponsor = useMySponsor()
  const company = sponsor.data?.company || sponsor.data?.contactName || ''
  const members = staff.data ?? []
  const names = members.map((m) => m.displayName ?? t('prizes.staff.unnamed')).join(t('prizes.staff.separator'))
  return (
    <AsideCard title={t('prizes.staff.title')} testId={PRIZES_IDS.staff}>
      {staff.isPending ? <Skeleton className="h-3.5 w-[80%]" /> : (
        <p className="text-sm leading-relaxed" data-testid="counter-staff-line">
          {members.length === 0 ? t('prizes.staff.none')
            : t(members.length === 1 ? 'prizes.staff.one' : 'prizes.staff.some',
              { count: members.length, names })}
        </p>
      )}
      <Button asChild variant="outline" className="h-auto min-h-10 rounded-full text-left font-bold whitespace-normal">
        {spaLink(profilePath('staff'), {
          'data-testid': PRIZES_IDS.staffManage,
          children: company ? t('prizes.staff.manage', { company }) : t('prizes.staff.manageNoName'),
        })}
      </Button>
    </AsideCard>
  )
}

/** "奖品还剩": each running publication's limited prize, "奖品名 X / Y 份" (left of the most). */
function Stock() {
  const { t, i18n } = useTranslation(SPONSOR)
  const stock = useQuery({ queryKey: PRIZE_STOCK_QUERY, queryFn: readPrizeStock })
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (
    <AsideCard title={t('prizes.stock.title')} testId={PRIZES_IDS.stock}>
      {stock.isPending ? <Skeleton className="h-3.5 w-[70%]" /> : (stock.data ?? []).length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('prizes.stock.none')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {stock.data!.map((row) => (
            <li key={row.publicationId} data-testid={PRIZES_IDS.stockRow} data-publication={row.publicationId}>
              {t('prizes.stock.row', { prize: row.prize ?? row.publicationName,
                left: n(Math.max(0, row.maxWinners - row.winners)), max: n(row.maxWinners) })}
            </li>
          ))}
        </ul>
      )}
    </AsideCard>
  )
}
