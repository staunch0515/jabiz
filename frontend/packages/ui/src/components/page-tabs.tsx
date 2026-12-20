import type { KeyboardEvent, ReactNode } from 'react'

import { cn } from '../lib/utils'

/** A tab of a page (phase 17zj): a page of its own under the page's area, with an address of its own. */
export interface PageTab {
  key: string
  label: string
  /** Where the tab leads: tabs are links, so that each can be opened directly and bookmarked. */
  path: string
  /**
   * A count after the label (things waiting there). A tab that has one keeps the count's place from the start, as wide
   * as "99+", whether it shows a number, none (0) or is not read yet (`null`): the label never moves when the count
   * comes or changes (phase 17zz65). Leave it out for a tab that never has a count.
   */
  badge?: number | null
}

/**
 * The count's place after a label (phase 17zz65): as wide as the widest count ("99+"), the count in it when there is
 * one. In the label's row, not over the next tab: hung outside the tab, "99+" would reach the next tab's words.
 */
function Badge({ badge, weight }: { badge: number | null; weight: string }) {
  const shown = badge !== null && badge > 0
  const pill = cn('col-start-1 row-start-1 rounded-full px-1.5 text-xs leading-5', weight)
  return (
    <span className="inline-grid" data-slot="page-tab-badge">
      {/* The sizer is generated content, not text: the tab's text and name stay its label and count (a text "99+",
          hidden, was still in the link's textContent; 17zz65b). */}
      <span aria-hidden className={cn(pill, "invisible after:content-['99+']")} data-slot="page-tab-badge-sizer" />
      {shown && (
        <span className={cn(pill, 'bg-primary text-primary-foreground justify-self-start')}>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </span>
  )
}

/** What a tab's link receives from {@link PageTabs}: pass it all on to the element rendered. */
export interface PageTabLinkProps {
  children: ReactNode
  className: string
  'aria-current'?: 'page'
  'data-testid': string
  /** Finds the links for the arrow keys, whatever element a router renders. */
  'data-slot': 'page-tab'
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

export interface PageTabsProps {
  tabs: PageTab[]
  /** The tab whose page is shown. */
  current: string
  /** The navigation landmark's name (what the tabs switch between, e.g. the area's name). */
  label: string
  /** Renders a tab's link (a router's <Link>); a plain <a href> when absent. */
  renderLink?: (tab: PageTab, props: PageTabLinkProps) => ReactNode
  className?: string
  /**
   * Phase 17zz30 (12 §13.1): `label` marks the current tab with a bar 4 px high under its words, as wide as they are
   * (56 px at least), on tabs 53 px high in 15 px type; `border` (the default) is the underline the row always had.
   */
  indicator?: 'border' | 'label'
  /** With `indicator="label"`: the tabs share the whole row (a few tabs); else each is as wide as its words. */
  fill?: boolean
}

function defaultLink(tab: PageTab, props: PageTabLinkProps) {
  return <a href={tab.path} {...props} />
}

/**
 * The row of tabs under a page's title (phase 17zj; Q108): the pages of one area, side by side. Links, not a tab
 * widget: each tab is a route that can be opened and bookmarked, and the current one is `aria-current="page"`. The
 * row scrolls sideways when it is wider than the screen; the arrow keys, Home and End move between the tabs.
 */
export function PageTabs({ tabs, current, label, renderLink = defaultLink, className, indicator = 'border', fill = false }: PageTabsProps) {
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const row = event.currentTarget.closest('[data-slot="page-tabs"]')
    const links = Array.from(row?.querySelectorAll<HTMLElement>('[data-slot="page-tab"]') ?? [])
    const at = links.indexOf(event.currentTarget)
    if (at < 0) return
    const next =
      event.key === 'ArrowRight' ? (at + 1) % links.length
        : event.key === 'ArrowLeft' ? (at - 1 + links.length) % links.length
          : event.key === 'Home' ? 0
            : event.key === 'End' ? links.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    links[next].focus()
  }

  if (indicator === 'label') {
    return (
      <nav aria-label={label} data-slot="page-tabs" data-indicator="label"
        className={cn('overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
        <ul className={cn('flex', fill ? 'w-full' : 'min-w-max')}>
          {tabs.map((tab) => {
            const active = tab.key === current
            // The bar lies under the words only; the count's place follows them (phase 17zz65).
            const content = (
              <span className="flex h-full items-center justify-center gap-1.5">
                <span className="relative flex h-full min-w-14 items-center justify-center" data-slot="page-tab-label">
                  <span>{tab.label}</span>
                  {active && <span aria-hidden data-slot="page-tab-indicator" className="bg-primary absolute inset-x-0 bottom-0 h-1 rounded-full" />}
                </span>
                {tab.badge !== undefined && <Badge badge={tab.badge} weight="font-semibold" />}
              </span>
            )
            return (
              <li key={tab.key} className={cn('flex', fill && 'flex-1')}>
                {renderLink(tab, {
                  children: content,
                  className: cn(
                    'focus-visible:ring-ring flex h-[3.3125rem] items-stretch justify-center text-[0.9375rem] leading-5 whitespace-nowrap',
                    'outline-none focus-visible:ring-2 focus-visible:ring-inset',
                    fill ? 'w-full px-2' : 'px-4',
                    active ? 'text-foreground font-bold' : 'text-muted-foreground hover:text-foreground font-medium',
                  ),
                  'aria-current': active ? 'page' : undefined,
                  'data-testid': `page-tab-${tab.key}`,
                  'data-slot': 'page-tab',
                  onKeyDown: move,
                })}
              </li>
            )
          })}
        </ul>
      </nav>
    )
  }

  return (
    <nav aria-label={label} data-slot="page-tabs" className={cn('-mx-1 overflow-x-auto', className)}>
      <ul className="flex min-w-max gap-1 border-b px-1">
        {tabs.map((tab) => {
          const active = tab.key === current
          const content = (
            <>
              <span>{tab.label}</span>
              {tab.badge !== undefined && <Badge badge={tab.badge} weight="font-medium" />}
            </>
          )
          return (
            <li key={tab.key} className="flex">
              {renderLink(tab, {
                children: content,
                className: cn(
                  'focus-visible:ring-ring -mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm',
                  'whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-offset-1',
                  active
                    ? 'border-primary text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground border-transparent',
                ),
                'aria-current': active ? 'page' : undefined,
                'data-testid': `page-tab-${tab.key}`,
                'data-slot': 'page-tab',
                onKeyDown: move,
              })}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
