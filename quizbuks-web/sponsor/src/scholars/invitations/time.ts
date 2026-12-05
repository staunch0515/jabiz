import { shortDate } from '../../rows/RowList'

/**
 * The day a list row names (board S19b: "今天加的", "11月30日加的"): today, yesterday, else the date; no time, no zone
 * (the browser's days).
 */
export function dayWord(at: string, now: Date, language: string, words: { today: string; yesterday: string }): string {
  const date = new Date(at)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return words.today
  if (date.toDateString() === yesterday.toDateString()) return words.yesterday
  return shortDate(date, language)
}
