import {
  BottomBar,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EnvironmentBadge,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  useIsMobile,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Menu, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { QUIZZES_PATH } from '../content/paths'
import { SPONSOR } from '../messages'
import { NEW_PUBLICATION, publicationPath } from '../publishing/paths'
import { navigate } from '../qb/router'
import { bottomBarAreas, COMPANY_AREA, placeOf, rootOf, shownTabs, tabRoot, TOP_AREAS, type ShellState } from './areas'
import { useWaitingChime } from '../scholars/waitingChime'
import { countText, SponsorMenu } from './SponsorMenu'
import { useScholarsWaiting } from '../scholars/badges'
import { useHeaderFit } from './headerFit'
import { BrandMark } from '../qb/BrandMark'
import { ShellContext } from './context'
import { DEFAULT_BOTTOM_BAR, LAYOUT_QUERY, readLayout } from './layout'
import { spaLink } from './links'
import { STICKY_TOP_SLOT, useStickyTop } from './stickyTop'
import { ACHIEVEMENTS_PATH, HOME_PATH, MAP_PATH, NEW_PARAM, NOTICES_PATH } from './paths'
import './messages'

/**
 * "+ New"'s entries with a page to open (S1, board D0; S-5, board S6a: 知识问答 · 发布 · 通知 · 技能 · 成就), each with a
 * line of what it is for. 技能 makes a new map (the skills page's 「＋ 再建一张图」), 成就 opens a new achievement.
 */
const CREATE = (): readonly { key: 'quiz' | 'publication' | 'notice' | 'skill' | 'achievement'; path: string }[] => [
  { key: 'quiz', path: `${QUIZZES_PATH}?${NEW_PARAM}=1` },
  { key: 'publication', path: publicationPath(NEW_PUBLICATION) },
  { key: 'notice', path: `${NOTICES_PATH}?${NEW_PARAM}=1` },
  { key: 'skill', path: `${MAP_PATH}?${NEW_PARAM}=1` },
  { key: 'achievement', path: `${ACHIEVEMENTS_PATH}?achievement=new` },
]

/** The width of the frame's row and of the page (Q119a: the prototype's 1360 px). */
const FRAME_WIDTH = 'mx-auto w-full max-w-[1360px] px-4 md:px-7'

/**
 * The frame of a signed-in Sponsor (S1, board D0 of the Sponsor pages' prototype; F-F3, Q119a), drawn by the app from
 * the platform's blocks (no `AppShell` sidebar, as the Takers' `AppFrame`): one row at the top with the brand, the six
 * areas (the current one on a chip, 学者 with what waits on the Sponsor; boards S6a, S7), "+ New", the one "?" (`tools`: the help's window) and the menu under the
 * Sponsor's name. On a phone the areas are in a drawer at the top left and the parameter `qb.sponsor.bottom-bar` names
 * the bottom menu's. The focus moves to the page's title when the route changes.
 */
export function SponsorShell({ path, state, sponsorName, displayName, onSignOut, tools, children }: {
  path: string
  state: ShellState
  /** The Sponsor's name, on the menu at the top right (the account's name until it is known). */
  sponsorName: string | null | undefined
  displayName: string | null | undefined
  onSignOut: () => void
  /** The help's "?" after "+ New" (S1: one window to ask the AI or open the help centre). */
  tools?: ReactNode
  children: ReactNode
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const mobile = useIsMobile()
  const content = useRef<HTMLDivElement>(null)
  const shownRoute = useRef(path)
  useStickyTop()
  useEffect(() => {
    if (path === shownRoute.current) return
    shownRoute.current = path
    // A field of the new page focused already was put there by it (a new draft opening at its address keeps the
    // field typed in, S-2): typing goes on there instead of to the title.
    const focused = document.activeElement
    if (focused instanceof HTMLElement && content.current?.contains(focused)
      && focused.matches('input, textarea, select, [contenteditable="true"]')) return
    content.current?.querySelector<HTMLElement>('[data-slot="page-title"]')?.focus()
  }, [path])
  const layout = useQuery({ queryKey: LAYOUT_QUERY, queryFn: readLayout, staleTime: Infinity, retry: false })
  // S38's 提示音: a sound when a Taker starts waiting on the Sponsor, on every page of the app.
  useWaitingChime()
  const current = placeOf(path)?.area.key
  // A bottom-menu entry is current for any page of its area.
  const isActive = (entry: string) => current !== undefined && placeOf(entry)?.area.key === current
  const bottom = bottomBarAreas(layout.data?.bottomBar ?? DEFAULT_BOTTOM_BAR)
    .map((key) => TOP_AREAS.find((area) => area.key === key)!)
  const name = sponsorName || displayName
  const waiting = useScholarsWaiting(state.benefits)
  const row = useRef<HTMLDivElement>(null)
  // Board SAI-h: the header is one line at every width; what it spells out is in `data-fit` (shell/headerFit.ts).
  const fit = useHeaderFit(row, !mobile, [i18n.language, name, waiting, state.kudos, state.benefits])

  const createMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Boards S6a, S7: a green pill (a round icon on a phone), 15 / 700. */}
        <Button className={cn('text-[0.9375rem]', mobile ? 'size-[38px]' : 'h-10 px-4')}
          size={mobile ? 'icon' : 'default'} data-testid="global-create"
          aria-label={mobile ? t('shell.create.label') : undefined}>
          <Plus aria-hidden />
          {!mobile && t('shell.create.label')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        {CREATE().map((item) => (
          <DropdownMenuItem key={item.key} data-testid={`global-create-${item.key}`}
            className="flex-col items-start gap-0.5 px-3 py-2.5" onSelect={() => navigate(item.path)}>
            <span className="text-[0.9375rem] font-bold">{t(`shell.create.${item.key}`)}</span>
            <span className="text-muted-foreground text-[13px]">{t(`shell.create.hints.${item.key}`)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <ShellContext.Provider value={state}>
      <div className={cn('bg-background text-foreground flex min-h-svh flex-col',
        mobile && '[--bottom-bar-offset:var(--bottom-bar-height)]')}>
        <EnvironmentBadge />
        <header data-slot={STICKY_TOP_SLOT} data-fit={mobile ? undefined : fit} data-testid="shell-header"
          className="group/head bg-card sticky top-0 z-30 border-b">
          <div ref={row} data-testid="shell-header-row"
            className={cn(FRAME_WIDTH, 'flex min-h-16 items-center gap-y-2', mobile ? 'gap-x-2 py-2' : 'flex-nowrap gap-x-6')}>
            {mobile && <Drawer path={path} state={state} />}
            {/* Boards S6a, S7: the brand's mark (28 px) and 「好好学习吧 发起方」, the product 800, 「发起方」 500 and quieter. */}
            {spaLink(HOME_PATH, {
              children: (
                <span data-testid="wordmark" className="flex min-w-0 items-center gap-2 text-[0.9375rem]">
                  <BrandMark className="size-7 shrink-0" />
                  <span data-header-fit="brand" className="truncate font-extrabold">{t('shell.wordmark.product')}{' '}
                    <span className="text-muted-foreground font-medium">{t('shell.wordmark.role')}</span></span>
                </span>
              ),
              'aria-label': t('brand'),
              className: 'min-w-0 shrink rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              'data-testid': 'shell-brand',
            })}
            {!mobile && (
              // SAI-h rule 4: the menu as wide as its entries, on one line (no reserved width, never wrapped).
              <nav aria-label={t('shell.menu')} data-header-fit="menu" className="flex min-w-0 flex-1 flex-nowrap gap-0.5">
                {TOP_AREAS.map((area) => (
                  <AreaLink key={area.key} path={rootOf(area, state)}
                    label={<>
                      {/* SAI-h rule 2: below 1440 the short names, the phone's bottom menu's; the pages keep the full. */}
                      <span className="group-data-[fit=full]/head:hidden">{t(`shell.bottom.${area.key}`)}</span>
                      <span className="hidden group-data-[fit=full]/head:inline">{t(`shell.areas.${area.key}`)}</span>
                    </>}
                    testId={`menu-${area.key}`} current={current === area.key} top
                    count={area.key === 'scholars' && waiting > 0 ? waiting : undefined} />
                ))}
              </nav>
            )}
            <div className={cn('ml-auto flex shrink-0 items-center', mobile ? 'gap-1' : 'gap-3')}>
              {createMenu}
              {tools}
              <SponsorMenu name={name} state={state} compact={mobile} current={current === 'company'}
                onSignOut={onSignOut} />
            </div>
          </div>
        </header>
        <main ref={content} data-slot="sponsor-content"
          className={cn(FRAME_WIDTH, 'flex-1 pt-6 pb-10 md:pt-7',
            // Q119i: on a phone the last row stays clear of the page's floating main button too (3.5rem and its
            // 1rem inset above the bottom menu), so a panel's last buttons can be reached.
            mobile && 'pb-[calc(var(--bottom-bar-height)+env(safe-area-inset-bottom)+6rem)]')}>
          {children}
        </main>
        {mobile && bottom.length > 0 && (
          <BottomBar label={t('shell.bottomMenu')} isActive={isActive}
            items={bottom.map((area) => ({ key: area.key, label: t(`shell.bottom.${area.key}`), icon: area.icon,
              path: rootOf(area, state) }))}
            renderLink={(item, props) => spaLink(item.path, { ...props })} />
        )}
      </div>
    </ShellContext.Provider>
  )
}

/**
 * An area of the top row or the drawer; the current one is marked and `aria-current="page"`. In the top row 学者
 * carries what waits on the Sponsor (boards S6a, S7: 「学者 5」; the owner's main session, 12-11).
 */
function AreaLink({ label, path, testId, current, onFollow, top = false, count }: {
  label: ReactNode
  path: string
  testId: string
  current: boolean
  onFollow?: () => void
  /** The top row's (boards S6a, S7): the current one 800 on a chip, the others 500. */
  top?: boolean
  count?: number
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    spaLink(path, {
        'data-testid': testId,
        children: count === undefined ? label : (
          <>
            {label}{' '}
            <span data-testid={`${testId}-count`} aria-label={t('shell.waiting', { count })}
              className="bg-qb-desk-alert text-qb-desk-alert-foreground flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-extrabold">
              {countText(count)}
            </span>
          </>
        ),
        'aria-current': current ? 'page' : undefined,
        className: top
          ? cn('flex h-10 items-center gap-1.5 rounded-md px-3.5 text-[0.9375rem] whitespace-nowrap outline-none',
            'hover:bg-accent focus-visible:ring-ring/50 focus-visible:ring-[3px]',
            current ? 'bg-secondary text-secondary-foreground font-extrabold' : 'text-foreground font-medium')
          : cn('flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-[0.9375rem] whitespace-nowrap',
            'hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
            current ? 'bg-secondary text-secondary-foreground font-semibold' : 'text-foreground'),
      }, onFollow)
  )
}

/**
 * The phone's drawer at the top left: every area with its tabs, then the pages under the Sponsor's name (the name's
 * menu stays at the top right as well). Following a link closes it.
 */
function Drawer({ path, state }: { path: string; state: ShellState }) {
  const { t } = useTranslation(SPONSOR)
  const [open, setOpen] = useState(false)
  const current = placeOf(path)
  const close = () => setOpen(false)
  const groups = [...TOP_AREAS, COMPANY_AREA]
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="-ml-2" aria-label={t('shell.drawer')} data-testid="shell-drawer-open">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 max-w-[85vw] overflow-y-auto" data-testid="shell-drawer">
        <SheetHeader>
          <SheetTitle>{t('shell.drawerTitle')}</SheetTitle>
        </SheetHeader>
        <nav aria-label={t('shell.menu')} className="flex flex-col gap-4 px-4 pb-6">
          {groups.map((area) => {
            const tabs = shownTabs(area, state)
            if (tabs.length === 0) return null
            return (
              <div key={area.key} className="flex flex-col gap-0.5">
                {area.place === 'top'
                  ? <AreaLink label={t(`shell.areas.${area.key}`)} path={rootOf(area, state)} testId={`drawer-${area.key}`}
                    current={current?.area.key === area.key && tabs.length === 1} onFollow={close} />
                  : <span className="text-muted-foreground px-3.5 pt-2 text-xs font-semibold">{t(`shell.areas.${area.key}`)}</span>}
                {(tabs.length > 1 || area.place === 'name') && tabs.map((tab) => (
                  <span key={tab.key} className="ps-3">
                    <AreaLink label={t(`shell.tabs.${area.key}.${tab.key}`)} path={tabRoot(tab, state)}
                      testId={`drawer-${area.key}-${tab.key}`}
                      current={current?.area.key === area.key && current.tab.key === tab.key} onFollow={close} />
                  </span>
                ))}
              </div>
            )
          })}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
