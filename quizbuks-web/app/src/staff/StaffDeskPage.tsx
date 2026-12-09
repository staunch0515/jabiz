import { Button, notify, PageState, PageTabs } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronRight, Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { EntityLead } from '../frame/PageLead'
import { Bone, Loading, RowPlaceholder } from '../frame/Placeholder'
import '../frame/messages'
import { APP } from '../messages'
import { CustomerPass } from '../pass/PassCounter'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { problemText } from '../qb/problems'
import { useLocation } from '../qb/router'
import { playSound } from '../qb/sound'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import {
  CODE_QUERY,
  confirmClaim,
  COUNTER_QUERY,
  declineClaim,
  HANDLED_PATH,
  HANDLED_QUERY,
  issueCode,
  notStaff,
  readCounter,
  readHandled,
  readHandledTotals,
  readStaffOf,
  redeemLink,
  STAFF_PATH,
  STAFF_QUERY,
  type CounterPrize,
  type PassRead,
} from './api'
import { timeOfDay } from './format'
import { qrImageUrl } from './qr'
import './messages'

/** The page asks for a new rotating code every minute, as the sponsor's console does; the server's lasts two. */
const ROTATE_EVERY = 60_000
/** How often the claims and the day's prizes are read while the page is open. */
const POLL_EVERY = 5_000
/** The day's prizes the "今天" tab lists (its count is the server's; the whole list is ㊼'s). */
const TODAY_ROWS = 50

/** The desk's tabs (㊱), in their order; the one shown is the address's `?tab=`, the code when none. */
export const DESK_TABS = ['code', 'look', 'pending', 'today'] as const
export type DeskTab = (typeof DESK_TABS)[number]

/** The desk at a tab. */
export function deskPath(tab: DeskTab): string {
  return `${STAFF_PATH}?tab=${tab}`
}

function tabOf(search: string): DeskTab {
  const tab = new URLSearchParams(search).get('tab')
  return (DESK_TABS as readonly string[]).includes(tab ?? '') ? tab as DeskTab : 'code'
}

/** The deployment's zone the server counts its days by, for the times shown. */
function useZone(enabled: boolean): string | undefined {
  const totals = useQuery({ queryKey: [...HANDLED_QUERY, 'totals'], queryFn: readHandledTotals, enabled })
  return totals.data?.zone
}

/** "柜台码": the sponsor's rotating code in the staff member's name, renewed every minute (decision 5: no button). */
function CodeTab() {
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
    <div className="flex flex-col items-center gap-2 pt-4 text-center" data-testid="staff-code">
      {image.data && link ? (
        // The image carries its own light background: it stays scannable in the dark appearance. The link rides on
        // it for the end-to-end tests, which open it as a Taker's camera would.
        // ㊱: framed as the board draws it, a box of 16 px corners with the boards' outline line.
        <img src={image.data} alt={t('staff.desk.codeAlt')} width={280} height={280}
          className="rounded-[16px] border border-(--qb-outline)"
          data-link={link} data-testid="staff-code-image" />
      ) : image.isError ? (
        <p role="alert" className="text-destructive text-sm">{t('staff.desk.qrFailed')}</p>
      ) : (
        <Loading><Bone.Media className="aspect-square w-[280px] rounded-[16px]" /></Loading>
      )}
      <p className="mt-2 text-lg leading-6 font-extrabold" data-testid="staff-code-ask">{t('staff.desk.codeAsk')}</p>
      <p className="text-muted-foreground text-sm">{t('staff.desk.codeDirect')}</p>
      <p className="text-muted-foreground text-sm">{t('staff.desk.codeRotates')}</p>
    </div>
  )
}

/** The claims from the sponsor's printed code, read for the tab's count as well as its list. */
function useClaims(enabled: boolean) {
  const claims = useQuery({ queryKey: [...COUNTER_QUERY, 'claims'], queryFn: () => readCounter({ status: 'CLAIMED' }),
    enabled, refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  // A claim past its time to confirm is due again (the server refuses confirming it): the time is the reading's, so
  // the list is pure in the render and moves with each poll.
  const now = claims.dataUpdatedAt
  const items = (claims.data ?? []).filter((row) => !row.confirmBy || new Date(row.confirmBy).getTime() > now)
  return { claims, items, now }
}

/** "待确认": the claims from the sponsor's printed code, the person at the counter, or not. */
function PendingTab({ items, now, pending, zone }: {
  items: CounterPrize[]
  now: number
  pending: boolean
  zone: string | undefined
}) {
  const { t, i18n } = useTranslation(APP)
  const queryClient = useQueryClient()
  const answer = useMutation({
    mutationFn: ({ redemptionId, confirm }: { redemptionId: string; confirm: boolean }) =>
      confirm ? confirmClaim(redemptionId) : declineClaim(redemptionId),
    onSuccess: async (_output, { confirm }) => {
      notify.success(t(confirm ? 'staff.desk.confirmed' : 'staff.desk.declined'))
      if (confirm) playSound('reward')
      await queryClient.invalidateQueries({ queryKey: COUNTER_QUERY })
      await queryClient.invalidateQueries({ queryKey: HANDLED_QUERY })
    },
    onError: async (error) => {
      notify.error(problemText(error))
      await queryClient.invalidateQueries({ queryKey: COUNTER_QUERY })
      if (notStaff(error)) await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
  })
  if (pending) return <Loading><RowPlaceholder count={2} /></Loading>
  return (
    <div className="flex flex-col gap-3 pt-3" data-testid="staff-claims">
      <p className="text-muted-foreground text-sm" data-testid="staff-claims-intro">{t('staff.desk.pendingIntro')}</p>
      {items.length === 0 ? (
        <EmptyState title={t('staff.desk.pendingNone')} description={t('staff.desk.pendingNoneText')}
          data-testid="staff-claims-none" />
      ) : (
        <ul className="border-border -mx-4 flex flex-col border-t">
          {items.map((row) => {
            const minutes = row.confirmBy
              ? Math.max(1, Math.ceil((new Date(row.confirmBy).getTime() - now) / 60_000)) : null
            return (
              <li key={row.redemptionId} className="border-border flex flex-col gap-3 border-b px-4 py-3"
                data-testid="staff-claim" data-id={row.redemptionId}>
                <div className="flex items-start gap-3">
                  <Gift aria-hidden className="text-qb-reward-foreground mt-0.5 size-5 shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-base leading-5 font-bold whitespace-pre-line" data-testid="staff-claim-prize">
                      {row.prizeName ?? row.description}
                    </span>
                    <span className="text-muted-foreground text-[13px] leading-4" data-testid="staff-claim-taker">
                      {t('staff.desk.pendingTaker', { name: row.takerName ?? '?',
                        time: timeOfDay(row.claimedAt, i18n.language, zone) })}
                    </span>
                  </div>
                  {minutes != null && (
                    <span className="text-warning shrink-0 text-[13px] font-bold" data-testid="staff-claim-left">
                      {t('staff.desk.pendingLeft', { count: minutes })}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="h-10 flex-1 rounded-full font-bold" disabled={answer.isPending}
                    data-testid="staff-claim-decline"
                    onClick={() => answer.mutate({ redemptionId: row.redemptionId, confirm: false })}>
                    {t('staff.desk.decline')}
                  </Button>
                  <Button className="h-10 flex-[2] rounded-full font-bold" disabled={answer.isPending}
                    data-testid="staff-claim-confirm"
                    onClick={() => answer.mutate({ redemptionId: row.redemptionId, confirm: true })}>
                    {t('staff.desk.confirm')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** "今天": what the staff member handed over today, by the deployment's day, and the way to the whole record (㊼). */
function TodayTab({ zone }: { zone: string | undefined }) {
  const { t, i18n } = useTranslation(APP)
  const today = useQuery({ queryKey: [...HANDLED_QUERY, 'list', 'TODAY', 'desk'],
    queryFn: () => readHandled('TODAY', 0, TODAY_ROWS),
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  let body
  if (today.isPending) body = <Loading><RowPlaceholder count={3} /></Loading>
  else if (today.isError) body = <p role="alert" className="text-destructive text-sm">{problemText(today.error)}</p>
  else if (today.data.items.length === 0) {
    body = <EmptyState title={t('staff.desk.todayNone')} data-testid="staff-today-none" />
  } else {
    body = (
      <ul className="-mx-4 flex flex-col">
        {today.data.items.map((row) => (
          <li key={row.redemptionId} className="border-border flex items-center gap-3 border-b px-4 py-3 text-[15px]"
            data-testid="staff-today-item">
            <Check aria-hidden className="text-primary size-5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{row.prizeName ?? row.description}</span>
            <span className="text-muted-foreground shrink-0 text-[13px] tabular-nums">
              {timeOfDay(row.redeemedAt, i18n.language, zone)}
            </span>
          </li>
        ))}
      </ul>
    )
  }
  return (
    // ㊱'s 今天 tab: a small grey line over the rows, which are in the regular weight.
    <div className="flex flex-col pt-3" data-testid="staff-today">
      {today.data && (
        <h2 className="text-muted-foreground pb-1 text-[13px] font-normal" data-testid="staff-today-title">
          {t('staff.desk.todayTitle', { count: today.data.total })}
        </h2>
      )}
      {body}
      <FrameLink to={HANDLED_PATH} data-testid="staff-handled-link"
        className="border-border text-foreground -mx-4 flex h-13 items-center justify-between border-b px-4 text-[15px] font-bold no-underline">
        {t('staff.desk.handledLink')}
        <ChevronRight aria-hidden className="text-muted-foreground size-5" />
      </FrameLink>
    </div>
  )
}

/**
 * The counter (board ㊱; docs/quizbuks/plans/impl/Q121e.md §1): a staff member hands out the sponsor's prizes with
 * their own phone. The first row is the Sponsor; under it four tabs, in the address's `?tab=`: the rotating code, a
 * Taker's pass read (㊱b), the claims from the printed code with their count, and what was handed over today. A pass
 * scanned (`/pass/<key>`) shows the same desk at "查领奖码", read (`initialRead`). Someone on no staff (removed
 * meanwhile) is told so.
 */
export function StaffDesk({ initialRead = null, onReadCleared }: {
  initialRead?: PassRead | null
  onReadCleared?: () => void
}) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { search } = useLocation()
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  const onStaff = !!place.data
  const { claims, items, now } = useClaims(onStaff)
  const zone = useZone(onStaff)
  if (place.isPending) {
    return (
      <Loading className="gap-4" data-testid="staff-desk-loading">
        <div className="flex items-center gap-2">
          <Bone.Circle className="size-13" />
          <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={55} title /><Bone.Bar width={30} /></div>
        </div>
        <Bone.Bar width={100} />
        <Bone.Media className="mx-auto aspect-square w-[280px] rounded-2xl" />
      </Loading>
    )
  }
  if (place.isError && !notStaff(place.error)) {
    return <PageState kind="error" description={problemText(place.error)}
      action={<Button variant="outline" onClick={() => void place.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!place.data) {
    return <EmptyState titleAs="h1" title={t('staff.notStaffTitle')} description={t('staff.notStaff')}
      action={{ label: t('staff.toAccount'), to: '/account/id', testId: 'staff-to-account' }} />
  }
  const tab: DeskTab = initialRead ? 'look' : tabOf(search)
  const count = items.length
  const name = place.data.sponsorCompany ?? t('staff.theSponsor')
  const tabs = (
    <PageTabs label={t('staff.desk.tabsLabel')} indicator="label" fill current={tab}
      tabs={DESK_TABS.map((key) => ({ key, path: deskPath(key), label: t(`staff.desk.tabs.${key}`),
        // The number of claims waiting, as a pill (the requester 2026-12-04).
        badge: key === 'pending' ? count : undefined }))}
      renderLink={(item, props) => (
        <FrameLink to={item.path} replace {...props} data-testid={`staff-tab-${item.key}`} />
      )} />
  )
  return (
    <section className="flex flex-col" aria-labelledby="staff-title" data-testid="staff-desk" data-tab={tab}>
      <EntityLead id="staff-title" name={name} note={t('staff.desk.note')}
        avatar={<SponsorPicture avatar={place.data.sponsorAvatar} name={name} className="size-full text-lg" />}
        to={place.data.sponsorHandle ? sponsorPagePath(place.data.sponsorHandle) : undefined}
        tabs={tabs} />
      <div className="pt-2">
        {tab === 'code' && <CodeTab />}
        {tab === 'look' && <div className="pt-4"><CustomerPass initialRead={initialRead} onCleared={onReadCleared} /></div>}
        {tab === 'pending' && <PendingTab items={items} now={now} pending={claims.isPending} zone={zone} />}
        {tab === 'today' && <TodayTab zone={zone} />}
      </div>
    </section>
  )
}

/** The desk's own page (`/staff`). */
export function StaffDeskPage() {
  return <StaffDesk />
}
