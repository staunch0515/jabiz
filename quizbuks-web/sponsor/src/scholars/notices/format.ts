import type { TFunction } from 'i18next'
import { rate, type NoticeRow } from '../../notices/api'
import { shortDate, shortTime } from '../../rows/RowList'

/** From this many received the server gives the starts (`qb.broadcast.stats.min-audience`, 50 by default). */
export const MIN_AUDIENCE = 50

const sent = (row: NoticeRow) => row.status === 'SENT' || row.status === 'WITHDRAWN'

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** A time with its day, as the board writes a schedule ("12月5日 10:00"), in the device's time. */
export const dayTime = (iso: string, language: string) => shortDate(new Date(iso), language, true)

/**
 * The three numbers of a row as board S19 writes them (plan Q119e §2.3): "—" before it was sent, "明天算" before the
 * day's count, the reach "N+" (rounded down by the server), the opens "N（P%）" of the reach, "少于 5" for a count the
 * server keeps back, and no starts while fewer than 50 received it.
 */
export function noticeNumbers(row: NoticeRow, t: TFunction, language: string):
  { reach: string; reads: string; starts: string } {
  const none = t('scholarNotices.none')
  if (!sent(row)) return { reach: none, reads: none, starts: none }
  if (row.snapshotAt == null) {
    const tomorrow = t('scholarNotices.tomorrow')
    return { reach: tomorrow, reads: tomorrow, starts: tomorrow }
  }
  const n = (value: number) => value.toLocaleString(language)
  const reach = row.audienceCount == null ? t('scholarNotices.fewerReach')
    : t('scholarNotices.reach', { count: n(row.audienceCount) })
  const share = rate(row.reads, row.audienceCount)
  const reads = row.reads == null ? t('scholarNotices.fewer')
    : share == null ? n(row.reads) : t('scholarNotices.rate', { count: n(row.reads), rate: share })
  const starts = row.audienceCount == null || row.audienceCount < MIN_AUDIENCE ? none
    : row.conversions == null ? t('scholarNotices.fewer') : n(row.conversions)
  return { reach, reads, starts }
}

/** The row's state line: draft, scheduled, sent today / yesterday / on a day, withdrawn, not sent. */
export function noticeState(row: NoticeRow, t: TFunction, language: string, now: Date, invited: boolean): string {
  const parts: string[] = []
  switch (row.status) {
    case 'DRAFT':
      parts.push(row.scheduledAt ? t('scholarNotices.state.draftAt', { time: dayTime(row.scheduledAt, language) })
        : t('scholarNotices.state.draft'))
      break
    case 'SCHEDULED':
      parts.push(t('scholarNotices.state.scheduled', { time: dayTime(row.scheduledAt ?? row.editedAt, language) }))
      break
    case 'CANCELLED':
      parts.push(t('scholarNotices.state.cancelled'))
      break
    default: {
      const at = new Date(row.sentAt ?? row.editedAt)
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
      parts.push(sameDay(at, now) ? t('scholarNotices.state.sentToday', { time: shortTime(at, language) })
        : sameDay(at, yesterday) ? t('scholarNotices.state.sentYesterday', { time: shortTime(at, language) })
          : t('scholarNotices.state.sentOn', { date: shortDate(at, language) }))
      if (row.status === 'WITHDRAWN') parts.push(t('scholarNotices.state.withdrawn'))
    }
  }
  if (invited) parts.push(t('scholarNotices.state.invited'))
  return parts.join(' · ')
}

/** What became of a notice that was not sent or was taken back, or null. */
export function noticeFate(row: NoticeRow, t: TFunction): string | null {
  if (row.status === 'CANCELLED' && row.cancelReason) {
    return t(`scholarNotices.fate.${row.cancelReason}`, { defaultValue: row.cancelReason })
  }
  if (row.status !== 'WITHDRAWN') return null
  return row.withdrawReason === 'QB_ACCOUNT_SUSPENDED' ? t('scholarNotices.fate.withdrawnBan')
    : row.withdrawnByAdmin ? t('scholarNotices.fate.withdrawnAdmin', { reason: row.withdrawReason ?? '' })
      : t('scholarNotices.fate.withdrawnSelf')
}
