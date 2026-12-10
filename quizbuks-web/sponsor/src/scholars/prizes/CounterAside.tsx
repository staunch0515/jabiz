import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  notify,
  Skeleton,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { download } from '../../content/transfer'
import { SPONSOR } from '../../messages'
import { useMySponsor } from '../../profile/api'
import { profilePath } from '../../profile/paths'
import { issueRedeemCode, readStaff, type RewardMethod } from '../../publishing/api'
import { redeemLink } from '../../publishing/paths'
import { posterPng, qrFileName, qrImageUrl, qrPng, qrSvg } from '../../publishing/qr'
import { useRewardSettings } from '../../publishing/useRewardSettings'
import { LANGUAGES } from '../../qb/messageKeys'
import { problemText } from '../../qb/problems'
import { prizeNamed } from '../../qb/view/prize'
import { spaLink } from '../../shell/links'
import type { PrizesFilter } from '../../shell/paths'
import { PRIZE_QUEUE_QUERY, PRIZE_STOCK_QUERY, readPrizeQueue, readPrizeStock, type PrizeKind } from './api'
import { PRIZES_IDS } from './ids'
import './messages'

const ROTATING_QUERY = ['qb', 'redeem-code', 'rotating'] as const
const PRINTED_QUERY = ['qb', 'redeem-code', 'printed'] as const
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
export function CounterAside({ filter }: { filter: PrizesFilter }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <aside aria-label={t('prizes.counter.label')} className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
      <HowTo filter={filter} />
      <CounterCode />
      <Staff />
      <Stock />
    </aside>
  )
}

/** The two kinds 「标了以后」 explains, each with the reward method that makes it. */
const HOW_TO_KINDS: { kind: 'cash' | 'digital'; method: RewardMethod; rows: PrizeKind; filter: PrizesFilter }[] = [
  { kind: 'cash', method: 'SPONSOR_CASH', rows: 'CASH', filter: 'cash' },
  { kind: 'digital', method: 'DIGITAL_PRIZE', rows: 'DIGITAL', filter: 'digital' },
]

/**
 * Which parts of 「标了以后」 the page shows (S-24, walk B S15-2): a kind's only when the Sponsor may pay with it, and
 * only where it is about the list: its own filter, the disputes (cash or digital), or a waiting list that has its rows.
 * Board S15 (waiting with store rows only) has none; S15–17b (waiting with cash and digital rows) has both.
 */
export function howToKinds(filter: PrizesFilter, allowed: readonly string[], waitingKinds: readonly PrizeKind[]):
  ('cash' | 'digital')[] {
  return HOW_TO_KINDS.filter((k) => allowed.includes(k.method) && (filter === k.filter || filter === 'disputes'
    || (filter === 'waiting' && waitingKinds.includes(k.rows)))).map((k) => k.kind)
}

/** 「标了以后」 (board S15–17b): what follows marking cash paid and sending a digital prize, three steps each. */
function HowTo({ filter }: { filter: PrizesFilter }) {
  const { t } = useTranslation(SPONSOR)
  const settings = useRewardSettings()
  // The queue's own query (same key): read from its cache, not asked twice.
  const queue = useQuery({ queryKey: [...PRIZE_QUEUE_QUERY, filter], queryFn: () => readPrizeQueue(filter),
    enabled: filter === 'waiting' })
  const kinds = howToKinds(filter, settings.data?.methods ?? [], (queue.data ?? []).map((row) => row.kind))
  if (kinds.length === 0) return null
  const steps = (kind: 'cash' | 'digital') => (
    <div key={kind} className="flex flex-col gap-2.5 [&+&]:mt-1">
      <h3 className="text-[15px] font-bold">{t(`prizes.howTo.${kind}`)}</h3>
      <ol className="text-foreground/85 m-0 list-decimal pl-5 text-sm leading-[1.7]">
        {[1, 2, 3].map((n) => <li key={n}>{t(`prizes.howTo.${kind}${n}`)}</li>)}
      </ol>
    </div>
  )
  return (
    <AsideCard title={t('prizes.howTo.title')} testId={PRIZES_IDS.howTo}>
      <div className="flex flex-col" data-kinds={kinds.join(' ')} data-testid={PRIZES_IDS.howToKinds}>
        {kinds.map(steps)}
      </div>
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
      <PrintedCode />
    </AsideCard>
  )
}

/**
 * 「打印固定码…」 (Q119e §2 note 4, walk B S15-6): the lasting code for a poster or a counter card, as before Q119e. A
 * scan of it is a claim waiting for the Sponsor (CLAIMED: the rows 「到店领取 · 拒绝… / 已交给学者」 of board S15), since
 * it could be scanned anywhere. Asked for only when the dialog opens; replacing it stops the old posters.
 */
function PrintedCode() {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const code = useQuery({ queryKey: PRINTED_QUERY, queryFn: () => issueRedeemCode('PRINTED'), enabled: open,
    staleTime: Infinity })
  const link = code.data ? redeemLink(code.data.redeemKey) : null
  const image = useQuery({ queryKey: ['redeem-qr', link], queryFn: () => qrImageUrl(link!), enabled: !!link,
    staleTime: Infinity })
  const renew = useMutation({
    mutationFn: () => issueRedeemCode('PRINTED', true),
    onSuccess: (issued) => {
      queryClient.setQueryData(PRINTED_QUERY, issued)
      notify.success(t('prizes.counter.renewed'))
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const save = async (what: string, make: () => Promise<Blob>, name: string) => {
    setSaving(what)
    try {
      const blob = await make()
      download({ blob, name, size: blob.size })
    } catch {
      notify.error(t('prizes.counter.saveFailed'))
    } finally {
      setSaving(null)
    }
  }
  const base = t('prizes.counter.fileName')
  const busy = !link || saving !== null
  return (
    <>
      <Button variant="outline" className="h-auto min-h-10 max-w-full rounded-full font-bold whitespace-normal"
        data-testid={PRIZES_IDS.printed} onClick={() => setOpen(true)}>
        {t('prizes.counter.printed')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-w-md flex-col items-center gap-4" data-testid={PRIZES_IDS.printedDialog}>
          <DialogTitle className="font-desk-serif self-start text-xl font-bold">{t('prizes.counter.printedTitle')}</DialogTitle>
          <DialogDescription className="self-start text-sm leading-relaxed">{t('prizes.counter.printedText')}</DialogDescription>
          {code.isError ? (
            <p role="alert" className="text-destructive text-sm">{problemText(code.error)}</p>
          ) : image.data && link ? (
            // The image carries its own light background: it stays scannable in the dark appearance.
            <img src={image.data} alt={t('prizes.counter.printedAlt')} width={200} height={200} data-link={link}
              className="rounded-lg border" data-testid={PRIZES_IDS.printedImage} />
          ) : <Skeleton className="size-[200px] rounded-lg" />}
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} aria-busy={saving === 'png' || undefined}
              data-testid="counter-printed-png"
              onClick={() => void save('png', () => qrPng(link!), qrFileName(base, 'QR', 'png'))}>
              {t('prizes.counter.png')}
            </Button>
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} aria-busy={saving === 'svg' || undefined}
              data-testid="counter-printed-svg"
              onClick={() => void save('svg', () => qrSvg(link!), qrFileName(base, 'QR', 'svg'))}>
              {t('prizes.counter.svg')}
            </Button>
            <Button size="sm" className="rounded-full" disabled={busy} aria-busy={saving === 'poster' || undefined}
              data-testid="counter-printed-poster"
              onClick={() => void save('poster', () => posterPng(link!, { name: t('prizes.counter.posterTitle'),
                instructions: LANGUAGES.map((lng) => t('prizes.counter.posterLine', { lng })) }),
              qrFileName(base, 'poster', 'png'))}>
              {t('prizes.counter.poster')}
            </Button>
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <ConfirmDialog title={t('prizes.counter.renewTitle')} description={t('prizes.counter.renewText')}
              confirmLabel={t('prizes.counter.renewConfirm')} cancelLabel={t('prizes.counter.cancel')} destructive
              onConfirm={() => renew.mutateAsync().then(() => undefined)}
              trigger={<Button variant="ghost" size="sm" disabled={!link || renew.isPending}
                data-testid="counter-printed-renew">{t('prizes.counter.renew')}</Button>} />
            <Button variant="outline" className="rounded-full" onClick={() => setOpen(false)}>
              {t('prizes.counter.close')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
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
      {/* Board S15: a text link, not a button (walk B S15-3). */}
      {spaLink(profilePath('staff'), {
        'data-testid': PRIZES_IDS.staffManage,
        className: 'text-primary focus-visible:ring-ring rounded text-sm font-bold outline-none hover:underline focus-visible:ring-2',
        children: company ? t('prizes.staff.manage', { company }) : t('prizes.staff.manageNoName'),
      })}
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
              {t('prizes.stock.row', { prize: prizeNamed(row.prizeName, row.prize) ?? row.publicationName,
                left: n(Math.max(0, row.maxWinners - row.winners)), max: n(row.maxWinners) })}
            </li>
          ))}
        </ul>
      )}
    </AsideCard>
  )
}
