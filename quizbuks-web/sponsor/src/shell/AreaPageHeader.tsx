import { Button, PageHeader, PageTabs, type PageHeaderProps } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { useLocation } from '../qb/router'
import { useTabBadges } from '../scholars/badges'
import { placeOf, shownTabs, shownViews, tabRoot, type Place } from './areas'
import { useShellState } from './context'
import { spaLink } from './links'
import './messages'

/**
 * The head of a page that is a tab of an area (F-F3; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.2):
 * the page's title with the main action beside it, the description, the area's tabs (links with addresses of their
 * own, the current one `aria-current="page"`; one tab only, no row) and, for a tab of several views, the row of its
 * views under the tabs. A page outside the areas gets the plain head.
 */
export function AreaPageHeader(props: Omit<PageHeaderProps, 'icon' | 'tabs'>) {
  const { t } = useTranslation(SPONSOR)
  const { path } = useLocation()
  const state = useShellState()
  const place = placeOf(path)
  const badges = useTabBadges(place?.area.key ?? '')
  if (!place) return <PageHeader {...props} />
  const tabs = shownTabs(place.area, state)
  const area = place.area.key
  const withViews = place.view !== undefined && shownViews(place.tab, state).length > 1
  return (
    <PageHeader {...props}
      tabs={(tabs.length > 1 || withViews) && (
        <div className="flex flex-col gap-3">
          {tabs.length > 1 && (
            <PageTabs label={t(`shell.areas.${area}`)} current={place.tab.key}
              tabs={tabs.map((tab) => ({ key: tab.key, label: t(`shell.tabs.${area}.${tab.key}`),
                path: tabRoot(tab, state), badge: badges[tab.key] }))}
              renderLink={(tab, linkProps) => spaLink(tab.path, { ...linkProps })} />
          )}
          {withViews && <ViewRow place={place} />}
        </div>
      )} />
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
