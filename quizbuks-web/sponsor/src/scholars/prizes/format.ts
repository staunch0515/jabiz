import type { TFunction } from 'i18next'
import { shortDate, shortTime } from '../../rows/RowList'
import type { PrizeKind } from './api'

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/**
 * A time as the board writes it, to the minute and without a zone: today "13:52", yesterday "昨天 13:52", earlier
 * the date ("12月1日"; with the time when `earlierWithTime`).
 */
export function whenText(at: string, now: Date, lang: string, t: TFunction, earlierWithTime = false): string {
  const date = new Date(at)
  if (sameDay(date, now)) return shortTime(date, lang)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(date, yesterday)) return t('prizes.yesterday', { time: shortTime(date, lang) })
  return shortDate(date, lang, earlierWithTime)
}

/**
 * What the Taker gets, as the row says it: the prize and "1 份" (one prize a row, plan §4.8), or the cash in yen as
 * board S15–17b writes it (「现金 ¥3,000」; the Sponsor pays money, 1 学分 = ¥1).
 */
export function prizeText(kind: PrizeKind, description: string | null, amount: number, t: TFunction, lang: string): string {
  if (kind === 'CASH') return t('prizes.cash', { amount: `¥${Math.round(amount).toLocaleString(lang)}` })
  return t('prizes.one', { prize: (description ?? '').split('\n')[0] })
}
