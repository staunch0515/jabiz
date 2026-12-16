import { Button, Checkbox, cn, Input, RadioGroup, RadioGroupItem } from '@jabiz/ui'
import { Minus, Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { textIn, type AskedItem, type CustomAnswer } from './customItems'
import { QB } from './messages'

/** ㉑+'s − and ＋: 44 px circles in the boards' outline line, unfilled in both appearances. */
const STEP = 'size-11 rounded-full border-(--qb-outline) bg-transparent text-[22px] dark:border-(--qb-outline) dark:bg-transparent [&_svg]:size-5'

/**
 * One of a Sponsor's custom items as a taker answers it (Q119d ㉑+): the question, then its options as rows across
 * the column with a thin line between them, a radio button or a check box at the start and the chosen rows tinted
 * (the quiz's options are drawn so); or a number with − and ＋ beside its field, within the item's bounds. `note` goes
 * under the question (what answering it opens); `original` is the language the Sponsor wrote it in (the editor's
 * preview: the Takers' templates give it already picked).
 */
export function CustomItemQuestion({ item, value, onChange, language, original, note }: {
  item: AskedItem
  value: CustomAnswer
  onChange: (answer: CustomAnswer) => void
  language: string
  original?: string | null
  note?: ReactNode
}) {
  const { t } = useTranslation(QB)
  const id = useId()
  const question = textIn(item.question, language, original)
  const head = (
    <div className="flex flex-col gap-1 px-4 pb-2">
      <h2 id={`${id}-q`} className="text-[15px] leading-5 font-semibold" data-testid="custom-question-text">{question}</h2>
      {item.kind === 'MULTI' && <p className="text-muted-foreground text-[13px] leading-4">{t('customAnswer.several')}</p>}
      {note}
    </div>
  )

  if (item.kind === 'NUMBER') {
    const unit = textIn(item.unit, language, original)
    const number = value.number
    const set = (next: number | null) => onChange({ key: item.key, options: null,
      number: next == null ? null : Math.min(item.max, Math.max(item.min, next)) })
    return (
      <section aria-labelledby={`${id}-q`} className="flex flex-col" data-testid="custom-question" data-key={item.key}>
        {head}
        {/* ㉑+: − and ＋ are 44 px circles in the outline line, the field 44 px high with 「—」 while empty. */}
        <div className="flex items-center gap-2.5 px-4">
          <Button type="button" variant="outline" size="icon" aria-label={t('customAnswer.less')} className={STEP}
            disabled={number != null && number <= item.min} onClick={() => set((number ?? item.min + 1) - 1)}
            data-testid="custom-question-less">
            <Minus aria-hidden />
          </Button>
          <Input id={`${id}-n`} inputMode="numeric" placeholder="—"
            className="h-11 w-20 rounded-[8px] text-center text-[20px] font-bold md:text-[20px]" aria-labelledby={`${id}-q`}
            aria-describedby={`${id}-range`} value={number == null ? '' : String(number)}
            data-testid="custom-question-number"
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
              onChange({ key: item.key, options: null, number: digits === '' ? null : Number(digits) })
            }}
            onBlur={() => { if (number != null) set(number) }} />
          <Button type="button" variant="outline" size="icon" aria-label={t('customAnswer.more')} className={STEP}
            disabled={number != null && number >= item.max} onClick={() => set(number == null ? item.min : number + 1)}
            data-testid="custom-question-more">
            <Plus aria-hidden />
          </Button>
          {unit && <span className="text-muted-foreground text-[15px]">{unit}</span>}
        </div>
        <p id={`${id}-range`} className="text-muted-foreground px-4 pt-2 text-[13px] leading-4">
          {t('customAnswer.range', { min: item.min, max: item.max })}
        </p>
      </section>
    )
  }

  const chosen = value.options ?? []
  const rows = item.options.map((option) => {
    const checked = chosen.includes(option.code)
    const optionId = `${id}-${option.code}`
    return (
      <li key={option.code}>
        <label htmlFor={optionId} data-testid="custom-question-option" data-checked={checked || undefined}
          className={cn('flex min-h-12 cursor-pointer items-center gap-3 px-4 py-3 text-[15px] leading-5',
            checked ? 'bg-accent' : 'hover:bg-accent/60')}>
          {/* 20 px marks, as the answer page's option rows (㉑+). */}
          {item.kind === 'SINGLE' ? <RadioGroupItem id={optionId} value={option.code}
            className="data-[state=checked]:border-primary size-5 border-2 [&_svg]:size-2.5" />
            : <Checkbox id={optionId} checked={checked} className="size-5 rounded-[5px] border-2" onCheckedChange={(next) => onChange({ key: item.key, number: null,
                options: next === true ? item.options.map((o) => o.code).filter((c) => c === option.code || chosen.includes(c))
                  : chosen.filter((c) => c !== option.code) })} />}
          <span className="min-w-0 flex-1">{textIn(option.name, language, original) || option.code}</span>
        </label>
      </li>
    )
  })
  const list = <ul className="divide-border flex flex-col divide-y border-y">{rows}</ul>
  return (
    <section aria-labelledby={`${id}-q`} className="flex flex-col" data-testid="custom-question" data-key={item.key}>
      {head}
      {item.kind === 'SINGLE' ? (
        <RadioGroup value={chosen[0] ?? ''} aria-labelledby={`${id}-q`} className="gap-0"
          onValueChange={(code) => onChange({ key: item.key, options: [code], number: null })}>
          {list}
        </RadioGroup>
      ) : list}
    </section>
  )
}
