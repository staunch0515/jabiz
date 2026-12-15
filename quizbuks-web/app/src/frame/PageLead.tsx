import { cn } from '@jabiz/ui'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { FrameLink } from './FrameLink'
import { StickyHead, useClaimHead } from './Header'

/*
 * The first row of a page under another (Q120a). The taker's pages have no bar with a way back (the requester,
 * 2026-12-01: back is the system's gesture): the page starts with its content, and its first row says what it is, in
 * one of two ways the confirmed boards draw. A title with its icon (㉖ Settings, ㉗ Profile), or the one the page is
 * about, with their picture (⑩ the Sponsor's counter). The row is in the page and scrolls with it; the page's tabs, if
 * any, stick to the top under it (⑦ "标签与筛选按钮滑动时停在顶部"). No first row has a ‹, those of ③c ③d ③e ㊹f ㉕f
 * included (the requester, 2026-12-03; boards v209). The title is the page's heading, where the focus goes on a change
 * of page.
 */

/** The page's tabs, sticking to the top under the first row. */
function LeadTabs({ tabs }: { tabs?: ReactNode }) {
  return tabs ? <StickyHead tabs={tabs} bleed={false} testId="lead-tabs" /> : null
}

/** The first row as a title: a 26 px icon in the main colour, the title of 26 px, a grey line under it (㉖ ㉗). */
export function TitleLead({ icon: Icon, title, id = 'page-title', note, actions, tabs }: {
  icon?: LucideIcon
  title: string
  /** The heading's id, for the page's `aria-labelledby`. */
  id?: string
  note?: ReactNode
  /** Icon buttons at the right end of the row. */
  actions?: ReactNode
  tabs?: ReactNode
}) {
  useClaimHead()
  return (
    <>
      <div className="-mx-4 -mt-4 flex items-start gap-2 px-(--x-side) pt-(--x-lead-top) pb-1" data-testid="page-lead" data-lead="title">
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
export function EntityLead({ avatar, sponsor, name, id = 'page-title', note, to, actions, tabs, square = false }: {
  /** The picture, drawn to fill a circle of 52 px. */
  avatar?: ReactNode
  /**
   * Instead of `avatar`, a Sponsor's picture (`SponsorPicture`, round; the platform's own is its square mark, framed
   * square as every lead around the mark).
   */
  sponsor?: { avatar: string | null | undefined; name: string; platform?: boolean
    imageTestId?: string
    /** The initial's size where a board draws another than the leads' (`text-xl`). */
    textClass?: string
    /** A public page's picture (a published Sponsor page's logo), read without the session (`FileImage`). */
    publicFile?: boolean }
  /** Q121d (⑪e): a mark rather than a picture, in a square of rounded corners instead of the circle. */
  square?: boolean
  name: string
  id?: string
  note?: ReactNode
  to?: string
  actions?: ReactNode
  tabs?: ReactNode
}) {
  useClaimHead()
  const picture = sponsor
    ? <SponsorPicture platform={sponsor.platform} avatar={sponsor.avatar} name={sponsor.name}
      className={cn('size-full', sponsor.textClass ?? 'text-xl')} imageTestId={sponsor.imageTestId}
      publicFile={sponsor.publicFile} />
    : avatar
  const framed = square || sponsor?.platform === true
  const body = (
    <>
      <span className={cn('flex size-(--x-lead-avatar) shrink-0 overflow-hidden', framed ? 'rounded-(--x-lead-mark-radius)' : 'rounded-full')}
        data-testid="lead-avatar">{picture}</span>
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
        {to
          ? <FrameLink to={to} className={cn(classes, 'text-foreground rounded-md no-underline')} data-testid="lead-link">{body}</FrameLink>
          : <div className={classes}>{body}</div>}
        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>
      <LeadTabs tabs={tabs} />
    </>
  )
}
