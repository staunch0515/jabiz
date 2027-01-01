import { i18n, listIdentities, useAuth } from '@jabiz/client'
import { cn, oidcProviderName, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { Avatar } from '../avatar/Avatar'
import { CERTIFICATIONS_QUERY } from '../certificates/CertificatesPart'
import { useMySponsor, useSponsorFigures } from '../mysponsor/api'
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
 * the avatar of a head. At the top the initial (48 px, to the profile), the name (18 px, 800), the account's address
 * (the requester, 2027-01-02: someone with several accounts sees which one this is), when the taker joined, and a line
 * of three numbers (Kudos, prizes to collect, achievements; a new taker's are 0, ⑦c); the rows of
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

/** Apple's "Hide My Email": an address made up by Apple, which tells its owner nothing. */
const HIDDEN_ADDRESS = /@privaterelay\.appleid\.com$/i

function DrawerRow({ row, prizes }: { row: MeRow; prizes?: number }) {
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
      {/* Board ⑭ (v289): the prizes to collect are a tag on the row, not a number at the top. */}
      {row.key === 'prizes' && !!prizes && (
        <span className="bg-qb-reward/15 text-qb-reward-foreground ml-auto flex h-(--x-drawer-tag) shrink-0 items-center rounded-full px-2.5 text-(length:--x-drawer-tag-text) font-bold"
          data-testid="drawer-prizes-tag">
          {t('frame.drawer.toClaim', { count: prizes })}
        </span>
      )}
    </FrameLink>
  )
}

/** One of the numbers at the top: the number bold, its name grey, leading to its page. */
function Count({ to, value, name, testId }: { to: string; value: number | string | undefined; name: string; testId: string }) {
  // While the number is read: its name with a grey number, where the link will be (2026-12-20: the three appeared
  // together and, wrapped in the narrow column, pushed the rows under them down 40 px).
  if (value === undefined) {
    return (
      <span className="text-muted-foreground" data-testid={testId}>
        <Skeleton aria-hidden className="inline-block h-3.5 w-[2ch] align-middle motion-reduce:animate-none" /> {name}
      </span>
    )
  }
  return (
    <FrameLink to={to} data-testid={testId}
      className="text-muted-foreground outline-none hover:underline focus-visible:underline">
      <b className="text-foreground tabular-nums">{value}</b> {name}
    </FrameLink>
  )
}

/**
 * What ⑭ shows besides its rows, read once for the drawer and for the left column of a wide screen (T5): the name, when
 * the taker joined, the three numbers, the Sponsor account and its live publications, and which short rows apply.
 * `enabled` false (the drawer closed) reads only what the frame reads anyway.
 */
export function useDrawerFacts(enabled: boolean) {
  const { email } = useAuth()
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  const sponsorQuery = useMySponsor()
  const sponsor = sponsorQuery.data
  // The top bar's avatar reads the same figures (shared, five minutes): "进行中 N" and the funds that are short.
  const figures = useSponsorFigures(enabled)
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf, enabled, retry: false })
  const certificates = useQuery({ queryKey: CERTIFICATIONS_QUERY, queryFn: () => readCertificates(TAKER_CERTIFICATES),
    enabled })
  const prizes = useOpenPrizes(enabled)
  const kudos = useKudosAtHand(enabled)
  // An address that does not say whose account this is (none, or Apple's made-up one): how the account signs in does.
  const identities = useQuery({ queryKey: ['qb', 'identities'], queryFn: listIdentities, retry: false,
    enabled: enabled && (!email || HIDDEN_ADDRESS.test(email)) })
  const providers = (identities.data ?? []).map((each) => oidcProviderName(each) ?? each.provider).filter(Boolean)
  const shown = (only?: 'sponsor' | 'notSponsor' | 'staff') => {
    if (!only) return true
    if (only === 'sponsor') return !!sponsor
    // Until the account is read nobody is offered to become a Sponsor (a Sponsor would see it flash).
    if (only === 'notSponsor') return sponsorQuery.isSuccess && !sponsor
    return !!staff.data
  }
  return {
    name: profile.data?.displayName || email || '',
    /** The signed-in account's own address, from its session: never another's, and on no public page. */
    email,
    signsInWith: providers.length > 0 ? new Intl.ListFormat(i18n.language).format(providers as string[]) : null,
    joined: joinedMonth(profile.data?.createdAt, i18n.language),
    kudos,
    prizes,
    achievements: certificates.data?.filter((certificate) => !certificate.revokedAt).length,
    live: figures.data?.live ?? 0,
    fundsShort: (figures.data?.fundsShort ?? 0) > 0,
    more: DRAWER_MORE.filter((row) => shown(row.only)),
    /** One of the Sponsor's two rows will come: its place is kept while the account is read (2026-12-20). */
    sponsorPending: sponsorQuery.isPending,
  }
}

export type DrawerFacts = ReturnType<typeof useDrawerFacts>

/**
 * ⑭'s header: the initial (48 px, to the profile), the name (18 px, 800), the account's address (whole, on a second
 * line if need be), when the taker joined (14 px grey) and the line of three numbers (14 px, 14 apart; a new taker's are 0, ⑦c). `testPrefix` names it in the drawer or the rail.
 */
export function DrawerHead({ facts, testPrefix }: { facts: DrawerFacts; testPrefix: 'drawer' | 'side-rail' }) {
  const { t } = useTranslation(APP)
  const [home, kudosRow, , , achievementsRow] = DRAWER_ROWS
  return (
    <>
      <FrameLink to={home.path} aria-label={t(home.title)} data-testid={`${testPrefix}-avatar`}
        className="focus-visible:ring-ring w-fit rounded-full outline-none focus-visible:ring-2">
        <Avatar className="size-(--x-drawer-avatar) text-(length:--x-drawer-name)" />
      </FrameLink>
      <div className="flex min-w-0 flex-col">
        {/* Each line keeps its height while the profile is read (2026-12-20: the rows under them moved). */}
        <p className="min-h-6 truncate text-(length:--x-drawer-name) leading-6 font-extrabold" data-testid={`${testPrefix}-name`}>{facts.name}</p>
        {facts.email && facts.email !== facts.name && (
          <p className="text-muted-foreground text-sm leading-5 wrap-anywhere" data-testid={`${testPrefix}-email`}>{facts.email}</p>
        )}
        {facts.signsInWith && (
          <p className="text-muted-foreground text-sm leading-5" data-testid={`${testPrefix}-signs-in-with`}>
            {t('frame.drawer.signsInWith', { names: facts.signsInWith })}
          </p>
        )}
        <p className="text-muted-foreground min-h-5 truncate text-sm leading-5" data-testid={`${testPrefix}-joined`}>
          {facts.joined && t('frame.drawer.joined', { date: facts.joined })}
        </p>
      </div>
      <div className="flex min-h-5 flex-wrap gap-x-3.5 gap-y-1 text-sm leading-5" data-testid={`${testPrefix}-counts`}>
        <Count to={kudosRow.path} value={facts.kudos} name={t('frame.drawer.numbers.kudos')} testId={`${testPrefix}-count-kudos`} />
        <Count to={achievementsRow.path} value={facts.achievements}
          name={t('frame.drawer.numbers.achievements', { count: facts.achievements ?? 0 })} testId={`${testPrefix}-count-achievements`} />
      </div>
    </>
  )
}

/**
 * ⑭'s short rows (15 px, 600, no icon; a Sponsor's account with "进行中 N") and, pushed to the foot, signing out.
 * `inset` is the rows' padding at the sides (the drawer's 18 px, the rail's pill inset).
 */
export function DrawerMore({ facts, testPrefix, inset, onSignOut }: { facts: DrawerFacts
  testPrefix: 'drawer' | 'side-rail'; inset: string; onSignOut?: () => void }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const signOut = useSignOut()
  const row = cn('focus-visible:ring-ring hover:bg-accent flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-inset',
    inset, 'py-2.5 text-[15px] leading-5 font-semibold')
  return (
    <>
      {facts.more.map((more) => (
        <FrameLink key={more.key} to={more.path} data-testid={`${testPrefix}-${more.key}`} className={cn(row, 'gap-2')}>
          {more.ns === 'qb' ? tQb(more.title) : t(more.title)}
          {more.key === 'my-sponsor' && facts.live > 0 && (
            <span className="bg-primary/10 text-primary rounded-full px-2 text-xs leading-5 font-bold" data-testid={`${testPrefix}-sponsor-live`}>
              {t('frame.drawer.more.live', { count: facts.live })}
            </span>
          )}
          {/* Board ⑭b (v291): a publication short of funds, a red pill after 「进行中 N」; gone once funds suffice. */}
          {more.key === 'my-sponsor' && facts.fundsShort && (
            <span className="bg-destructive/10 text-destructive inline-flex items-center gap-1 rounded-full px-2 text-xs leading-5 font-bold"
              data-testid={`${testPrefix}-sponsor-funds-short`}>
              <span aria-hidden className="bg-destructive size-1.5 rounded-full" />
              {t('frame.drawer.more.fundsShort')}
            </span>
          )}
        </FrameLink>
      ))}
      {facts.sponsorPending && (
        <div aria-hidden className={cn(row, 'hover:bg-transparent')} data-testid={`${testPrefix}-more-placeholder`}>
          <span className="flex h-5 items-center"><Skeleton className="h-3.5 w-24 motion-reduce:animate-none" /></span>
        </div>
      )}
      {/* ⑭: signing out at the foot, no divider before it. */}
      <button type="button" data-testid={`${testPrefix}-sign-out`} className={cn(row, 'mt-auto text-left')}
        onClick={() => { onSignOut?.(); signOut() }}>
        {tQb('signOut')}
      </button>
    </>
  )
}

function Drawer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(APP)
  const facts = useDrawerFacts(open)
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
          <DrawerHead facts={facts} testPrefix="drawer" />
        </SheetHeader>
        <nav aria-label={t('frame.drawer.title')} className="mt-4.5 flex flex-1 flex-col">
          {DRAWER_ROWS.map((row) => <DrawerRow key={row.key} row={row} prizes={facts.prizes} />)}
          <div aria-hidden className="mx-(--x-drawer-side) my-2.5 border-t" />
          <DrawerMore facts={facts} testPrefix="drawer" inset="px-(--x-drawer-side)" onSignOut={() => onOpenChange(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  )
}
