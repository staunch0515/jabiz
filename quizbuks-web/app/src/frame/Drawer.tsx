import { i18n, useAuth } from '@jabiz/client'
import { cn, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { Avatar } from '../avatar/Avatar'
import { CERTIFICATIONS_QUERY } from '../certificates/CertificatesPart'
import { MY_SPONSOR_QUERY, readFigures, useMySponsor } from '../mysponsor/api'
import { PROFILE_QUERY } from '../pages/ProfileForm'
import { readMyProfile } from '../qb/api'
import { readCertificates, TAKER_CERTIFICATES } from '../qb/certificates'
import { QB } from '../qb/messages'
import { readStaffOf, STAFF_QUERY } from '../staff/api'
import { readWallet, WALLET_SUMMARY_QUERY } from '../wallet/api'
import { DRAWER_MORE, DRAWER_ROWS, type MeRow } from './areas'
import { FrameLink } from './FrameLink'
import { useOpenPrizes } from './prizes'
import { useSignOut } from './signOut'
import { xspecVariables } from './xspec'
import './messages'

/*
 * The drawer of the taker app (Q113 §9.1 "侧边抽屉", §9.2; board ⑭ Drawer, Q122a): from the left, 300 px, opened by
 * the avatar of a head. At the top the initial (48 px, to the profile), the name (18 px, 800), when the taker joined,
 * and a line of three numbers (Kudos, prizes to collect, achievements; a new taker's are 0, ⑦c); the rows of
 * `DRAWER_ROWS` (54 px, the icon 22 and the text 19 px bold, 18 apart); under a divider the short rows of
 * `DRAWER_MORE` (15 px bold; a Sponsor's account says how many of their publications are live) and, at the foot,
 * signing out. A row followed closes it.
 */

const DrawerState = createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null)

/** The drawer's state, for the frame's avatars; null outside the frame (a head drawn alone in a test). */
export function useDrawer() {
  return useContext(DrawerState)
}

/** The drawer and its state, around the frame's pages. */
export function DrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const state = useMemo(() => ({ open, setOpen }), [open])
  return (
    <DrawerState.Provider value={state}>
      {children}
      <Drawer open={open} onOpenChange={setOpen} />
    </DrawerState.Provider>
  )
}

/** The taker's Kudos at hand as a bare number (the prototype's "100 学分"); undefined until read. */
export function useKudosAtHand(enabled = true): string | undefined {
  const wallet = useQuery({ queryKey: WALLET_SUMMARY_QUERY, queryFn: readWallet, enabled })
  const available = wallet.data ? Number(wallet.data.available) : undefined
  return available === undefined || Number.isNaN(available) ? undefined : available.toLocaleString()
}

const ROW = 'focus-visible:ring-ring hover:bg-accent flex shrink-0 items-center px-(--x-drawer-side) outline-none focus-visible:ring-2 focus-visible:ring-inset'

/** The month and year the taker joined, in the interface's language ("2026年6月"). */
export function joinedMonth(createdAt: string | null | undefined, language: string): string | null {
  if (!createdAt) return null
  const at = new Date(createdAt)
  if (Number.isNaN(at.getTime())) return null
  return new Intl.DateTimeFormat(language, { year: 'numeric', month: 'long' }).format(at)
}

function DrawerRow({ row }: { row: MeRow }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const Icon = row.icon
  return (
    <FrameLink to={row.path} data-testid={`drawer-${row.key}`}
      className={cn(ROW, 'h-(--x-drawer-row) gap-(--x-drawer-gap) text-(length:--x-drawer-text) leading-6 font-bold')}>
      <span aria-hidden className="flex size-6 shrink-0 items-center justify-center">
        <Icon className="size-(--x-drawer-icon)" strokeWidth={2} />
      </span>
      <span className="truncate">{row.ns === 'qb' ? tQb(row.title) : t(row.title)}</span>
    </FrameLink>
  )
}

/** One of the numbers at the top: the number bold, its name grey, leading to its page. */
function Count({ to, value, name, testId }: { to: string; value: number | string; name: string; testId: string }) {
  return (
    <FrameLink to={to} data-testid={testId}
      className="text-muted-foreground outline-none hover:underline focus-visible:underline">
      <b className="text-foreground tabular-nums">{value}</b> {name}
    </FrameLink>
  )
}

function Drawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { email } = useAuth()
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  const sponsorQuery = useMySponsor()
  const sponsor = sponsorQuery.data
  const approved = sponsor?.reviewStatus === 'APPROVED'
  // The header's Sponsor entry reads the same figures (shared, five minutes): "进行中 N" is the live publications.
  const figures = useQuery({ queryKey: [...MY_SPONSOR_QUERY, 'attention'], enabled: open && approved,
    staleTime: 5 * 60_000, queryFn: () => readFigures(new Date().toISOString()) })
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf, enabled: open, retry: false })
  const certificates = useQuery({ queryKey: CERTIFICATIONS_QUERY, queryFn: () => readCertificates(TAKER_CERTIFICATES),
    enabled: open })
  const prizes = useOpenPrizes(open)
  const kudos = useKudosAtHand(open)
  const signOut = useSignOut()
  const name = profile.data?.displayName || email || ''
  const joined = joinedMonth(profile.data?.createdAt, i18n.language)
  const achievements = certificates.data?.filter((certificate) => !certificate.revokedAt).length
  const live = figures.data?.live ?? 0
  const shown = (only?: 'sponsor' | 'notSponsor' | 'staff') => {
    if (!only) return true
    if (only === 'sponsor') return !!sponsor
    // Until the account is read nobody is offered to become a Sponsor (a Sponsor would see it flash).
    if (only === 'notSponsor') return sponsorQuery.isSuccess && !sponsor
    return !!staff.data
  }
  const [home, kudosRow, prizesRow, , achievementsRow] = DRAWER_ROWS
  // A link followed in the drawer closes it, whichever row it was.
  const closeOnLink = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('a[href]')) onOpenChange(false)
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* The sheet is drawn at the end of the document, outside the frame: the spec's variables are given again. */}
      {/* No close button (the prototype's): tapping outside or Escape closes it, as a link followed does. */}
      <SheetContent side="left" showCloseButton={false}
        className="w-(--x-drawer) gap-0 overflow-y-auto p-0 pt-(--x-drawer-top) pb-5 sm:max-w-(--x-drawer)"
        style={xspecVariables()} data-testid="drawer" onClick={closeOnLink}>
        <SheetHeader className="gap-2 p-0 px-(--x-drawer-side)">
          <SheetTitle className="sr-only">{t('frame.drawer.title')}</SheetTitle>
          <SheetDescription className="sr-only">{t('frame.drawer.account')}</SheetDescription>
          <FrameLink to={home.path} aria-label={t(home.title)} data-testid="drawer-avatar"
            className="focus-visible:ring-ring w-fit rounded-full outline-none focus-visible:ring-2">
            <Avatar className="size-(--x-drawer-avatar) text-(length:--x-drawer-name)" />
          </FrameLink>
          <div className="flex min-w-0 flex-col">
            <p className="truncate text-(length:--x-drawer-name) leading-6 font-extrabold" data-testid="drawer-name">{name}</p>
            {joined && (
              <p className="text-muted-foreground truncate text-sm leading-5" data-testid="drawer-joined">
                {t('frame.drawer.joined', { date: joined })}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-sm leading-5" data-testid="drawer-counts">
            {kudos !== undefined && (
              <Count to={kudosRow.path} value={kudos} name={t('frame.drawer.numbers.kudos')} testId="drawer-count-kudos" />
            )}
            {prizes !== undefined && (
              <Count to={prizesRow.path} value={prizes} name={t('frame.drawer.numbers.prizes')} testId="drawer-count-prizes" />
            )}
            {achievements !== undefined && (
              <Count to={achievementsRow.path} value={achievements}
                name={t('frame.drawer.numbers.achievements', { count: achievements })} testId="drawer-count-achievements" />
            )}
          </div>
        </SheetHeader>
        <nav aria-label={t('frame.drawer.title')} className="mt-4.5 flex flex-1 flex-col">
          {DRAWER_ROWS.map((row) => <DrawerRow key={row.key} row={row} />)}
          <div aria-hidden className="mx-(--x-drawer-side) my-2.5 border-t" />
          {DRAWER_MORE.filter((row) => shown(row.only)).map((row) => (
            <FrameLink key={row.key} to={row.path} data-testid={`drawer-${row.key}`}
              className={cn(ROW, 'gap-2 py-2.5 text-[15px] leading-5 font-semibold')}>
              {row.ns === 'qb' ? tQb(row.title) : t(row.title)}
              {row.key === 'my-sponsor' && live > 0 && (
                <span className="bg-primary/10 text-primary rounded-full px-2 text-xs leading-5 font-bold" data-testid="drawer-sponsor-live">
                  {t('frame.drawer.more.live', { count: live })}
                </span>
              )}
            </FrameLink>
          ))}
          {/* ⑭: signing out at the foot of the drawer, no divider before it. */}
          <button type="button" data-testid="drawer-sign-out"
            className={cn(ROW, 'mt-auto py-2.5 text-left text-[15px] leading-5 font-semibold')}
            onClick={() => { onOpenChange(false); signOut() }}>
            {tQb('signOut')}
          </button>
        </nav>
      </SheetContent>
    </Sheet>
  )
}
