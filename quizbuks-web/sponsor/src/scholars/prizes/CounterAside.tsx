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
import { issueRedeemCode, readStaff } from '../../publishing/api'
import { redeemLink } from '../../publishing/paths'
import { posterPng, qrFileName, qrImageUrl, qrPng, qrSvg } from '../../publishing/qr'
import { LANGUAGES } from '../../qb/messageKeys'
import { problemText } from '../../qb/problems'
import { prizeNamed } from '../../qb/view/prize'
import { spaLink } from '../../shell/links'
import { PRIZE_STOCK_QUERY, readPrizeStock } from './api'
import { PRIZES_IDS } from './ids'
import './messages'
import { InfoTip, tipFreeAutoFocus } from '../../infotip/InfoTip'

const ROTATING_QUERY = ['qb', 'redeem-code', 'rotating'] as const
const PRINTED_QUERY = ['qb', 'redeem-code', 'printed'] as const
const STAFF_QUERY = ['qb', 'staff'] as const
/** The console asks for a new rotating code every minute; the server's lasts two. */
const ROTATE_EVERY = 60_000

/** A card of the right column (the board's white card with its title). */
function AsideCard({ title, tip, testId, children }: { title: string; tip?: ReactNode; testId: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${testId}-title`} data-testid={testId}
      className="bg-card flex flex-col items-start gap-2.5 rounded-xl border p-[18px]">
      <h2 className="flex items-center text-[17px] font-bold"><span id={`${testId}-title`}>{title}</span>
        {/* S0i: what the card is for, behind an ⓘ after its title. */}
        {tip && <InfoTip label={title} testId={`${testId}-tip`}>{tip}</InfoTip>}
      </h2>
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
      <CounterCode />
      <Staff />
      <Stock />
    </aside>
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
    <AsideCard title={t('prizes.counter.title')} tip={t('prizes.counter.text')} testId={PRIZES_IDS.counterCode}>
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
        <DialogContent onOpenAutoFocus={tipFreeAutoFocus} className="flex max-w-md flex-col items-center gap-4" data-testid={PRIZES_IDS.printedDialog}>
          <DialogTitle className="flex items-center self-start text-xl font-bold">{t('prizes.counter.printedTitle')}
            <InfoTip label={t('prizes.counter.printedTitle')} testId="prizes-printed-tip">{t('prizes.counter.printedText')}</InfoTip>
          </DialogTitle>
          <DialogDescription className="sr-only">{t('prizes.counter.printedText')}</DialogDescription>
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
        <DialogTitle className="text-3xl font-bold">{t('prizes.counter.fullscreenTitle')}</DialogTitle>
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
      {/* Two lines of the sentence's own size while it is read: it takes two in this column (2026-12-20: the link
          under it moved down 31 px when it came). */}
      {staff.isPending ? (
        // The usual line (nobody yet) unseen, holding its height in every language, a grey bar over it.
        <p className="relative text-sm leading-relaxed" aria-hidden data-testid="counter-staff-line">
          <span className="invisible">{t('prizes.staff.none')}</span>
          <span className="absolute inset-x-0 top-0 flex h-[1lh] items-center"><Skeleton className="h-3.5 w-[85%]" /></span>
        </p>
      ) : (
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
      {/* A line of the text's own height while it is read (2026-12-20: the card grew 6 px when it came). */}
      {stock.isPending ? (
        <p className="relative text-sm" aria-hidden data-testid="counter-stock-none">
          <span className="invisible">{t('prizes.stock.none')}</span>
          <span className="absolute inset-x-0 top-0 flex h-[1lh] items-center"><Skeleton className="h-3.5 w-[70%]" /></span>
        </p>
      ) : (stock.data ?? []).length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="counter-stock-none">{t('prizes.stock.none')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {stock.data!.map((row) => (
            // The prize at the left, what is left of it at the right in tabular digits (需求方 2026-12-20: counts end
            // on one edge).
            <li key={row.publicationId} data-testid={PRIZES_IDS.stockRow} data-publication={row.publicationId}
              className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">{prizeNamed(row.prizeName, row.prize) ?? row.publicationName}</span>
              <span className="shrink-0 text-end whitespace-nowrap tabular-nums" data-testid={PRIZES_IDS.stockLeft}>
                {t('prizes.stock.left', { left: n(Math.max(0, row.maxWinners - row.winners)), max: n(row.maxWinners) })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AsideCard>
  )
}
