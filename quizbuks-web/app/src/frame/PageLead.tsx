import { Button, cn } from '@jabiz/ui'
import { ChevronLeft, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { FrameLink } from './FrameLink'
import { StickyHead, useClaimHead, type Back } from './Header'

/*
 * The first row of a page under another (Q120a). The taker's pages have no bar with a way back (the requester,
 * 2026-12-01: back is the system's gesture): the page starts with its content, and its first row says what it is, in
 * one of two ways the confirmed boards draw. A title with its icon (㉖ Settings, ㉗ Profile), or the one the page is
 * about, with their picture (⑩ the Sponsor's counter). The row is in the page and scrolls with it; the page's tabs, if
 * any, stick to the top under it (⑦ "标签与筛选按钮滑动时停在顶部"). The few boards that draw a ‹ in the first row
 * themselves (③c back to the result) give `back`; no other page does. The title is the page's heading, where the focus
 * goes on a change of page.
 */

/** The ‹ of a board that draws one in the first row (③c); no page has it otherwise. */
function LeadBack({ back }: { back: Back }) {
  const classes = '-ml-(--x-back-inset) size-(--x-back) shrink-0 rounded-full'
  return 'to' in back ? (
    <Button asChild variant="ghost" size="icon" className={classes}>
      <FrameLink to={back.to} aria-label={back.label} data-testid="lead-back"><ChevronLeft aria-hidden /></FrameLink>
    </Button>
  ) : (
    <Button variant="ghost" size="icon" className={classes} aria-label={back.label} onClick={back.onClick} data-testid="lead-back">
      <ChevronLeft aria-hidden />
    </Button>
  )
}

/** The page's tabs, sticking to the top under the first row. */
function LeadTabs({ tabs }: { tabs?: ReactNode }) {
  return tabs ? <StickyHead tabs={tabs} bleed={false} testId="lead-tabs" /> : null
}

/** The first row as a title: a 26 px icon in the main colour, the title of 26 px, a grey line under it (㉖ ㉗). */
export function TitleLead({ icon: Icon, title, id = 'page-title', note, actions, back, tabs }: {
  icon?: LucideIcon
  title: string
  /** The heading's id, for the page's `aria-labelledby`. */
  id?: string
  note?: ReactNode
  /** Icon buttons at the right end of the row. */
  actions?: ReactNode
  back?: Back
  tabs?: ReactNode
}) {
  useClaimHead()
  return (
    <>
      <div className="-mx-4 -mt-4 flex items-start gap-2 px-(--x-side) pt-(--x-lead-top) pb-1" data-testid="page-lead" data-lead="title">
        {back && <LeadBack back={back} />}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 id={id} data-slot="page-title" tabIndex={-1}
            className="flex items-center gap-2.5 text-(length:--x-lead-title) leading-tight font-extrabold outline-none">
            {Icon && <Icon aria-hidden className="text-primary size-(--x-lead-icon) shrink-0" data-testid="lead-icon" />}
            <span className="min-w-0 truncate">{title}</span>
          </h1>
          {note && <div className="text-muted-foreground text-(length:--x-lead-note)" data-testid="lead-note">{note}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>
      <LeadTabs tabs={tabs} />
    </>
  )
}

/**
 * The first row as the one the page is about (⑩): their picture of 52 px, the name of 19 px, a grey line under it; the
 * whole of it leads to their page when `to` is given (the buttons at the right stay apart from it).
 */
export function EntityLead({ avatar, name, id = 'page-title', note, to, actions, back, tabs }: {
  /** The picture, drawn to fill a circle of 52 px. */
  avatar: ReactNode
  name: string
  id?: string
  note?: ReactNode
  to?: string
  actions?: ReactNode
  back?: Back
  tabs?: ReactNode
}) {
  useClaimHead()
  const body = (
    <>
      <span className="flex size-(--x-lead-avatar) shrink-0 overflow-hidden rounded-full" data-testid="lead-avatar">{avatar}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h1 id={id} data-slot="page-title" tabIndex={-1}
          className="truncate text-(length:--x-lead-name) leading-tight font-extrabold outline-none">{name}</h1>
        {note && <span className="text-muted-foreground truncate text-(length:--x-lead-entity-note)" data-testid="lead-note">{note}</span>}
      </span>
    </>
  )
  const classes = 'flex min-w-0 flex-1 items-center gap-2'
  return (
    <>
      <div className="-mx-4 -mt-4 flex items-center gap-2 px-3.5 pt-2" data-testid="page-lead" data-lead="entity">
        {back && <LeadBack back={back} />}
        {to
          ? <FrameLink to={to} className={cn(classes, 'text-foreground rounded-md no-underline')} data-testid="lead-link">{body}</FrameLink>
          : <div className={classes}>{body}</div>}
        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>
      <LeadTabs tabs={tabs} />
    </>
  )
}
