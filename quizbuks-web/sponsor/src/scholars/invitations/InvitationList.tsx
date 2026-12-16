import { Button, cn, Input, notify, Skeleton } from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { removeInvitation, resendInvitation, searchInvitations, type InvitationRow,
  type InvitationSummary } from '../../publishing/api'
import { useDebounced } from '../../publishing/shared'
import { problemText } from '../../qb/problems'
import { filterCounts, GROUP_OF, INVITATIONS_PAGE_QUERY } from './api'
import { FILTER_KEYS, INVITE_ID, type FilterKey } from './ids'
import { dayWord } from './time'
import './messages'
import { InfoTip } from '../../infotip/InfoTip'

/** The reasons `jabiz.mail.refused` gives (platform decision D87), as `bounceReason` keeps them. */
const BOUNCE_REASONS = ['MAILBOX_UNKNOWN', 'MAILBOX_UNAVAILABLE', 'DOMAIN_UNKNOWN', 'POLICY', 'OTHER']

const PAGE = 100
/** Q119e §3 B3, as the server checks them (`QbInvitations.RESEND_AFTER`, `MAX_SENDS`): the button waits for both. */
const RESEND_AFTER_MS = 24 * 3_600_000
const MAX_SENDS = 3

const PILL = 'h-8 rounded-full px-3 text-[13px] font-bold'

/**
 * The list (board S19b): the filters with their counts, "找邮箱", one row per address with its state, when, and what can
 * be done (删掉 before the mail went or when it came back; 再发 for one sent and not started), and the note under it.
 */
export function InvitationList({ publicationId, prize, summary, now }: {
  publicationId: string
  /** How the rows name the prize ("礼盒已领"). */
  prize: string
  summary: InvitationSummary | undefined
  now: Date
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<FilterKey>('all')
  const [text, setText] = useState('')
  const q = useDebounced(text.trim(), 300)
  const [limit, setLimit] = useState(PAGE)
  const n = (value: number) => value.toLocaleString(i18n.language)
  const list = useQuery({
    queryKey: [...INVITATIONS_PAGE_QUERY, 'list', publicationId, filter, q, limit],
    queryFn: () => searchInvitations({ publicationId, q, group: GROUP_OF[filter], offset: 0, limit }),
    placeholderData: keepPreviousData,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: INVITATIONS_PAGE_QUERY })
  const remove = useMutation({
    mutationFn: (row: InvitationRow) => removeInvitation(row.invitationId),
    onSuccess: async (_output, row) => {
      notify.success(t('invitationsPage.list.removed', { email: row.email }))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const resend = useMutation({
    mutationFn: (row: InvitationRow) => resendInvitation(row.invitationId),
    onSuccess: async (output, row) => {
      notify.success(t('invitationsPage.list.resent', { email: row.email, remaining: n(output.remainingToday) }))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const counts = summary ? filterCounts(summary) : null
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  return (
    <section aria-label={t('invitationsPage.list.label')} className="bg-card overflow-hidden rounded-2xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        {FILTER_KEYS.map((key) => {
          const on = key === filter
          return (
            <Button key={key} variant={on ? 'default' : 'outline'} aria-pressed={on}
              data-testid={INVITE_ID.filter(key)} data-count={counts?.[key]}
              className={cn(PILL, on && 'bg-foreground text-background hover:bg-foreground/90')}
              onClick={() => {
                setFilter(key)
                setLimit(PAGE)
              }}>
              {t(`invitationsPage.list.filters.${key}`)}{counts ? ` ${n(counts[key])}` : ''}
            </Button>
          )
        })}
        {/* S0i: the list's note behind an ⓘ after the filters (the list's label is 「名单」). */}
        <InfoTip label={t('invitationsPage.list.label')} testId="invite-list-note">{t('invitationsPage.list.note')}</InfoTip>
        <span className="flex-1" />
        <Input type="search" value={text} maxLength={100} aria-label={t('invitationsPage.list.search')}
          placeholder={t('invitationsPage.list.search')} data-testid={INVITE_ID.search}
          className="h-[34px] w-[200px] max-w-full !text-[13px]"
          onChange={(event) => {
            setText(event.target.value)
            setLimit(PAGE)
          }} />
      </div>
      {list.isError ? (
        <div role="status" className="flex items-center gap-3 border-b px-5 py-3">
          <span className="text-muted-foreground flex-1 text-sm">{problemText(list.error)}</span>
          <Button variant="outline" onClick={() => void list.refetch()}>{t('invitationsPage.retry')}</Button>
        </div>
      ) : list.isPending ? (
        [0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b px-5 py-3.5">
            <Skeleton className="h-[15px] w-[40%]" />
            <Skeleton className="h-3.5 w-[20%]" />
          </div>
        ))
      ) : items.length === 0 ? (
        <p className="text-muted-foreground border-b px-5 py-3.5 text-sm" data-testid={INVITE_ID.listEmpty}>
          {filter === 'all' && !q ? t('invitationsPage.list.empty') : t('invitationsPage.list.noMatch')}
        </p>
      ) : (
        <ul aria-busy={list.isPlaceholderData || undefined}>
          {items.map((row) => (
            <ListRow key={row.invitationId} row={row} prize={prize} now={now}
              busy={(remove.isPending && remove.variables?.invitationId === row.invitationId)
                || (resend.isPending && resend.variables?.invitationId === row.invitationId)}
              onRemove={() => remove.mutate(row)} onResend={() => resend.mutate(row)} />
          ))}
        </ul>
      )}
      {!list.isError && total > items.length && (
        <div className="border-b px-5 py-2.5">
          <Button variant="ghost" className="w-full" onClick={() => setLimit(limit + PAGE)}>
            {t('invitationsPage.list.more', { count: Math.min(PAGE, total - items.length) })}
          </Button>
        </div>
      )}
    </section>
  )
}

/** A row's state: its words and colour (the board: not sent and bounced warn, started and answered green). */
function stateOf(row: InvitationRow): { key: string; tone: 'warn' | 'good' | 'quiet' } {
  switch (row.status) {
    case 'ADDED': return { key: 'ADDED', tone: 'warn' }
    case 'QUEUED': return { key: 'QUEUED', tone: 'quiet' }
    case 'SENT': return { key: 'SENT', tone: 'quiet' }
    case 'STARTED': return { key: 'STARTED', tone: 'good' }
    case 'BOUNCED': return { key: 'BOUNCED', tone: 'warn' }
    case 'ANSWERED':
      return row.passed === true ? { key: 'PASSED', tone: 'good' }
        : row.passed === false ? { key: 'FAILED', tone: 'quiet' } : { key: 'ANSWERED', tone: 'good' }
  }
}

const TONE = { warn: 'text-warning', good: 'text-success', quiet: 'text-muted-foreground' } as const

function ListRow({ row, prize, now, busy, onRemove, onResend }: {
  prize: string
  row: InvitationRow
  now: Date
  busy: boolean
  onRemove: () => void
  onResend: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const day = (at: string) => dayWord(at, now, i18n.language, {
    today: t('invitationsPage.list.day.today'), yesterday: t('invitationsPage.list.day.yesterday') })
  const state = stateOf(row)
  let when: string
  if (row.status === 'BOUNCED') {
    const at = row.bouncedAt ?? row.lastSentAt
    // The platform's reason code (D87), in words; a code the page does not know reads as OTHER.
    const reason = row.bounceReason ? t(`invitationsPage.list.reasons.${BOUNCE_REASONS.includes(row.bounceReason)
      ? row.bounceReason : 'OTHER'}`) : null
    when = at && reason ? t('invitationsPage.list.when.bounced', { day: day(at), reason })
      : at ? day(at) : reason ?? ''
  } else if (row.status === 'ANSWERED' && row.answeredAt) {
    when = row.prizeTaken ? t('invitationsPage.list.when.prizeTaken', { day: day(row.answeredAt), prize })
      : t('invitationsPage.list.when.answered', { day: day(row.answeredAt) })
  } else if (row.status === 'STARTED' && row.startedAt) {
    when = t('invitationsPage.list.when.started', { day: day(row.startedAt) })
  } else if (row.status === 'SENT' && row.lastSentAt) {
    when = t('invitationsPage.list.when.sent', { day: day(row.lastSentAt) })
  } else {
    when = t('invitationsPage.list.when.added', { day: day(row.addedAt) })
  }
  // One button a row, as the board draws it: a sent row is resent rather than removed.
  const removable = row.status === 'ADDED' || row.status === 'QUEUED' || row.status === 'BOUNCED'
  const tooSoon = row.lastSentAt !== null && new Date(row.lastSentAt).getTime() + RESEND_AFTER_MS > now.getTime()
  const limit = row.sentCount >= MAX_SENDS
  const resendWhy = limit ? t('invitationsPage.list.resendLimit') : tooSoon ? t('invitationsPage.list.resendTooSoon') : undefined
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-5 py-3" data-testid={INVITE_ID.row}
      data-status={row.status} data-id={row.invitationId}>
      <span className="min-w-0 flex-[1_1_240px] text-[15px] break-all">{row.email}</span>
      <span className={cn('flex-[0_0_150px] text-sm font-bold', TONE[state.tone])} data-testid={INVITE_ID.rowState}>
        {t(`invitationsPage.list.states.${state.key}`)}
      </span>
      <span className="text-muted-foreground flex-[0_0_170px] text-[13px]" data-testid={INVITE_ID.rowWhen}>{when}</span>
      {/* The board keeps this column's 90 px when a row has no button, so that the columns line up. */}
      <span className="ms-auto flex flex-[0_0_90px] justify-end gap-2">
        {row.status === 'SENT' && (
          <Button variant="outline" className={PILL} disabled={busy || limit || tooSoon} title={resendWhy}
            data-testid={INVITE_ID.resend}
            aria-label={`${t('invitationsPage.list.resend')} ${row.email}`} onClick={onResend}>
            {t('invitationsPage.list.resend')}
          </Button>
        )}
        {removable && (
          <Button variant="outline" className={PILL} disabled={busy} data-testid={INVITE_ID.remove}
            aria-label={`${t('invitationsPage.list.remove')} ${row.email}`} onClick={onRemove}>
            {t('invitationsPage.list.remove')}
          </Button>
        )}
      </span>
    </li>
  )
}
