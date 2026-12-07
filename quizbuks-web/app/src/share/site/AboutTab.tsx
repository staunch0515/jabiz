import { MarkdownView } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, ExternalLink, MessageSquare, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { conversationPath } from '../../conversation/api'
import { EmptyState } from '../../frame/EmptyState'
import { APP } from '../../messages'
import { Link } from '../../qb/router'
import { QB } from '../../qb/messages'
import type { PublicSponsorPage } from '../api'
import { readReplyTime, readSponsorRecord } from './api'
import { SITE_QUERIES } from './RecordTab'
import './messages'

/** Only an https link is ever made a link (the server accepts no other; this is the second line). */
export function httpsUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null
}

/** The host a link is shown by ("yunling-tea.example.com"). */
export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

const ROW = 'text-foreground border-border flex min-h-14 items-center gap-3 border-b no-underline'

function RowText({ title, sub }: { title: string; sub: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-2">
      <span className="text-[15px]">{title}</span>
      <span className="text-muted-foreground truncate text-[13px]">{sub}</span>
    </span>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col px-3.5 pt-5">
      <h2 id={id} className="mb-1 text-[17px] font-extrabold">{title}</h2>
      {children}
    </section>
  )
}

/**
 * Board ㉑f 介绍: the Sponsor's story (Markdown, no HTML), how to reach it (a message, in the caller's conversation about
 * its quizzes), its online shop (the page's website), and the platform's check of the company (the verified domain,
 * F-M3). 发消息 says how soon the Sponsor usually replies when the server can tell (qb.app.sponsor-reply-time: the
 * median of 5 or more answered waits in 90 days). The board's address, opening hours, photos and official account are
 * not kept yet: their rows come here once they are.
 */
export function AboutTab({ page, handle, signedIn, at }: { page: PublicSponsorPage; handle: string; signedIn: boolean
  at: string }) {
  const { t } = useTranslation(APP)
  const { t: tq } = useTranslation(QB)
  const record = useQuery({ queryKey: SITE_QUERIES.record(handle), queryFn: () => readSponsorRecord(handle),
    enabled: signedIn })
  const reply = useQuery({ queryKey: SITE_QUERIES.replyTime(handle), queryFn: () => readReplyTime(handle, at),
    enabled: signedIn })
  const replyLine = reply.data ? t(`site.about.reply.${reply.data}`) : null
  const website = httpsUrl(page.website)
  const language = page.displayLanguage ?? page.language
  const conversationId = record.data?.conversationId ?? null
  if (!page.story && !website && !signedIn && !page.verifiedDomain) {
    return <EmptyState title={t('site.about.none')} data-testid="site-about-empty" />
  }
  return (
    <div className="flex flex-col pb-4" data-testid="site-about">
      {page.story && (
        <div className="px-3.5 pt-4 text-[15px] leading-[1.8]" lang={language} data-testid="site-about-story">
          <MarkdownView text={page.story} />
        </div>
      )}
      {signedIn && (
        <Section id="site-about-visit" title={t('site.about.visit')}>
          {conversationId ? (
            <Link to={conversationPath(conversationId)} className={ROW} data-testid="site-about-message">
              <MessageSquare aria-hidden className="text-primary size-5 shrink-0" />
              <RowText title={t('site.about.message')} sub={replyLine ?? t('site.about.messageOpen')} />
              <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
            </Link>
          ) : (
            <div className={ROW} data-testid="site-about-message-none">
              <MessageSquare aria-hidden className="text-primary size-5 shrink-0" />
              <RowText title={t('site.about.message')} sub={t('site.about.messageHint')} />
            </div>
          )}
        </Section>
      )}
      {website && (
        <Section id="site-about-other" title={t('site.about.other')}>
          <a href={website} target="_blank" rel="noopener noreferrer nofollow ugc" className={ROW}
            data-testid="site-about-website">
            <ExternalLink aria-hidden className="text-primary size-5 shrink-0" />
            <RowText title={t('site.about.shop')} sub={hostOf(website)} />
          </a>
        </Section>
      )}
      {page.verifiedDomain && (
        // ㉑f (v228): plain small text in the secondary colour after a green shield, no pill (the shared VerifiedMark's
        // badge stays as it is elsewhere).
        <p className="text-muted-foreground flex items-center gap-1.5 px-3.5 pt-4 text-[13px]"
          data-testid="site-about-verified">
          <ShieldCheck aria-hidden className="text-primary size-4 shrink-0" />
          <span>{tq('verifiedCompany', { domain: page.verifiedDomain })}</span>
        </p>
      )}
    </div>
  )
}
