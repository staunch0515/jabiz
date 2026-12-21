import { Button, cn } from '@jabiz/ui'
import { ArrowLeft } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { BrandMark } from '../qb/BrandMark'
import { QB } from '../qb/messages'
import { useSponsorFigures } from '../mysponsor/api'
import { ACCOUNT_PATH } from '../pages/accountPaths'
import { Avatar } from '../avatar/Avatar'
import { useLocation } from '../qb/router'
import { topLeftOf } from './areas'
import { BackButton } from './BackButton'
import { useDrawer } from './Drawer'
import { FrameLink } from './FrameLink'
import { nextScrollChrome, SHOWN } from './scrollChrome'
import { XSPEC } from './xspec'
import './messages'

/*
 * The heads of the taker app's pages (Q113 §9.1, P4): three kinds and no other. A first-level page (an area's own page
 * or one of its tabs) has the taker's avatar, the title and the page's icon buttons; the home has the mark in the
 * middle instead of a title. A page under another has the way back, the title and a line under it. A page that takes
 * the whole screen (answering) has only its own way out. All stick to the top, white at 85 % over the page blurred
 * under them, and on a phone leave with the scrolling (§9.1a, `scrollChrome.ts`).
 */

/** The platform's `md`: from this width on the frame is the wide one, whose heads never leave (§9.1a "宽屏"). */
const WIDE = '(min-width: 48rem)'

const ChromeOffset = createContext(0)

/** How far the heads are moved out by the scrolling (0 on a wide screen and at the top). */
export function useChromeOffset(): number {
  return useContext(ChromeOffset)
}

/** Follows the document's scrolling on a phone with the rule of `scrollChrome.ts`. */
function useScrollChromeOffset(): number {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    const wide = window.matchMedia?.(WIDE)
    let state = SHOWN
    const update = () => {
      state = wide?.matches ? SHOWN : nextScrollChrome(state, window.scrollY, performance.now())
      setOffset(state.offset)
    }
    window.addEventListener('scroll', update, { passive: true })
    wide?.addEventListener('change', update)
    return () => {
      window.removeEventListener('scroll', update)
      wide?.removeEventListener('change', update)
    }
  }, [])
  return offset
}

/** Whether a page draws its own head, so that the frame's own (the home's, a quiz's) stands back. */
const OwnHead = createContext<{ own: boolean; claim: () => () => void }>({ own: false, claim: () => () => {} })

/** The frame's part of the heads: the scrolling, and which head is the page's. */
export function HeadsProvider({ children }: { children: ReactNode }) {
  const offset = useScrollChromeOffset()
  const [claims, setClaims] = useState(0)
  const claim = useCallback(() => {
    setClaims((n) => n + 1)
    return () => setClaims((n) => n - 1)
  }, [])
  const own = useMemo(() => ({ own: claims > 0, claim }), [claims, claim])
  const [navClaims, setNavClaims] = useState(0)
  const hideNav = useCallback(() => {
    setNavClaims((n) => n + 1)
    return () => setNavClaims((n) => n - 1)
  }, [])
  const noNav = useMemo(() => ({ hidden: navClaims > 0, claim: hideNav }), [navClaims, hideNav])
  const [phoneClaims, setPhoneClaims] = useState(0)
  const hidePhoneNav = useCallback(() => {
    setPhoneClaims((n) => n + 1)
    return () => setPhoneClaims((n) => n - 1)
  }, [])
  const noPhoneNav = useMemo(() => ({ hidden: phoneClaims > 0, claim: hidePhoneNav }), [phoneClaims, hidePhoneNav])
  return (
    <ChromeOffset.Provider value={offset}>
      <OwnHead.Provider value={own}><NoNav.Provider value={noNav}>
        <NoPhoneNav.Provider value={noPhoneNav}>{children}</NoPhoneNav.Provider>
      </NoNav.Provider></OwnHead.Provider>
    </ChromeOffset.Provider>
  )
}

/** Whether the page shown stands without the app's navigation (T2: the official quiz's pages, ㊹b ㊹c). */
const NoNav = createContext<{ hidden: boolean; claim: () => () => void }>({ hidden: false, claim: () => () => {} })

/** Whether the page shown leaves out a phone's bottom menu and scan button only (T5: the start page ②). */
const NoPhoneNav = createContext<{ hidden: boolean; claim: () => () => void }>({ hidden: false, claim: () => () => {} })

/** Whether the page shown asked to stand without a phone's bottom menu (the wide screen's columns stay). */
export function usePhoneNavHidden(): boolean {
  return useContext(NoPhoneNav).hidden
}

/**
 * A page that a phone shows without its bottom menu and scan button, the wide screen's columns kept (T5: boards ② and
 * ②b draw no bottom menu, the home ① does; the start sits in a bar at the screen's foot instead).
 */
export function useHidePhoneNav(when = true) {
  const { claim } = useContext(NoPhoneNav)
  useLayoutEffect(() => (when ? claim() : undefined), [claim, when])
}

/** Whether the page shown asked to stand without the bottom menu and the side columns. */
export function useNavHidden(): boolean {
  return useContext(NoNav).hidden
}

/**
 * A page that learns only once its data is in that it stands alone (the platform's own quiz, boards ㊹b ㊹c draw no
 * bottom menu) says so; the frame then leaves out its navigation while the page is shown. `when` false: no claim.
 */
export function useHideNav(when = true) {
  const { claim } = useContext(NoNav)
  useLayoutEffect(() => (when ? claim() : undefined), [claim, when])
}

/** Whether the page shown draws its own head. */
export function usePageHasOwnHead(): boolean {
  return useContext(OwnHead).own
}

/**
 * A page's head says so before it is painted, so the frame's head never shows above it. A page whose first row is its
 * head (a Sponsor's questions, Q119d) calls it itself.
 */
export function useClaimHead() {
  const { claim } = useContext(OwnHead)
  useLayoutEffect(() => claim(), [claim])
}

/**
 * The sticky band of a head: the row of 53 px and the page's tabs under it, moved out by the scrolling at most its own
 * height. `bleed` takes it across the page's padding at the top and the sides (a head inside the page's column).
 */
export function StickyHead({ children, tabs, bleed = false, testId }: {
  /** The row of 53 px; none for a page whose first row is in the page (`PageLead`): its tabs alone stick. */
  children?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
  testId?: string
}) {
  const offset = useChromeOffset()
  const height = (children ? XSPEC.headerHeight : 0) + (tabs ? XSPEC.tabsHeight : 0)
  const style: CSSProperties = {
    transform: `translateY(-${Math.min(offset, height)}px)`,
    transition: 'transform var(--x-header-transition) cubic-bezier(0, 0, 0, 1)',
    backgroundColor: 'color-mix(in srgb, var(--background) var(--x-header-opacity), transparent)',
    backdropFilter: 'blur(var(--x-header-blur))',
    WebkitBackdropFilter: 'blur(var(--x-header-blur))',
  }
  return (
    <header data-slot="x-head" data-testid={testId} style={style}
      className={cn('border-border sticky top-0 z-10 border-b', bleed && '-mx-4 -mt-4')}>
      {children && <div className="flex h-(--x-header) items-center">{children}</div>}
      {tabs}
    </header>
  )
}

/** The page's title: 20 px bold, where the focus goes on a change of page. */
function HeadTitle({ id, title, note }: { id?: string; title: string; note?: ReactNode }) {
  return (
    <div className="mr-auto flex min-w-0 flex-col justify-center">
      <h1 id={id} data-slot="page-title" tabIndex={-1}
        className="truncate text-(length:--x-title) leading-6 font-bold outline-none">{title}</h1>
      {note && <div className="text-muted-foreground truncate text-(length:--x-note) leading-4" data-slot="x-head-note">{note}</div>}
    </div>
  )
}

/** The taker's initial in a 32 px circle: it opens the drawer (Q113 §9.2); "Me" itself outside the frame. */
export function TakerAvatar() {
  const { t } = useTranslation(APP)
  const drawer = useDrawer()
  // A wide screen has the account in the left column: no avatar in the heads (x.com's, and the prototype's Desktop).
  const classes = 'focus-visible:ring-ring shrink-0 rounded-full outline-none focus-visible:ring-2 md:hidden'
  // Board ⑦e (v291): a red dot at the avatar's top right while a Sponsor's publication is short of funds.
  const fundsShort = (useSponsorFigures().data?.fundsShort ?? 0) > 0
  const initial = (
    <span className="relative block">
      <Avatar className="size-(--x-avatar) text-sm" />
      {fundsShort && <span aria-hidden data-testid="head-avatar-funds-short"
        className="bg-destructive ring-background absolute top-0 right-0 size-(--x-funds-dot) rounded-full ring-(length:--x-funds-dot-ring)" />}
    </span>
  )
  if (!drawer) {
    return <FrameLink to={ACCOUNT_PATH} aria-label={t('frame.drawer.items.home')} data-testid="head-avatar" className={classes}>{initial}</FrameLink>
  }
  return (
    <button type="button" aria-label={t(fundsShort ? 'frame.heads.avatarFundsShort' : 'frame.heads.avatar')} aria-haspopup="dialog"
      aria-expanded={drawer.open} data-testid="head-avatar" className={classes} onClick={() => drawer.setOpen(true)}>
      {initial}
    </button>
  )
}

/**
 * The head of a first-level page: the avatar, the title, the page's icon buttons; the page's tabs under them. A page
 * whose head is a field (the search's box) gives `field`: the title is then for assistive technology only.
 */
export function TopHead({ title, id, note, actions, tabs, bleed, field }: {
  title: string
  id?: string
  note?: ReactNode
  actions?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
  field?: ReactNode
}) {
  useClaimHead()
  return (
    <StickyHead tabs={tabs} bleed={bleed} testId="area-header">
      <div className={cn('flex w-full items-center px-(--x-side)',
        field ? 'gap-(--x-side)' : 'gap-[calc(var(--x-title-inset)-var(--x-side)-var(--x-avatar))]')}
        data-head="top">
        <TakerAvatar />
        {field ? (
          <>
            <h1 id={id} data-slot="page-title" tabIndex={-1} className="sr-only">{title}</h1>
            <div className="min-w-0 flex-1">{field}</div>
          </>
        ) : <HeadTitle id={id} title={title} note={note} />}
        {actions}
      </div>
    </StickyHead>
  )
}

/**
 * The one top bar (board ⑦e, v289: the home, answered, notifications, Kudos, skills, achievements, settings, the
 * profile and the result pages): the avatar that opens the drawer at the left, the page's name in the middle (18 px
 * bold, the menu's words; the home alone has the mark and the product's name), at most two buttons at the right, the
 * page's tabs under them. The `title` is the page's heading, where the focus goes on a change of page; on a wide screen
 * it stands at the left (the left column has the brand). The home is drawn by the frame (`claim` false).
 */
export function HomeHead({ avatar = true, markOnWide = false, title, id, actions, tabs, bleed, claim = true }: {
  /** The avatar at the left (not on the welcome step, which has no drawer). */
  avatar?: boolean
  /** The mark stays on a wide screen too (the welcome step, which has no left column). */
  markOnWide?: boolean
  title?: string
  id?: string
  actions?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
  /** False for the frame's own head (it stands back for a page's). */
  claim?: boolean
}) {
  // Board ⑦e2 (v292): the avatar only on the four pages of the bottom menu; ← in its slot on any other (the prizes).
  const { path, search } = useLocation()
  const lead: Lead = avatar ? topLeftOf(path, search) : 'none'
  const props = { lead, markOnWide, title, id, actions, tabs, bleed }
  return claim ? <ClaimedHomeHead {...props} /> : <HomeHeadBand {...props} testId="header" />
}

/**
 * Board ⑦e (v289): the top bar of a page that is not an area's but has the same bar (Kudos, skills, achievements,
 * settings, the result): since ⑦e2 (v292) ← where the avatar was, the page's name in the middle, at most two buttons
 * at the right. ← goes back in the history, home when the page was opened first.
 */
export function TopBar({ title, id = 'page-title', actions, tabs }: {
  title: string
  id?: string
  actions?: ReactNode
  tabs?: ReactNode
}) {
  return <ClaimedHomeHead lead="back" markOnWide={false} title={title} id={id} actions={actions} tabs={tabs} bleed />
}

function ClaimedHomeHead(props: Omit<Parameters<typeof HomeHeadBand>[0], 'testId'>) {
  useClaimHead()
  return <HomeHeadBand {...props} testId="area-header" />
}

/** What a top bar has at its left (⑦e2): the avatar, ← in its slot, or nothing (the welcome step). */
type Lead = 'avatar' | 'back' | 'none'

function HomeHeadBand({ lead, markOnWide, title, id, actions, tabs, bleed, testId }: {
  lead: Lead
  markOnWide: boolean
  title?: string
  id?: string
  actions?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
  testId: string
}) {
  const { t } = useTranslation(QB)
  return (
    <StickyHead tabs={tabs} bleed={bleed} testId={testId}>
      <div className="relative flex w-full items-center gap-1 pr-(--x-back-inset) pl-(--x-side)"
        data-head={title ? 'top-home' : 'home'}>
        {lead === 'avatar' && <TakerAvatar />}
        {/* ⑦e2 (decision 3): a wide screen has no avatar (the left column has the account) but ← on the pages of the
            menu; a bar with a title keeps the slot either way, so its title never moves between 已答 and 奖品. */}
        {lead === 'avatar' && title && <span aria-hidden data-testid="head-slot" className="hidden size-(--x-avatar) shrink-0 md:block" />}
        {lead === 'back' && <BackButton />}
        {/* Board ⑦e (v289): one top bar for every first-level page. The middle has the page's name, 18 px bold, the
            same words as the menu's; only the home has the mark and the product's name (2026-11-29, BRAND.names). */}
        {title ? (
          <h1 id={id} data-slot="page-title" tabIndex={-1} data-testid="head-title"
            className={cn('pointer-events-none absolute inset-x-0 mx-auto w-fit max-w-[calc(100%-7rem)] text-center text-(length:--x-top-title) leading-6 font-bold whitespace-nowrap outline-none max-[22rem]:text-(length:--x-top-title-small)',
              'md:pointer-events-auto md:static md:mx-0 md:mr-auto md:max-w-none md:truncate md:text-left md:text-(length:--x-title)')}>
            {title}
          </h1>
        ) : (
          <span className={cn('pointer-events-none absolute inset-x-0 flex items-center justify-center gap-2', !markOnWide && 'md:hidden')}
            data-testid="head-mark">
            <BrandMark className="size-(--x-head-mark) shrink-0" />
            <span className="truncate text-[17px] leading-5 font-bold" data-testid="head-brand">{t('brand')}</span>
          </span>
        )}
        <span className={cn('mr-auto', title && 'md:hidden')} />
        {actions}
      </div>
    </StickyHead>
  )
}

/** The way back of a page under another: a link to the page above it, or back in the history. */
export type Back = { to: string; label: string } | { onClick: () => void; label: string }

/** The head of a page under another: the way back, the title and a line under it, the page's icon buttons. */
export function SubHead({ title, id, note, back, actions, tabs, bleed, claim = true }: {
  title?: string
  id?: string
  note?: ReactNode
  back: Back
  actions?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
  /** False for the frame's own head (it stands back for a page's). */
  claim?: boolean
}) {
  return claim
    ? <ClaimedSubHead title={title} id={id} note={note} back={back} actions={actions} tabs={tabs} bleed={bleed} testId="area-header" />
    : <SubHeadBand title={title} id={id} note={note} back={back} actions={actions} tabs={tabs} bleed={bleed} testId="header" />
}

function ClaimedSubHead(props: Parameters<typeof SubHeadBand>[0]) {
  useClaimHead()
  return <SubHeadBand {...props} />
}

function SubHeadBand({ title, id, note, back, actions, tabs, bleed, testId }: {
  testId: string
  title?: string
  id?: string
  note?: ReactNode
  back: Back
  actions?: ReactNode
  tabs?: ReactNode
  bleed?: boolean
}) {
  const button = 'size-(--x-back) shrink-0 rounded-full'
  return (
    <StickyHead tabs={tabs} bleed={bleed} testId={testId}>
      <div className="flex w-full items-center gap-[calc(var(--x-title-inset)-var(--x-side)-var(--x-back))] px-(--x-side)"
        data-head="sub">
        {'to' in back ? (
          <Button asChild variant="ghost" size="icon" className={button}>
            <FrameLink to={back.to} aria-label={back.label} data-testid="header-back"><ArrowLeft aria-hidden /></FrameLink>
          </Button>
        ) : (
          <Button variant="ghost" size="icon" className={button} aria-label={back.label} onClick={back.onClick}
            data-testid="header-back">
            <ArrowLeft aria-hidden />
          </Button>
        )}
        {title ? <HeadTitle id={id} title={title} note={note} /> : <span className="mr-auto" />}
        {actions}
      </div>
    </StickyHead>
  )
}
