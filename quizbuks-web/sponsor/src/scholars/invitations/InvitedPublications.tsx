import { Button, cn, Skeleton } from '@jabiz/ui'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { QBVIEW } from '../../qb/view/messages'
import { NEW_PUBLICATION, PUBLICATIONS_PATH } from '../../publishing/paths'
import { spaLink } from '../../shell/links'
import { invitationsPath } from '../../shell/paths'
import type { InvitedPublication } from './api'
import { INVITE_ID } from './ids'
import './messages'

/**
 * The left column (board S19b): one sentence, then one row per publication for invited people only, the current one
 * outlined; a draft says its list can be sent once it starts. None: why, and the way to make one.
 */
export function InvitedPublications({ publications, currentId, loading }: {
  publications: InvitedPublication[] | undefined
  currentId: string | undefined
  loading: boolean
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tView } = useTranslation(QBVIEW)
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (
    <nav aria-label={t('invitationsPage.publications')} className="flex min-w-0 flex-[1_1_280px] flex-col gap-2"
      data-testid="invited-pubs">
      {/* S0i: the introduction is behind the ⓘ after the tab 「邀请名单」 (AreaPageHeader's tabTip). */}
      {loading ? (
        // One grey card where the first publication (or the 「还没有」 card) comes; the list grows downwards from it.
        [0].map((i) => (
          <div key={i} className="flex flex-col gap-2 rounded-xl border px-3.5 py-3" data-testid="invited-pubs-placeholder">
            <Skeleton className="h-[15px] w-[70%]" />
            <Skeleton className="h-3 w-[85%]" />
          </div>
        ))
      ) : publications && publications.length > 0 ? (
        publications.map((p) => {
          const current = p.publicationId === currentId
          const status = t(`invitationsPage.status.${p.status}`, { defaultValue: p.status })
          return <Fragment key={p.publicationId}>{spaLink(invitationsPath(p.publicationId), {
            'data-testid': INVITE_ID.publication,
            'data-publication': p.publicationId,
            'aria-current': current ? 'page' : undefined,
            className: cn('focus-visible:ring-ring flex flex-col gap-0.5 rounded-xl border px-3.5 py-3 outline-none',
              'hover:bg-accent/40 focus-visible:ring-2',
              current ? 'border-foreground bg-card' : 'border-border'),
            children: <>
              <span className="text-[15px] font-bold break-words">{p.name}</span>
              <span className="text-muted-foreground text-[13px]">
                {p.status === 'DRAFT'
                  ? t('invitationsPage.pubLineDraft', { status, listed: n(p.listed) })
                  : t('invitationsPage.pubLine', { status, listed: n(p.listed), passed: tView('passed', { count: p.passed }) })}
              </span>
            </>,
          })}</Fragment>
        })
      ) : (
        <div className="bg-card flex flex-col items-start gap-3 rounded-xl border px-3.5 py-3"
          data-testid={INVITE_ID.publicationsEmpty}>
          <p className="text-sm leading-relaxed">{t('invitationsPage.empty')}</p>
          <Button asChild variant="outline" className="h-auto rounded-full py-2 whitespace-normal">
            {spaLink(`${PUBLICATIONS_PATH}/${NEW_PUBLICATION}`, { 'data-testid': INVITE_ID.publicationsNew,
              children: t('invitationsPage.emptyAction') })}
          </Button>
        </div>
      )}
    </nav>
  )
}
