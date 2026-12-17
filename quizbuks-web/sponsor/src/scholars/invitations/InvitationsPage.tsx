import { Button, cn, notify, Skeleton, Textarea, useIsMobile } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { addInvitations, INVITATIONS_PER_CALL, readInvitationSummary, sendInvitations, splitAddresses,
  type InvitationSummary } from '../../publishing/api'
import { useMailServer } from '../../publishing/MailServerPage'
import { publicationPath } from '../../publishing/paths'
import { problemText } from '../../qb/problems'
import { prizeNamed } from '../../qb/view/prize'
import { shortDate } from '../../rows/RowList'
import { AreaPageHeader } from '../../shell/AreaPageHeader'
import { spaLink } from '../../shell/links'
import { INVITATIONS_PAGE_QUERY, invitationSummaryQuery, invitedPublicationsQuery, readInvitationsSentOn,
  readInvitedPublications, type InvitedPublication } from './api'
import { INVITE_ID, SUM_KEYS, type SumKey } from './ids'
import { InvitationList } from './InvitationList'
import { InvitedPublications } from './InvitedPublications'
import { dayIn, quotaZone, sendsPerDay } from './quota'
import './messages'
import { InfoTip } from '../../infotip/InfoTip'

/**
 * The invitation lists (Q119e, board S19b; docs/quizbuks/plans/impl/Q119e.md §2.4): on the left the publications for
 * invited people only, on the right the chosen one's figures, the box that adds addresses and sends the invitations,
 * and its list. Without a choice the first publication shows on a wide screen; on a phone the list of publications
 * and a publication's page are one column each (back by the gesture).
 */
export function InvitationsPage({ publicationId }: { publicationId?: string }) {
  const { t } = useTranslation(SPONSOR)
  const mobile = useIsMobile()
  const publications = useQuery({ queryKey: invitedPublicationsQuery, queryFn: readInvitedPublications })
  const rows = publications.data ?? []
  const chosen = rows.find((p) => p.publicationId === publicationId) ?? (mobile ? undefined : rows[0])
  const showList = !mobile || !chosen
  return (
    <div className="flex flex-col gap-[18px]" data-testid={INVITE_ID.page} data-publication={chosen?.publicationId}>
      <AreaPageHeader title={t('invitationsPage.title')} description={t('invitationsPage.description')}
        tabTip={t('invitationsPage.intro')} />
      {publications.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-[18px] py-3.5">
          <span className="text-muted-foreground flex-1">{problemText(publications.error)}</span>
          <Button variant="outline" onClick={() => void publications.refetch()}>{t('invitationsPage.retry')}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          {showList && (
            <InvitedPublications publications={publications.data} currentId={chosen?.publicationId}
              loading={publications.isPending} />
          )}
          {chosen && <Detail key={chosen.publicationId} publication={chosen} />}
        </div>
      )}
    </div>
  )
}

/** The right column: the publication's head, the five totals, adding people, the list. */
function Detail({ publication }: { publication: InvitedPublication }) {
  const { t } = useTranslation(SPONSOR)
  const [now] = useState(() => new Date())
  const id = publication.publicationId
  const summary = useQuery({ queryKey: invitationSummaryQuery(id), queryFn: () => readInvitationSummary(id) })
  return (
    <div className="flex min-w-0 flex-[999_1_640px] flex-col gap-4">
      <Head publication={publication} />
      <Sums summary={summary.data} loading={summary.isPending} />
      <AddPeople publication={publication} summary={summary.data} now={now} />
      <InvitationList publicationId={id} prize={prizeNamed(publication.prizeName, publication.prize) ?? t('invitationsPage.prize')}
        summary={summary.data} now={now} />
    </div>
  )
}

function Head({ publication }: { publication: InvitedPublication }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const parts = [t(`invitationsPage.status.${publication.status}`, { defaultValue: publication.status })]
  if (publication.endAt) parts.push(t('invitationsPage.until', { date: shortDate(new Date(publication.endAt), lang) }))
  if (publication.maxWinners !== null) {
    parts.push(t('invitationsPage.prizesLeft', {
      prize: prizeNamed(publication.prizeName, publication.prize) ?? t('invitationsPage.prize'),
      left: Math.max(0, publication.maxWinners - publication.winners).toLocaleString(lang) }))
  }
  return (
    <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5" data-testid={INVITE_ID.head}>
      <h2 className="min-w-0 flex-[1_1_240px] text-[22px] font-bold break-words">{publication.name}</h2>
      <span className="text-muted-foreground text-sm" data-testid={INVITE_ID.headLine}>{parts.join(' · ')}</span>
      {spaLink(publicationPath(publication.publicationId), { 'data-testid': INVITE_ID.open,
        className: 'text-primary focus-visible:ring-ring rounded text-sm font-bold outline-none hover:underline focus-visible:ring-2',
        children: t('invitationsPage.open') })}
    </div>
  )
}

function sumOf(key: SumKey, s: InvitationSummary): number {
  switch (key) {
    case 'listed': return s.total
    case 'unsent': return s.added + s.queued
    case 'sent': return s.sent + s.started + s.answered
    case 'started': return s.started + s.answered
    case 'answered': return s.answered
  }
}

const SUM_TONE: Record<SumKey, string> = { listed: '', unsent: 'text-warning', sent: '', started: 'text-success',
  answered: 'text-success' }

function Sums({ summary, loading }: { summary: InvitationSummary | undefined; loading: boolean }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const n = (value: number) => value.toLocaleString(i18n.language)
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
      {SUM_KEYS.map((key) => (
        <div key={key} className="bg-card flex min-w-0 flex-col gap-0.5 rounded-[14px] border px-3.5 py-3"
          data-testid={INVITE_ID.sum(key)}>
          <span className="text-muted-foreground text-[13px]">{t(`invitationsPage.sums.${key}`)}</span>
          {loading || !summary ? <Skeleton className="my-1 h-5 w-10" /> : (
            <span className={cn('text-[22px] font-bold', SUM_TONE[key])}>
              {key === 'answered'
                ? t('invitationsPage.answeredValue', { answered: n(summary.answered), passed: n(summary.passed) })
                : n(sumOf(key, summary))}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * "加人" (board S19b): the addresses, what sending does and from where, and how many mails are left today (the quota's
 * allowance and zone from the index page; said only when both are there), then add and send.
 */
function AddPeople({ publication, summary, now }: {
  publication: InvitedPublication
  summary: InvitationSummary | undefined
  now: Date
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const n = (value: number) => value.toLocaleString(i18n.language)
  const [addresses, setAddresses] = useState('')
  const emails = splitAddresses(addresses)
  const mailServer = useMailServer()
  const from = mailServer.data?.verifiedAt ? mailServer.data.fromAddress : null
  const allowance = sendsPerDay()
  const zone = quotaZone()
  const day = zone ? dayIn(now, zone) : null
  const quota = useQuery({ queryKey: [...INVITATIONS_PAGE_QUERY, 'quota', day], enabled: allowance !== null && !!day,
    queryFn: () => readInvitationsSentOn(day ?? '') })
  const left = allowance !== null && quota.data !== undefined ? Math.max(0, allowance - quota.data) : null
  const refresh = () => queryClient.invalidateQueries({ queryKey: INVITATIONS_PAGE_QUERY })
  const add = useMutation({
    mutationFn: () => addInvitations(publication.publicationId, emails),
    onSuccess: async (output) => {
      notify.success(t('invitationsPage.add.added', { added: n(output.added), skipped: n(output.skipped) }))
      setAddresses('')
      await refresh()
    },
  })
  const send = useMutation({
    mutationFn: () => sendInvitations(publication.publicationId),
    onSuccess: async (output) => {
      notify.success(t('invitationsPage.add.sent', { queued: n(output.queued), remaining: n(output.remainingToday) }))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const unsent = summary?.added ?? 0
  // S0i (reviewed by the main session): the note behind an ⓘ after 「加人」; the day's allowance stays in sight.
  const note = !from ? t('invitationsPage.add.noteNoServer') : t('invitationsPage.add.noteNoQuota', { from })
  return (
    <section aria-labelledby={`${id}-title`} data-testid={INVITE_ID.add}
      className="bg-card border-primary flex flex-col gap-2.5 rounded-2xl border-2 px-5 py-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={`${id}-title`} className="flex items-center text-[17px] font-bold">{t('invitationsPage.add.title')}
          <InfoTip label={t('invitationsPage.add.title')} testId={INVITE_ID.addNote}>{note}</InfoTip>
        </h3>
        {from && left !== null && (
          <span className="text-muted-foreground text-[13px]" data-testid="invite-add-left">
            {t('invitationsPage.add.left', { left: n(left) })}</span>
        )}
      </div>
      <form noValidate className="flex flex-col gap-2.5" onSubmit={(event) => {
        event.preventDefault()
        if (emails.length > 0 && !add.isPending) add.mutate()
      }}>
        <Textarea value={addresses} rows={3} aria-label={t('invitationsPage.add.label')}
          placeholder={t('invitationsPage.add.placeholder')} data-testid={INVITE_ID.addAddresses}
          className="rounded-xl text-sm leading-relaxed" onChange={(event) => setAddresses(event.target.value)} />
        {add.isError && <p className="text-destructive text-sm" role="alert">{problemText(add.error)}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <Button type="submit" variant="outline" className="h-[38px] rounded-full px-3.5 font-bold"
            disabled={emails.length === 0 || emails.length > INVITATIONS_PER_CALL || add.isPending}
            aria-busy={add.isPending || undefined} data-testid={INVITE_ID.addSubmit}>
            {t('invitationsPage.add.submit', { count: emails.length })}
          </Button>
          <Button type="button" className="h-10 px-5"
            disabled={publication.status !== 'LIVE' || !from || unsent === 0 || send.isPending}
            aria-busy={send.isPending || undefined} data-testid={INVITE_ID.send} onClick={() => send.mutate()}>
            {t('invitationsPage.add.send', { count: unsent })}
          </Button>
        </div>
      </form>
    </section>
  )
}
