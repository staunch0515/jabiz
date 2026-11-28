import { cn } from '@jabiz/ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '../router'
import { QBVIEW } from './messages'
import { SponsorPicture } from './SponsorPicture'

/**
 * The sponsor's row at the top of a start page and a result (x.com's author row, Q113 §9.1 "详情页"): the picture, the
 * name, and under it the sponsor's slogan (2026-11-28, the requester: their page's headline, not the word "Sponsor").
 * With a published page the whole row leads to it (the sponsor's mini site), "Page" at its end as x.com's "Follow";
 * without one it is a row only.
 */
export function SponsorRow({ sponsor, avatar, slogan, pagePath, className }: {
  sponsor: string
  avatar: string | null
  slogan: string | null | undefined
  /** The sponsor's page (`/s/<handle>`); none while it is not published (or on a draft's preview). */
  pagePath: string | null
  className?: string
}) {
  const { t } = useTranslation(QBVIEW)
  const content: ReactNode = (
    <>
      <SponsorPicture avatar={avatar} name={sponsor} />
      <span className="flex min-w-0 flex-1 flex-col text-[15px] leading-5">
        <span className="truncate font-bold" data-testid="detail-sponsor">{sponsor}</span>
        {slogan && <span className="text-muted-foreground line-clamp-2" data-testid="detail-sponsor-slogan">{slogan}</span>}
      </span>
      {pagePath && (
        <span data-testid="detail-sponsor-page"
          className="bg-foreground text-background flex h-8 shrink-0 items-center rounded-full px-4 text-sm font-bold">
          {t('detail.sponsorHome')}
        </span>
      )}
    </>
  )
  const row = 'flex items-center gap-2'
  return pagePath
    // Named by what it shows (the name, the slogan, "Page"), so that its visible words are its name.
    ? <Link to={pagePath} data-testid="detail-author"
      className={cn(row, 'focus-visible:ring-ring -mx-2 rounded-2xl px-2 py-1 outline-none hover:bg-accent/60 focus-visible:ring-2', className)}>
      {content}</Link>
    : <div data-testid="detail-author" className={cn(row, className)}>{content}</div>
}
