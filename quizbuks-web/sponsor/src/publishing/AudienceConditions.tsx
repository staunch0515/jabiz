import { Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jabiz/ui'
import { Plus, Users, X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { criterionOfItem, CUSTOM_ITEMS_PATH, isCustomKey, optionName, textIn, type CustomItem } from '../criteria/api'
import { CRITERIA, type Condition, type Criterion } from '../qb/audience'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import type { AudienceCount, FeeQuote, RulePrice } from './api'

/** Q119d: the rule a criterion is managed and charged by (every custom item is the one rule `custom`). */
export const ruleKeyOf = (key: string) => (isCustomKey(key) ? 'custom' : key)

/**
 * The criteria a builder offers, in the order the page shows them: the built-in ones in headquarters' order, then the
 * Sponsor's custom items in theirs (Q119d: an active one, or one a condition already uses).
 */
export function builderCriteria(rules: readonly RulePrice[] | undefined, items: readonly CustomItem[] | undefined,
  value: readonly Condition[]): Criterion[] {
  const ruleOf = (key: string) => rules?.find((rule) => rule.ruleKey === key)
  const builtIn = rules
    ? [...CRITERIA].sort((a, b) => (ruleOf(a.key)?.sortOrder ?? 0) - (ruleOf(b.key)?.sortOrder ?? 0))
    : [...CRITERIA]
  const custom = (items ?? []).filter((item) => item.status === 'ACTIVE'
    || value.some((condition) => condition.key === item.criterionKey)).map(criterionOfItem)
  return [...builtIn, ...custom]
}

/** The keys of the conditions set, in the order shown: what the count's steps ("N left") follow. */
export const conditionOrder = (rules: readonly RulePrice[] | undefined, items: readonly CustomItem[] | undefined,
  value: readonly Condition[]) => builderCriteria(rules, items, value)
  .filter((criterion) => value.some((condition) => condition.key === criterion.key)).map((criterion) => criterion.key)

type Comparison = 'atLeast' | 'atMost' | 'between'

/** How a custom number's condition reads: the open side is the item's own bound. */
function comparisonOf(condition: Condition, criterion: Criterion): Comparison {
  if (condition.max === criterion.max && condition.min !== criterion.min) return 'atLeast'
  if (condition.min === criterion.min && condition.max !== criterion.max) return 'atMost'
  return condition.min === criterion.min && condition.max === criterion.max ? 'atLeast' : 'between'
}

/**
 * A draft's matching conditions (Q47; Q119c S11 as rows; Q119d with the Sponsor's custom items): one row per
 * condition, the options or the range a taker's answers must have. Within a condition any option is enough; every
 * condition must hold. The page only offers values; the server checks them (`QB_AUDIENCE_*`).
 */
export function AudienceConditions({ value, onChange, disabled, rules, charged, lead, items, steps }: {
  value: Condition[]
  /** A first row kept elsewhere (the publication's regions: stored on it, shown as one more condition). */
  lead?: ReactNode
  onChange: (conditions: Condition[]) => void
  disabled: boolean
  /** Q47c: each rule as headquarters manage it, with the daily price for this sponsor (absent: not read yet). */
  rules?: readonly RulePrice[]
  /** Whether conditions are charged for now (the quote's `enabled`): only then are prices shown. */
  charged?: boolean
  /** Q119d: the Sponsor's custom items (absent: not read yet). */
  items?: readonly CustomItem[]
  /** Q119d: the last count's takers after each condition ("N left"), by key. */
  steps?: AudienceCount['steps']
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const lang = i18n.language
  const all = builderCriteria(rules, items, value)
  const itemOf = (key: string) => items?.find((item) => item.criterionKey === key)
  const find = (key: string) => value.find((condition) => condition.key === key)
  // Kept in the order shown, so that the server's paths (criteria[i]) follow the page.
  const put = (key: string, condition: Condition | null) => onChange(all.flatMap((criterion) => {
    if (criterion.key !== key) {
      const kept = find(criterion.key)
      return kept ? [kept] : []
    }
    return condition ? [condition] : []
  }))
  const turnOn = (criterion: Criterion) => put(criterion.key, criterion.kind === 'RANGE'
    ? (isCustomKey(criterion.key) ? { key: criterion.key, min: criterion.min, max: criterion.max }
      : { key: criterion.key, min: 20, max: 39 })
    : { key: criterion.key, options: [] })
  const labelOf = (key: string) => {
    const item = itemOf(key)
    return item ? textIn(item.question, lang) : tQb(`audience.${key}`)
  }
  const optionLabel = (key: string, option: string) => {
    const item = itemOf(key)
    return item ? optionName(item, option, lang) : tQb(`audience.${key}Options.${option}`)
  }

  const ruleOf = (key: string) => rules?.find((rule) => rule.ruleKey === ruleKeyOf(key))
  const priceOf = (criterion: Criterion) => {
    const rule = ruleOf(criterion.key)
    if (rule?.enabled === false) {
      return <span className="text-muted-foreground text-xs" data-testid={`audience-${criterion.key}-closed`}>
        {t('publishing.audience.closed')}</span>
    }
    return charged && rule?.billable ? (
      <span className="text-muted-foreground text-xs" data-testid={`audience-${criterion.key}-price`}>
        {t('publishing.audience.perDay', { price: formatKudos(rule.dailyPrice) })}
      </span>
    ) : null
  }
  const leftOf = (key: string) => {
    const step = steps?.find((s) => s.key === key)
    if (!step) return null
    return (
      <span className="text-muted-foreground text-xs tabular-nums" data-testid={`audience-${key}-left`}>
        {step.count == null ? t('publishing.audience.leftFewer', { n: step.fewerThan ?? 20 })
          : t('publishing.audience.left', { n: step.count.toLocaleString(lang) })}
      </span>
    )
  }
  const active = all.filter((criterion) => find(criterion.key))
  const offered = all.filter((criterion) => !find(criterion.key) && !isCustomKey(criterion.key))
  const offeredCustom = all.filter((criterion) => !find(criterion.key) && isCustomKey(criterion.key)
    && itemOf(criterion.key)?.status === 'ACTIVE')

  const addButton = (criterion: Criterion) => {
    const label = labelOf(criterion.key)
    const closed = ruleOf(criterion.key)?.enabled === false
    return (
      <span key={criterion.key} className="flex items-center gap-1.5" data-testid={`audience-${criterion.key}`}>
        <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={disabled || closed}
          aria-label={t('publishing.audience.limit', { criterion: label })}
          data-testid={`audience-${criterion.key}-on`} onClick={() => turnOn(criterion)}>
          <Plus aria-hidden />
          {label}
        </Button>
        {priceOf(criterion)}
      </span>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="audience-conditions">
      {/* Q119c (S11): one row per condition, every one must hold; within one, any of its options. */}
      {active.length === 0 && !lead
        ? <p className="text-muted-foreground text-sm" data-testid="audience-none">{t('publishing.audience.everybody')}</p>
        : (
          <ul className="bg-card divide-border flex flex-col divide-y rounded-xl border" aria-label={t('publishing.audience.rows')}>
            {lead && <li className="px-4 py-3">{lead}</li>}
            {active.map((criterion) => {
              const condition = find(criterion.key)!
              const label = labelOf(criterion.key)
              const custom = isCustomKey(criterion.key)
              const item = itemOf(criterion.key)
              const closed = ruleOf(criterion.key)?.enabled === false
              const comparison = custom && criterion.kind === 'RANGE' ? comparisonOf(condition, criterion) : null
              const unit = item ? textIn(item.unit, lang) : ''
              return (
                <li key={criterion.key} className="flex flex-col gap-3 px-4 py-3" data-testid={`audience-${criterion.key}`}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground text-xs">
                      {custom ? t('publishing.audience.fromCustom') : t('publishing.audience.fromProfile')}</span>
                    {!comparison && (
                      <span className="text-muted-foreground text-sm">
                        {criterion.kind === 'RANGE' ? t('publishing.audience.between')
                          : criterion.multiple ? t('publishing.audience.anyOf') : t('publishing.audience.oneOf')}
                      </span>
                    )}
                    {priceOf(criterion)}
                    <span className="ms-auto flex items-center gap-2">
                      {leftOf(criterion.key)}
                      <Button type="button" variant="ghost" size="icon" className="size-8" disabled={disabled}
                        aria-label={t('publishing.audience.remove', { criterion: label })}
                        data-testid={`audience-${criterion.key}-off`} onClick={() => put(criterion.key, null)}>
                        <X aria-hidden />
                      </Button>
                    </span>
                  </div>
                  {closed && <p className="text-destructive text-sm" role="alert">{t('publishing.audience.closedOn')}</p>}
                  {item?.status === 'DISABLED' && (
                    <p className="text-destructive text-sm" role="alert">{t('publishing.audience.itemDisabled')}</p>
                  )}
                  {criterion.kind === 'SET' && (
                    <div role="group" aria-label={label} className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                      {criterion.options.map((option) => {
                        const chosen = condition.options ?? []
                        return (
                          <div key={option} className="flex items-center gap-2">
                            <Checkbox id={`${id}-${criterion.key}-${option}`} checked={chosen.includes(option)}
                              disabled={disabled} data-testid={`audience-${criterion.key}-${option}`}
                              onCheckedChange={(checked) => put(criterion.key, { key: criterion.key, options: checked === true
                                ? criterion.options.filter((o) => o === option || chosen.includes(o))
                                : chosen.filter((o) => o !== option) })} />
                            <Label htmlFor={`${id}-${criterion.key}-${option}`} className="font-normal">
                              {optionLabel(criterion.key, option)}
                            </Label>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  {criterion.kind === 'RANGE' && (
                    <div className="flex flex-wrap items-end gap-3">
                      {comparison && (
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`${id}-${criterion.key}-cmp`} className="font-normal">
                            {t('publishing.audience.comparison')}
                          </Label>
                          <Select value={comparison} disabled={disabled} onValueChange={(next) => {
                            const lo = criterion.min ?? 0
                            const hi = criterion.max ?? 0
                            put(criterion.key, { key: criterion.key,
                              min: next === 'atMost' ? lo : condition.min ?? lo,
                              max: next === 'atLeast' ? hi : condition.max ?? hi })
                          }}>
                            <SelectTrigger id={`${id}-${criterion.key}-cmp`} className="w-32"
                              data-testid={`audience-${criterion.key}-cmp`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {(['atLeast', 'atMost', 'between'] as const).map((c) => (
                                <SelectItem key={c} value={c}>{t(`publishing.audience.comparisons.${c}`)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {(['min', 'max'] as const).filter((bound) => comparison !== (bound === 'min' ? 'atMost' : 'atLeast'))
                        .map((bound) => (
                          <div key={bound} className="flex flex-col gap-1">
                            <Label htmlFor={`${id}-${criterion.key}-${bound}`} className="font-normal">
                              {t(`publishing.audience.${bound}`)}
                            </Label>
                            <Input id={`${id}-${criterion.key}-${bound}`} inputMode="numeric" maxLength={custom ? 6 : 3}
                              className="w-24" disabled={disabled} data-testid={`audience-${criterion.key}-${bound}`}
                              value={condition[bound] == null ? '' : String(condition[bound])}
                              onChange={(event) => {
                                const digits = event.target.value.replace(/\D/g, '')
                                put(criterion.key, { ...condition, [bound]: digits === '' ? null : Number(digits) })
                              }} />
                          </div>
                        ))}
                      <p className="text-muted-foreground text-xs">
                        {custom ? t('publishing.audience.numberHint', { min: criterion.min, max: criterion.max, unit })
                          : t('publishing.audience.rangeHint', { min: criterion.min, max: criterion.max })}
                      </p>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      {(offered.length > 0 || items !== undefined) && (
        <div className="flex flex-col gap-3" data-testid="audience-add">
          <p className="text-sm font-medium">{t('publishing.audience.add')}</p>
          {/* Grouped by where the condition comes from: the Takers' profile, and the Sponsor's own items (Q119d). */}
          {offered.length > 0 && (
            <div role="group" aria-label={t('publishing.audience.groups.profile')} className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-xs">{t('publishing.audience.groups.profile')}</span>
              <div className="flex flex-wrap gap-2">{offered.map(addButton)}</div>
            </div>
          )}
          {items !== undefined && (
            <div role="group" aria-label={t('publishing.audience.groups.custom')} className="flex flex-col gap-1.5"
              data-testid="audience-add-custom">
              <span className="text-muted-foreground text-xs">{t('publishing.audience.groups.custom')}</span>
              <div className="flex flex-wrap items-center gap-2">
                {offeredCustom.map(addButton)}
                <Button asChild variant="ghost" size="sm" className="rounded-full">
                  <Link to={CUSTOM_ITEMS_PATH} data-testid="audience-new-item"><Plus aria-hidden />
                    {t('publishing.audience.newItem')}</Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {active.some((criterion) => isCustomKey(criterion.key)) && (
        <p className="text-muted-foreground text-xs" data-testid="audience-prompt-note">
          {t('publishing.audience.promptNote')}</p>
      )}
    </div>
  )
}

/** The count button and its answer: "fewer than 20", or about N (rounded down to tens). */
export function AudienceCountPanel({ count, pending, disabled, onCount }: {
  count: AudienceCount | null
  pending: boolean
  disabled: boolean
  onCount: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="audience-count">
      <p className="text-muted-foreground text-sm">{t('publishing.audience.countHint')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={disabled || pending} aria-busy={pending || undefined}
          data-testid="audience-count-button" onClick={onCount}>
          <Users aria-hidden />
          {t('publishing.audience.count')}
        </Button>
        <p role="status" className="text-sm font-medium empty:hidden" data-testid="audience-count-result">
          {count == null ? '' : count.count == null
            ? t('publishing.audience.fewer', { n: count.fewerThan ?? 20 })
            : t('publishing.audience.about', { n: count.count.toLocaleString() })}
        </p>
      </div>
    </div>
  )
}

/**
 * Q47c: what the saved conditions cost over the saved run, as the server quotes it; nothing while conditions are not
 * charged for. The page shows the quote only: it never works the fee out itself.
 */
export function AudienceFeePanel({ quote, pending, items }: { quote: FeeQuote | null; pending: boolean;
  /** The Sponsor's custom items: a custom item's line is named by its question. */
  items?: readonly CustomItem[] }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const lineName = (item: FeeQuote['items'][number]) => {
    const key = item.criterionKey ?? item.ruleKey
    if (!isCustomKey(key)) return tQb(`audience.${key}`)
    const custom = items?.find((i) => i.criterionKey === key)
    const question = custom ? textIn(custom.question, i18n.language) : ''
    return question ? `${tQb('audience.custom')} · ${question}` : tQb('audience.custom')
  }
  if (!pending && !quote?.enabled) return null
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="audience-fee">
      <h4 className="text-sm font-medium">{t('publishing.audience.fee.title')}</h4>
      <p className="text-muted-foreground text-sm">{t('publishing.audience.fee.hint')}</p>
      {pending || !quote
        ? <p className="text-muted-foreground text-sm">{t('publishing.audience.fee.loading')}</p>
        : quote.owner === null
          ? <p className="text-sm" data-testid="audience-fee-free">{t('publishing.audience.fee.free')}</p>
          : quote.items.length === 0
            ? <p className="text-sm" data-testid="audience-fee-none">{t('publishing.audience.fee.none')}</p>
            : (
              <>
                <ul className="flex flex-col gap-1 text-sm">
                  {quote.items.map((item) => (
                    <li key={item.criterionKey ?? item.ruleKey} data-testid="audience-fee-line">
                      {t('publishing.audience.fee.line', { rule: lineName(item),
                        price: formatKudos(item.dailyPrice), days: quote.days })}
                    </li>
                  ))}
                </ul>
                {quote.minimumFee > quote.subtotal && (
                  <p className="text-muted-foreground text-sm" data-testid="audience-fee-minimum">
                    {t('publishing.audience.fee.minimum', { fee: formatKudos(quote.minimumFee) })}
                  </p>
                )}
                <p className="text-sm font-medium" role="status" data-testid="audience-fee-total">
                  {t('publishing.audience.fee.total', { fee: formatKudos(quote.fee) })}
                </p>
              </>
            )}
    </div>
  )
}
