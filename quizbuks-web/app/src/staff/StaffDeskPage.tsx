import { Alert, AlertDescription, AlertTitle, Button, notify, PageState } from '@jabiz/ui'
import { formatWhen } from '../qb/when'
import { EmptyState } from '../frame/EmptyState'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Gift, X } from 'lucide-react'
import QRCode from 'qrcode'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { CustomerPass } from '../pass/PassCounter'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { playSound } from '../qb/sound'
import {
  CODE_QUERY,
  confirmClaim,
  COUNTER_QUERY,
  declineClaim,
  issueCode,
  notStaff,
  readCounter,
  readStaffOf,
  redeemLink,
  STAFF_QUERY,
} from './api'
import './messages'
import { AreaHeader } from '../frame/AreaHeader'
import '../frame/messages'

/** The page asks for a new rotating code every minute, as the sponsor's console does; the server's lasts two. */
const ROTATE_EVERY = 60_000
/** How often the claims and the day's prizes are read while the page is open. */
const POLL_EVERY = 5_000

/** The start of the device's day, for the list of what was collected today. */
function startOfToday(): string {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  return day.toISOString()
}

/**
 * The code as an SVG image URL for `<img>` (the CSP allows `data:` images); drawn here, nothing asked of a server. With
 * the standard's quiet zone of four modules: the screen's dark edge comes right up to the image (Q52b).
 */
async function qrImageUrl(link: string): Promise<string> {
  const svg = await QRCode.toString(link, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** The sponsor's rotating code, in the staff member's name: renewed every minute. */
function RotatingCode() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const code = useQuery({ queryKey: CODE_QUERY, refetchInterval: ROTATE_EVERY, refetchIntervalInBackground: false,
    staleTime: ROTATE_EVERY,
    queryFn: async () => {
      try {
        return await issueCode()
      } catch (error) {
        // Removed from the staff meanwhile: the page reads the place again and says so.
        if (notStaff(error)) void queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
        throw error
      }
    } })
  const link = code.data ? redeemLink(code.data.redeemKey) : null
  const image = useQuery({ queryKey: ['staff-qr', link], queryFn: () => qrImageUrl(link!), enabled: !!link,
    staleTime: Infinity })
  if (code.isError) {
    return <PageState kind="error" description={problemText(code.error)}
      action={<Button variant="outline" onClick={() => void code.refetch()}>{tQb('retry')}</Button>} />
  }
  return (
    <section className="border-border -mx-4 flex flex-col items-center gap-3 border-y px-4 py-4" aria-labelledby="staff-code-title"
      data-testid="staff-code">
      <h2 id="staff-code-title" className="text-[20px] leading-6 font-extrabold">{t('staff.codeTitle')}</h2>
      {image.data && link ? (
        // The image carries its own light background: it stays scannable in the dark appearance.
        <img src={image.data} alt={t('staff.codeAlt')} width={300} height={300} className="rounded-md"
          data-testid="staff-code-image" />
      ) : image.isError ? (
        <p role="alert" className="text-destructive text-sm">{t('staff.qrFailed')}</p>
      ) : (
        <div className="bg-muted size-[300px] animate-pulse rounded-md" aria-hidden />
      )}
      {link && <p className="text-muted-foreground text-center text-[13px] leading-4 break-all" data-testid="staff-code-link">{link}</p>}
      <p className="text-muted-foreground text-[13px] leading-4">
        {code.data?.expiresAt ? t('staff.codeUntil', { time: formatWhen(code.data.expiresAt) }) : ''}
      </p>
    </section>
  )
}

/** The claims from the sponsor's printed code: the person at the counter, or not. */
function Claims() {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const claims = useQuery({ queryKey: [...COUNTER_QUERY, 'claims'], queryFn: () => readCounter({ status: 'CLAIMED' }),
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  const answer = useMutation({
    mutationFn: ({ redemptionId, confirm }: { redemptionId: string; confirm: boolean }) =>
      confirm ? confirmClaim(redemptionId) : declineClaim(redemptionId),
    onSuccess: async (_output, { confirm }) => {
      notify.success(t(confirm ? 'staff.confirmed' : 'staff.declined'))
      if (confirm) playSound('reward')
      await queryClient.invalidateQueries({ queryKey: COUNTER_QUERY })
    },
    onError: async (error) => {
      notify.error(problemText(error))
      await queryClient.invalidateQueries({ queryKey: COUNTER_QUERY })
      if (notStaff(error)) await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
  })
  // A claim past its time to confirm is due again (the server refuses confirming it): the time is the reading's, so
  // the list is pure in the render and moves with each poll.
  const now = claims.dataUpdatedAt
  const items = (claims.data ?? []).filter((row) => !row.confirmBy || new Date(row.confirmBy).getTime() > now)
  return (
    <section className="flex flex-col gap-2" aria-labelledby="staff-claims-title" data-testid="staff-claims">
      <h2 id="staff-claims-title" className="text-[20px] leading-6 font-extrabold">{t('staff.claimsTitle')}</h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('staff.claimsNone')}</p>
      ) : (
        <ul className="border-border -mx-4 flex flex-col border-t">
          {items.map((row) => (
            <li key={row.redemptionId} className="border-border flex flex-col gap-2 border-b px-4 py-3 text-[15px] leading-5" data-testid="staff-claim"
              data-id={row.redemptionId}>
              <span className="flex flex-wrap items-center gap-2">
                <Gift aria-hidden className="text-primary size-4" />
                <span className="font-mono font-semibold">{row.code}</span>
                <span>{row.takerName ?? '?'}</span>
              </span>
              <span className="whitespace-pre-line text-sm">{row.description}</span>
              {row.confirmBy && (
                <span className="text-muted-foreground text-[13px] leading-4">
                  {t('staff.claimBy', { time: formatWhen(row.confirmBy) })}
                </span>
              )}
              <span className="flex gap-2">
                <Button size="sm" disabled={answer.isPending} data-testid="staff-claim-confirm"
                  onClick={() => answer.mutate({ redemptionId: row.redemptionId, confirm: true })}>
                  <Check aria-hidden />
                  {t('staff.confirm')}
                </Button>
                <Button size="sm" variant="outline" disabled={answer.isPending} data-testid="staff-claim-decline"
                  onClick={() => answer.mutate({ redemptionId: row.redemptionId, confirm: false })}>
                  <X aria-hidden />
                  {t('staff.decline')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The prizes the staff member handed over today, as they happen (the day is the device's, read at each poll). */
function Today() {
  const { t } = useTranslation(APP)
  const today = useQuery({ queryKey: [...COUNTER_QUERY, 'today'],
    queryFn: () => readCounter({ status: 'REDEEMED', since: startOfToday() }),
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  const items = today.data ?? []
  return (
    <section className="flex flex-col gap-2" aria-labelledby="staff-today-title" data-testid="staff-today">
      <h2 id="staff-today-title" className="text-[20px] leading-6 font-extrabold">{t('staff.todayTitle')}</h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('staff.todayNone')}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {items.map((row) => (
            <li key={row.redemptionId} className="flex flex-wrap gap-2" data-testid="staff-today-item">
              <span className="font-mono">{row.code}</span>
              <span>{row.takerName ?? '?'}</span>
              <span className="text-muted-foreground">{row.redeemedAt ? formatWhen(row.redeemedAt) : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * The counter (docs/quizbuks/plans/Q39-sponsor-staff.md): a staff member hands out the sponsor's prizes with their
 * own phone. The sponsor's rotating code in their name, the claims from the sponsor's printed code, and what they
 * handed over today. Someone on no staff (removed meanwhile) is told so.
 */
export function StaffDeskPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  if (place.isPending) return <PageState kind="loading" />
  if (place.isError && !notStaff(place.error)) {
    return <PageState kind="error" description={problemText(place.error)}
      action={<Button variant="outline" onClick={() => void place.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!place.data) {
    return <EmptyState titleAs="h1" title={t('staff.notStaffTitle')} description={t('staff.notStaff')}
      action={<Link to="/account/id" className="underline underline-offset-4">{t('staff.toAccount')}</Link>} />
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="staff-title" data-testid="staff-desk">
      <AreaHeader area="me" id="staff-title"
        title={t('staff.deskTitle', { sponsor: place.data.sponsorCompany ?? t('staff.theSponsor') })} />
      <Alert>
        <Gift aria-hidden />
        <AlertTitle className="sr-only">{t('staff.codeTitle')}</AlertTitle>
        <AlertDescription>{t('staff.deskIntro')}</AlertDescription>
      </Alert>
      <RotatingCode />
      {/* Q89c: the other way round: the customer shows their pass. */}
      <CustomerPass />
      <Claims />
      <Today />
    </section>
  )
}
