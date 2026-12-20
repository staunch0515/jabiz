import { cn } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { QBVIEW } from './messages'
import { openTime, openTimeText } from './openTime'

/**
 * Board ⑦e: the open time's one sentence ("长期开放" / "还剩 6 天 8 小时" / "截止 12月14日"), under a day in the warning
 * colour and bold (`data-soon`). Nothing once it has ended, or without a now for an end (a preview).
 */
export function OpenTimeText({ endAt, now, testId, className, soonClassName = 'text-warning font-semibold' }: {
  endAt: string | null | undefined
  now: string | number | Date | undefined
  testId?: string
  className?: string
  /** The look of under a day (the start page has its own weight for the rest). */
  soonClassName?: string
}) {
  const { t, i18n } = useTranslation(QBVIEW)
  if (now === undefined && endAt) return null
  const open = openTime(endAt, now ?? 0)
  if (!open) return null
  const { key, values } = openTimeText(open, i18n.language)
  const soon = open.form === 'left' && open.soon
  return (
    <span className={cn(className, soon && soonClassName)} data-testid={testId} data-form={open.form}
      data-soon={soon || undefined}>
      {t(key, values)}
    </span>
  )
}
