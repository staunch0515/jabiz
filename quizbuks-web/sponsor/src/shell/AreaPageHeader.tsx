import { Button, PageHeader, PageTabs, type PageHeaderProps } from '@jabiz/ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { useLocation } from '../qb/router'
import { useTabBadges } from '../scholars/badges'
import { InfoTip, titleWithTip } from '../infotip/InfoTip'
import { companyRow, placeOf, shownTabs, shownViews, tabRoot, type Place } from './areas'
import { useShellState } from './context'
import { spaLink } from './links'
import { countText } from './SponsorMenu'
import { StableLabel } from '../StableLabel'
import { WRAPPING_TABS } from './tabRow'
import './messages'

// The platform's messages are not one of the Sponsor's own pages: no row of them above the inbox either.
const UNROWED: ReadonlySet<string> = new Set(['library', 'products', 'inbox'])

/**
 * The head of a page that is a tab of an area (F-F3; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.2):
 * the page's title with the main action beside it, the description behind an ⓘ after the title (board S0i), the area's tabs (links with addresses of their
 * own, the current one `aria-current="page"`; one tab only, no row) and, for a tab of several views, the row of its
 * views under the tabs. A page outside the areas gets the plain head.
 */
export function AreaPageHeader({ tabCounts, tabCountWidths, tabTip, title, description, ...rest }: Omit<PageHeaderProps, 'icon' | 'tabs'> & {
  /**
   * The current tab's introduction, behind an ⓘ right after the tab (board S0i: CustomItems, Invites, where the
   * tab's page has no heading of its own to carry it); outside the tab's link.
   */
  tabTip?: ReactNode
  /** A quiet count after a tab's name, by tab key (Q119j, board S13: 「技能图 2 / 10」「成就 10」); none while unknown. */
  tabCounts?: Readonly<Record<string, string | undefined>>
  /**
   * The widest usual form of each count (「10 / 10」): its place is kept at that width from the start, grey while the
   * count is read, so the tabs after it do not move when it comes (2026-12-20).
   */
  tabCountWidths?: Readonly<Record<string, string>>
}) {
  const { t } = useTranslation(SPONSOR)
  // Board S0i: the page's introduction waits behind an ⓘ after the title, no longer a line under it.
  const props = { ...rest, title: titleWithTip(title, description, 'page-intro-tip') }
  const { path } = useLocation()
  const state = useShellState()
  const place = placeOf(path)
  const badges = useTabBadges(place?.area.key ?? '')
  if (!place) return <PageHeader {...props} />
  // Q119n (S29): the Sponsor's own pages have one row everywhere, the boards' six (S20, S30–S37).
  // Q119v (S29, S29b): the library and the products draw no row of the Sponsor's own pages above their content.
  const tabs = place.area.key !== 'company' ? shownTabs(place.area, state)
    : UNROWED.has(place.tab.key) ? [] : companyRow(state, place.tab.key)
  const area = place.area.key
  const withViews = place.view !== undefined && shownViews(place.tab, state).length > 1
  return (
    <PageHeader {...props}
      tabs={(tabs.length > 1 || withViews) && (
        <div className="flex flex-col gap-3">
          {tabs.length > 1 && (
            <PageTabs label={t(`shell.areas.${area}`)} current={place.tab.key} className={WRAPPING_TABS}
              tabs={tabs.map((tab) => ({ key: tab.key, label: t(`shell.tabs.${area}.${tab.key}`),
                path: tabRoot(tab, state) }))}
              renderLink={(tab, linkProps) => withTabTip(tab.key === place.tab.key ? tabTip : undefined,
                t(`shell.tabs.${area}.${tab.key}`), spaLink(tab.path, { ...linkProps, children: (
                <>
                  {linkProps.children}
                  {/* Board S15: what waits (领奖 3 · 对话 2) in the alert colour as text, not a bubble. */}
                  {tab.key in badges && <WaitingCount count={badges[tab.key]} tabKey={tab.key} />}
                  {tabCountWidths?.[tab.key] !== undefined ? (
                    <span className="text-muted-foreground inline-flex font-medium"
                      data-testid={tabCounts?.[tab.key] !== undefined ? `page-tab-count-${tab.key}` : undefined}>
                      <StableLabel start shown={tabCounts?.[tab.key] ?? null} others={[tabCountWidths[tab.key]]} />
                    </span>
                  ) : tabCounts?.[tab.key] !== undefined && <span className="text-muted-foreground font-medium"
                    data-testid={`page-tab-count-${tab.key}`}>{tabCounts[tab.key]}</span>}
                </>
              ) }))} />
          )}
          {withViews && <ViewRow place={place} />}
        </div>
      )} />
  )
}

/**
 * What waits on a tab (board S15), in a place as wide as 「99+」 from the start, whether the count is read yet (`null`),
 * none (0) or any: the tab's name and the tabs after it do not move when the count comes or changes (2026-12-20,
 * the same rule as the platform's PageTabs, 17zz65).
 */
function WaitingCount({ count, tabKey }: { count: number | null | undefined; tabKey: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <span className="text-qb-desk-alert-text inline-grid font-bold" data-slot="tab-waiting">
      <span aria-hidden className="invisible col-start-1 row-start-1">99+</span>
      {count != null && count > 0 && (
        <span className="col-start-1 row-start-1" data-testid={`page-tab-badge-${tabKey}`}
          aria-label={t('shell.waiting', { count })}>{countText(count)}</span>
      )}
    </span>
  )
}

/** A tab's link, and after it (outside the link) the ⓘ of its introduction. */
function withTabTip(tip: ReactNode, label: string, link: ReactNode): ReactNode {
  if (!tip) return link
  return (
    <>
      {link}
      <span className="flex items-center self-center pe-2">
        <InfoTip label={label} testId="page-tab-tip">{tip}</InfoTip>
      </span>
    </>
  )
}

/** The views of the current tab: a row of small links, the current one `aria-current="page"`. */
function ViewRow({ place }: { place: Place }) {
  const { t } = useTranslation(SPONSOR)
  const state = useShellState()
  const views = shownViews(place.tab, state)
  if (views.length < 2) return null
  const area = place.area.key
  const tab = place.tab.key
  return (
    <nav aria-label={t('shell.viewsLabel', { tab: t(`shell.tabs.${area}.${tab}`) })} data-testid="page-views"
      className="flex flex-wrap gap-2">
      {views.map((view) => {
        const current = view.key === place.view?.key
        return (
          <Button key={view.key} asChild size="sm" variant={current ? 'secondary' : 'ghost'}
            className={current ? 'rounded-full font-semibold' : 'text-muted-foreground rounded-full'}>
            {spaLink(view.path, {
              children: t(`shell.views.${area}.${tab}.${view.key}`),
              'aria-current': current ? 'page' : undefined,
              'data-testid': `page-view-${view.key}`,
            })}
          </Button>
        )
      })}
    </nav>
  )
}
