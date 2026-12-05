import { Button, Calendar, cn, Input, Label, Popover, PopoverContent, PopoverTrigger } from '@jabiz/ui'
import { enUS, ja, zhCN } from 'react-day-picker/locale'
import { useId, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { dayTime } from './format'
import { NOTICE_ID } from './ids'
import './messages'

const LOCALES = { zh: zhCN, ja, en: enUS } as const

const pad = (n: number) => String(n).padStart(2, '0')

/** A `YYYY-MM-DDTHH:mm` value (the device's time) from a day and a time "HH:mm". */
const joined = (day: Date, time: string) =>
  `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${time || '10:00'}`

/**
 * "现在发 | 定时" and the time to send as board S19 draws them: two pills, the chosen one dark, and beside 定时 a field
 * that reads like the row's state and the preview ("12月5日 10:00"), opening a calendar and the time.
 */
export function ScheduleField({ later, at, onChange }: {
  later: boolean
  /** `YYYY-MM-DDTHH:mm` in the device's time, or empty. */
  at: string
  onChange: (change: { later?: boolean; at?: string }) => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const [open, setOpen] = useState(false)
  const day = at ? new Date(at) : undefined
  const valid = day && !Number.isNaN(day.getTime()) ? day : undefined
  const time = at.slice(11, 16)
  const options = [['now', t('scholarNotices.composer.now')], ['later', t('scholarNotices.composer.later')]] as const
  const chosen = later ? 'later' : 'now'
  const choose = (value: 'now' | 'later') => onChange({ later: value === 'later' })
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const next = chosen === 'now' ? 'later' : 'now'
    choose(next)
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next}"]`)?.focus()
  }
  return (
    <div role="radiogroup" aria-label={t('scholarNotices.composer.when')} data-testid={NOTICE_ID.when}
      className="flex flex-wrap items-center gap-2" onKeyDown={onKeyDown}>
      {options.map(([value, label]) => {
        const on = value === chosen
        return (
          <Button key={value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-value={value}
            variant="outline" onClick={() => choose(value)}
            className={cn('h-[38px] rounded-full px-3.5 text-sm font-bold',
              on && ['bg-foreground text-background border-foreground hover:bg-foreground/90 hover:text-background',
                // The outline variant's dark background would win over the chosen pill's otherwise.
                'dark:bg-foreground dark:hover:bg-foreground/90'])}>
            {label}
          </Button>
        )
      })}
      {later && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" data-testid={NOTICE_ID.at} data-value={at}
              aria-label={`${t('scholarNotices.composer.at')}：${valid ? dayTime(valid.toISOString(), i18n.language)
                : t('scholarNotices.composer.atPick')}`}
              className="h-10 w-[150px] justify-start rounded-[10px] px-3 text-[15px] font-normal tabular-nums">
              {valid ? dayTime(valid.toISOString(), i18n.language)
                : <span className="text-muted-foreground">{t('scholarNotices.composer.atPick')}</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="flex w-auto flex-col gap-2 p-2" align="start">
            <Calendar mode="single" selected={valid} defaultMonth={valid} autoFocus
              locale={LOCALES[i18n.language.split('-')[0] as keyof typeof LOCALES] ?? enUS}
              onSelect={(picked) => { if (picked) onChange({ at: joined(picked, time) }) }} />
            <div className="flex items-center gap-2 px-2 pb-1">
              <Label htmlFor={`${id}-time`} className="text-sm">{t('scholarNotices.composer.atTime')}</Label>
              <Input id={`${id}-time`} type="time" className="w-auto" value={time} disabled={!valid}
                onChange={(event) => { if (valid && event.target.value) onChange({ at: joined(valid, event.target.value) }) }} />
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
