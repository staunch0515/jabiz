import { Button, Checkbox, cn, Input, Label, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue } from '@jabiz/ui'
import { Plus, X } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { criterionOfItem, CUSTOM_ITEMS_PATH, isCustomKey, type CustomItem } from '../criteria/api'
import { type Condition, type Criterion, type Param, type Values } from '../qb/audience'
import { CITIES, cityKey, cityName, cityOfKey } from '../qb/cities'
import { useConditionTexts, type ConditionTexts } from './conditionValues'
import { PostalPicker } from './postal/PostalPicker'
import { MAP_PATH } from '../shell/paths'
// The values' join (rows.publication.itemsJoin).
import '../rows/messages'
import { Link } from '../qb/router'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import type { AudienceCount, FeeQuote, RulePrice } from './api'

/** Q119d: the rule a criterion is managed and charged by (every custom item is the one rule `custom`). */
export const ruleKeyOf = (key: string) => (isCustomKey(key) ? 'custom' : key)

/**
 * The criteria a builder offers, in the order the page shows them: the catalogue's, in headquarters' order, then the
 * Sponsor's custom items in theirs (Q119d: an active one, or one a condition already uses).
 */
export function builderCriteria(catalog: readonly Criterion[] | undefined, items: readonly CustomItem[] | undefined,
  value: readonly Condition[]): Criterion[] {
  // Nothing until the catalogue is read: a change saves every row, and those not known yet must not be lost.
  if (!catalog) return []
  const custom = (items ?? []).filter((item) => item.status === 'ACTIVE'
    || value.some((condition) => condition.key === item.criterionKey)).map(criterionOfItem)
  return [...catalog.filter((criterion) => criterion.kind !== 'CUSTOM'), ...custom]
}

/** The keys of the conditions set, in the order shown: what the count's steps ("N left") follow. */
export const conditionOrder = (catalog: readonly Criterion[] | undefined, items: readonly CustomItem[] | undefined,
  value: readonly Condition[]) => builderCriteria(catalog, items, value)
  .filter((criterion) => value.some((condition) => condition.key === criterion.key)).map((criterion) => criterion.key)

type Comparison = 'atLeast' | 'atMost' | 'between' | 'oneOf' | 'anyOf'

/** How a range's condition reads while nobody chose: a side at the criterion's own bound is open. */
function comparisonOf(condition: Condition, criterion: Criterion): Comparison {
  if (criterion.atLeast || condition.max === criterion.max) return 'atLeast'
  return condition.min === criterion.min ? 'atMost' : 'between'
}

/** A condition just added: no option yet, a range at its bounds (「至少 N」 at 1), a computation's own first values. */
function startOf(criterion: Criterion): Condition {
  const { key, min = 0, max = 0 } = criterion
  if (criterion.kind === 'SET') return { key, options: [] }
  if (criterion.kind === 'PARAMS') {
    return { key, params: Object.fromEntries(criterion.params.map((param) => [param.name, param.default ?? null])) }
  }
  return { key, min: criterion.atLeast ? Math.max(min, 1) : min, max }
}

/** Q119p (S11): the publication's regions, stored on it and shown as the first condition 「居住的国家或地区」. */
export interface RegionsRow {
  value: readonly string[]
  options: readonly string[]
  label: (region: string) => string
  onChange: (regions: string[]) => void
  problem?: string
}

const pill = 'h-7 rounded-full border px-2.5 text-sm'

/**
 * A draft's matching conditions as board S11 draws them (Q47; Q119c rows; Q119d custom items; Q119p the board's row):
 * 「满足以下全部」, then one row per condition: the item and where it comes from, how it compares, its values as chips (pressed,
 * they open the values to change: the board does not draw how), the Takers left after it and ×. 「＋ 加条件」 finds an
 * item by name in its groups. Within a condition any value is enough; every condition must hold. The page only offers
 * values; the server checks them (`QB_AUDIENCE_*`).
 */
export function AudienceConditions({ value, onChange, disabled, rules, charged, regions, items, steps, reached,
  sponsorName, countLine }: {
  value: Condition[]
  /** The regions' row, first (absent: none). */
  regions?: RegionsRow
  onChange: (conditions: Condition[]) => void
  disabled: boolean
  /** Q47c: each rule as headquarters manage it, with the daily price for this sponsor (absent: not read yet). */
  rules?: readonly RulePrice[]
  /** Whether conditions are charged for now (the quote's `enabled`): only then are prices shown (in 「＋ 加条件」). */
  charged?: boolean
  /** Q119d: the Sponsor's custom items (absent: not read yet). */
  items?: readonly CustomItem[]
  /** Q119d: the last count's takers after each condition ("N left"), by key. */
  steps?: AudienceCount['steps']
  /** Q119p: the last count's takers the regions reach, before any condition. */
  reached?: AudienceCount['reached']
  /** The Sponsor's name, for the note on the custom items (「回答云岭茶舍的 1 个问题」). */
  sponsorName?: string | null
  /** Q119p (S11): the count (「现在满足条件的学者 约 640 人」), first in the pale panel ending the section, the note beside it. */
  countLine?: ReactNode
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const lang = i18n.language
  const texts = useConditionTexts(items)
  const all = builderCriteria(texts.catalog, items, value)
  const itemOf = (key: string) => items?.find((item) => item.criterionKey === key)
  const find = (key: string) => value.find((condition) => condition.key === key)
  // The regions' row is there while it has regions, or once added (removed, the publication is for every region).
  const [regionsOn, setRegionsOn] = useState(() => (regions?.value.length ?? 0) > 0)
  const showRegions = !!regions && (regionsOn || regions.value.length > 0)
  // Kept in the order shown, so that the server's paths (criteria[i]) follow the page.
  const put = (key: string, condition: Condition | null) => onChange(all.flatMap((criterion) => {
    if (criterion.key !== key) {
      const kept = find(criterion.key)
      return kept ? [kept] : []
    }
    return condition ? [condition] : []
  }))
  const turnOn = (criterion: Criterion) => put(criterion.key, startOf(criterion))
  // How a range is compared, as chosen here: its bounds alone do not say it (「介于」 up to the criterion's bound).
  const [chosen, setChosen] = useState<Record<string, Comparison>>({})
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
  const addable = (criterion: Criterion): Addable => ({
    key: criterion.key, label: texts.fullLabel(criterion), price: priceOf(criterion),
    closed: ruleOf(criterion.key)?.enabled === false, added: !!find(criterion.key), onAdd: () => turnOn(criterion) })
  const active = all.filter((criterion) => find(criterion.key))
  // The last row leaves what the count says, 「约 640 人」: 「剩 约 640」 (board S11).
  const lastKey = active.length > 0 ? active[active.length - 1].key : 'regions'
  const leftText = (key: string, step: { count: number | null; fewerThan: number | null } | null | undefined) => !step ? null
    : step.count == null ? t('publishing.audience.leftFewer', { n: step.fewerThan ?? 20 })
      : t(key === lastKey ? 'publishing.audience.leftAbout' : 'publishing.audience.left', { n: step.count.toLocaleString(lang) })
  const used = active.filter((criterion) => isCustomKey(criterion.key))

  const valuesOf = (criterion: Criterion, condition: Condition, comparison: Comparison): string[] => {
    const bound = comparison === 'atLeast' ? condition.min : condition.max
    if (criterion.kind !== 'RANGE' || comparison === 'between') return texts.values(condition)
    return bound == null ? [] : [t('publishing.audience.oneValue', { n: bound, unit: texts.text(criterion.unit) })]
  }

  const row = ({ key, label, source, comparison, comparisons, onComparison, values, editor, inline, left, onRemove, notes }: {
    key: string; label: string; source: string; comparison: Comparison; comparisons: readonly Comparison[]
    onComparison?: (next: Comparison) => void; values: string[]; editor: ReactNode
    /** The editor stands open under the row's line (a computation's boxes) instead of behind its values. */
    inline?: boolean; left: string | null
    onRemove: () => void; notes?: ReactNode }) => (
    <li key={key} className="bg-background flex flex-col gap-2 rounded-xl border px-3 py-2.5" data-testid={`audience-${key}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 flex-col">
          <span className="font-bold">{label}</span>
          <span className="text-muted-foreground text-xs">{source}</span>
        </span>
        {!inline && <><Select value={comparison} disabled={disabled}
          onValueChange={(next) => onComparison?.(next as Comparison)}>
          <SelectTrigger aria-label={t('publishing.audience.opLabel', { item: label })} className="h-8 w-auto min-w-24"
            data-testid={`audience-${key}-cmp`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {comparisons.map((c) => (
              <SelectItem key={c} value={c}>{t(`publishing.audience.comparisons.${c}`)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" disabled={disabled} data-testid={`audience-${key}-values`}
              aria-label={t('publishing.audience.values', { item: label, values: values.join(t('rows.publication.itemsJoin')) })}
              className="focus-visible:ring-ring flex flex-wrap items-center gap-1.5 rounded-full outline-none focus-visible:ring-2 disabled:opacity-50">
              {values.length > 0
                ? values.map((v, i) => <span key={`${i}:${v}`} className={cn(pill, 'bg-qb-desk-ok text-qb-desk-ok-foreground inline-flex items-center border-transparent font-semibold')}>{v}</span>)
                : <span className={cn(pill, 'text-muted-foreground inline-flex items-center border-dashed')}>
                  {t('publishing.audience.pick')}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" collisionPadding={16} className="flex max-h-(--radix-popover-content-available-height) w-auto max-w-[calc(100vw-2rem)] flex-col gap-3 overflow-y-auto p-3"
            data-testid={key === 'regions' ? 'publication-regions' : `audience-${key}-editor`}>
            {editor}
          </PopoverContent>
        </Popover></>}
        <span className="ms-auto flex items-center gap-2">
          {left && <span className="text-muted-foreground text-sm tabular-nums" data-testid={`audience-${key}-left`}>{left}</span>}
          <Button type="button" variant="ghost" size="icon" className="size-8" disabled={disabled}
            aria-label={t('publishing.audience.remove', { criterion: label })}
            data-testid={`audience-${key}-off`} onClick={onRemove}>
            <X aria-hidden />
          </Button>
        </span>
      </div>
      {inline && editor}
      {notes}
    </li>
  )

  const checkboxes = (key: string, label: string, options: readonly string[], chosen: readonly string[],
    name: (option: string) => string, onPick: (next: string[]) => void) => (
    <div role="group" aria-label={label} className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {options.map((option) => (
        <div key={option} className="flex items-center gap-2">
          <Checkbox id={`${id}-${key}-${option}`} checked={chosen.includes(option)} disabled={disabled}
            data-testid={key === 'regions' ? 'publication-region' : `audience-${key}-${option}`}
            data-region={key === 'regions' ? option : undefined}
            onCheckedChange={(checked) => onPick(checked === true
              ? options.filter((o) => o === option || chosen.includes(o))
              : chosen.filter((o) => o !== option))} />
          <Label htmlFor={`${id}-${key}-${option}`} className="font-normal">{name(option)}</Label>
        </div>
      ))}
    </div>
  )

  const rows: ReactNode[] = []
  if (regions && showRegions) {
    const label = t('publishing.audience.regionsItem')
    rows.push(row({ key: 'regions', label, source: t('publishing.audience.fromProfile'), comparison: 'oneOf',
      comparisons: ['oneOf'], values: regions.options.filter((r) => regions.value.includes(r)).map(regions.label),
      editor: checkboxes('regions', label, regions.options, regions.value, regions.label, regions.onChange),
      left: leftText('regions', reached),
      onRemove: () => { setRegionsOn(false); regions.onChange([]) },
      notes: <>
        {regions.problem && <p className="text-destructive text-sm" data-testid="publication-regions-error">{regions.problem}</p>}
        {/* IP-REGION: limited to some regions, the address must be there too; no setting (region.AddressRegions). */}
        {regions.value.length > 0 && !regions.value.includes('GLOBAL') && (
          <p className="text-muted-foreground text-sm leading-relaxed" data-testid="publication-regions-address">
            {t('publishing.audience.regionsAddress')}</p>
        )}
      </> }))
  }
  for (const criterion of active) {
    const condition = find(criterion.key)!
    const label = texts.fullLabel(criterion)
    const item = itemOf(criterion.key)
    const closed = ruleOf(criterion.key)?.enabled === false
    const range = criterion.kind === 'RANGE'
    const comparison: Comparison = range ? chosen[criterion.key] ?? comparisonOf(condition, criterion)
      : criterion.multiple ? 'anyOf' : 'oneOf'
    const comparisons: Comparison[] = range && !criterion.atLeast ? ['atLeast', 'atMost', 'between'] : [comparison]
    rows.push(row({ key: criterion.key, label, source: t(`publishing.audience.${SOURCE[criterion.group]}`),
      comparison, comparisons, values: valuesOf(criterion, condition, comparison), inline: criterion.kind === 'PARAMS',
      editor: <ConditionEditor criterion={criterion} condition={condition} label={label} comparison={comparison}
        texts={texts} regions={regions?.value ?? []} disabled={disabled} checkboxes={checkboxes}
        onChange={(next) => put(criterion.key, next)} />,
      onComparison: (next) => {
        const { min: lo = 0, max: hi = 0 } = criterion
        setChosen((current) => ({ ...current, [criterion.key]: next }))
        put(criterion.key, { key: criterion.key,
          min: next === 'atMost' ? lo : condition.min ?? lo,
          max: next === 'atLeast' ? hi : condition.max ?? hi })
      },
      left: leftText(criterion.key, steps?.find((s) => s.key === criterion.key)),
      onRemove: () => {
        setChosen((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== criterion.key)))
        put(criterion.key, null)
      },
      notes: <>
        {closed && <p className="text-destructive text-sm" role="alert">{t('publishing.audience.closedOn')}</p>}
        {item?.status === 'DISABLED' && (
          <p className="text-destructive text-sm" role="alert">{t('publishing.audience.itemDisabled')}</p>
        )}
      </> }))
  }

  return (
    <div className="flex flex-col gap-3" data-testid="audience-conditions">
      {rows.length === 0 && (texts.catalog || value.length === 0)
        ? <p className="text-muted-foreground text-sm" data-testid="audience-none">{t('publishing.audience.everybody')}</p>
        : (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-bold" id={`${id}-all`}>{t('publishing.audience.allOf')}</p>
            {/* Board S11: each condition its own warm tile (12 px), the chosen values soft green. */}
            <ul className="flex flex-col gap-2" aria-labelledby={`${id}-all`}>
              {rows}
            </ul>
          </div>
        )}
      {/* Until the conditions there are have been read, only the regions can be set. */}
      {!texts.catalog && (
        <p className={cn('text-sm', texts.catalogFailed ? 'text-destructive' : 'text-muted-foreground')}
          role={texts.catalogFailed ? 'alert' : undefined} data-testid="audience-loading">
          {t(`publishing.audience.${texts.catalogFailed ? 'valuesFailed' : 'loadingValues'}`)}</p>
      )}
      <AddCondition disabled={disabled} items={texts.catalog && items}
        profile={[
          ...(regions ? [{ key: 'regions', label: t('publishing.audience.regionsItem'), price: null, closed: false,
            added: showRegions, onAdd: () => setRegionsOn(true) }] : []),
          ...all.filter((criterion) => criterion.group === 'profile')
            .map(addable),
        ]}
        here={all.filter((criterion) => criterion.group === 'here').map(addable)}
        platform={all.filter((criterion) => criterion.group === 'platform').map(addable)}
        custom={all.filter((criterion) => isCustomKey(criterion.key)
          && (itemOf(criterion.key)?.status === 'ACTIVE' || !!find(criterion.key))).map(addable)} />
      {(countLine || used.length > 0) && (
        <div className="bg-primary/10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3.5"
          data-testid="audience-count-panel">
          {countLine}
          {used.length > 0 && (
            <p className="min-w-0 flex-[1_1_16rem] text-sm leading-relaxed" data-testid="audience-prompt-note">
              {t('publishing.audience.promptNamed', {
                items: used.map((criterion) => t('publishing.audience.quoted', { text: texts.label(criterion.key) }))
                  .join(t('rows.publication.itemsJoin')),
                sponsor: sponsorName?.trim() || t('publishing.audience.theSponsor'),
                count: used.length,
              })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** Where a condition comes from, by its group. */
const SOURCE: Record<Criterion['group'], string> = { profile: 'fromProfile', here: 'fromHere', platform: 'fromPlatform',
  custom: 'fromCustom' }

type Checkboxes = (key: string, label: string, options: readonly string[], chosen: readonly string[],
  name: (option: string) => string, onPick: (next: string[]) => void) => ReactNode

interface PickerProps {
  label: string
  chosen: readonly string[]
  /** The publication's regions. */
  regions: readonly string[]
  disabled: boolean
  onPick: (options: string[]) => void
}

/** The special editors a condition's `display` names; every other condition's editor follows from its kind. */
const DISPLAYS: Record<string, (props: PickerProps) => ReactNode> = {
  city: CityPicker,
  postal: PostalPicker,
}

/** What is said of an empty list of values, by its kind. */
const NONE: Record<string, string> = { QUIZ: 'noQuizzes', TIER: 'noTiers', ACHIEVEMENT: 'noOwnAchievements',
  PLATFORM_ACHIEVEMENT: 'noAchievements' }

/** What sets a condition's values: its `display`'s own editor, else one by what it is. */
function ConditionEditor({ criterion, condition, label, comparison, texts, regions, disabled, checkboxes, onChange }: {
  criterion: Criterion
  condition: Condition
  label: string
  comparison: Comparison
  texts: ConditionTexts
  regions: readonly string[]
  disabled: boolean
  checkboxes: Checkboxes
  onChange: (next: Condition) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const { key } = criterion
  if (criterion.kind === 'PARAMS') {
    return <ParamsEditor criterion={criterion} condition={condition} label={label} texts={texts} disabled={disabled}
      onChange={onChange} />
  }
  if (criterion.kind === 'SET') {
    const picked = condition.options ?? []
    const onPick = (options: string[]) => onChange({ key, options })
    const Special = criterion.display ? DISPLAYS[criterion.display] : undefined
    if (Special) return <Special label={label} chosen={picked} regions={regions} disabled={disabled} onPick={onPick} />
    if (criterion.values) {
      const { failed, values } = texts.list(criterion.values)
      if (failed) return <p className="text-destructive text-sm" role="alert">{t('publishing.audience.valuesFailed')}</p>
      if (!values) return <p className="text-muted-foreground text-sm">{t('publishing.audience.loadingValues')}</p>
      if (values.length === 0 && picked.length === 0) {
        return (
          <p className="text-muted-foreground flex flex-wrap gap-x-2 text-sm" data-testid={`audience-${key}-none`}>
            {t(`publishing.audience.${NONE[criterion.values.kind] ?? 'noValues'}`)}
            {criterion.values.kind === 'TIER' && (
              <Link to={MAP_PATH} className="text-primary font-medium">{t('publishing.audience.makeTiers')}</Link>
            )}
          </p>
        )
      }
      return checkboxes(key, label, [...new Set([...values.map((value) => value.id), ...picked])], picked,
        (option) => texts.option(criterion, option), onPick)
    }
    if (criterion.pattern) {
      return <CodePicker criterion={criterion} label={label} chosen={picked} disabled={disabled} onPick={onPick} />
    }
    return checkboxes(key, label, criterion.options.map((option) => option.code), picked,
      (option) => texts.option(criterion, option), onPick)
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        {(['min', 'max'] as const).filter((bound) => comparison !== (bound === 'min' ? 'atMost' : 'atLeast'))
          .map((bound) => (
            <div key={bound} className="flex flex-col gap-1">
              <Label htmlFor={`${id}-${bound}`} className="font-normal">
                {comparison === 'between' ? t(`publishing.audience.${bound}`) : label}
              </Label>
              <Input id={`${id}-${bound}`} inputMode="numeric" maxLength={String(criterion.max ?? 999_999).length}
                className="w-24" disabled={disabled} data-testid={`audience-${key}-${bound}`}
                value={condition[bound] == null ? '' : String(condition[bound])}
                onChange={(event) => onChange({ ...condition, [bound]: numberOf(event.target.value) })} />
            </div>
          ))}
      </div>
      <p className="text-muted-foreground text-xs">
        {t('publishing.audience.boundsHint', { min: criterion.min, max: criterion.max, unit: texts.text(criterion.unit) })}
      </p>
    </div>
  )
}

/** The digits typed as a number; none: not set. */
function numberOf(text: string): number | null {
  const digits = text.replace(/\D/g, '')
  return digits === '' ? null : Number(digits)
}

/** The boxes of a computed condition (「主题 · 看最近多少天 · 至少合格 · 平均得分至少」), drawn from its description. */
function ParamsEditor({ criterion, condition, label, texts, disabled, onChange }: {
  criterion: Criterion
  condition: Condition
  label: string
  texts: ConditionTexts
  disabled: boolean
  onChange: (next: Condition) => void
}) {
  const id = useId()
  const given = condition.params ?? {}
  const set = (param: Param, value: string | number | null) =>
    onChange({ key: criterion.key, params: { ...given, [param.name]: value } })
  return (
    <div role="group" aria-label={label} tabIndex={-1} data-testid={`audience-${criterion.key}-values`}
      className="bg-muted/60 grid grid-cols-1 items-start gap-4 rounded-lg p-4 outline-none sm:grid-cols-2 lg:grid-cols-4">
      {criterion.params.map((param) => {
        const value = given[param.name]
        const number = typeof value === 'number' ? value : null
        const hint = `${param.min}–${param.max}`
        return (
          <div key={param.name} className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-${param.name}`}>{texts.text(param.label)}</Label>
            {param.values
              ? <ValuePicker id={`${id}-${param.name}`} testId={`audience-${criterion.key}-${param.name}`} texts={texts}
                  values={param.values} chosen={value == null ? null : String(value)} disabled={disabled}
                  onPick={(next) => set(param, next)} />
              : (
                <>
                  <span className="flex items-center gap-2 text-sm">
                    <Input id={`${id}-${param.name}`} inputMode="numeric" maxLength={String(param.max).length} className="w-20"
                      disabled={disabled} value={number == null ? '' : String(number)}
                      aria-describedby={`${id}-${param.name}-hint`}
                      aria-invalid={number == null || number < (param.min ?? 0) || number > (param.max ?? number) || undefined}
                      data-testid={`audience-${criterion.key}-${param.name}`}
                      onChange={(event) => set(param, numberOf(event.target.value))} />
                    {texts.text(param.unit)}
                  </span>
                  <span id={`${id}-${param.name}-hint`} className="text-muted-foreground text-xs">{hint}</span>
                </>
              )}
          </div>
        )
      })}
    </div>
  )
}

/** One value of a list, found by its name (a topic). */
function ValuePicker({ id, testId, values, chosen, texts, disabled, onPick }: {
  id: string
  testId: string
  values: Values
  chosen: string | null
  texts: ConditionTexts
  disabled: boolean
  onPick: (value: string) => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const { failed, values: all } = texts.list(values)
  const named = (all ?? []).map((value) => ({ id: value.id, name: texts.nameOf(value) }))
  const wanted = q.trim().toLocaleLowerCase()
  const found = named.filter((value) => value.name.toLocaleLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" disabled={disabled} className="justify-start font-normal"
          data-testid={testId}>
          {chosen === null ? t('publishing.audience.pick') : named.find((value) => value.id === chosen)?.name ?? '…'}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} className="flex w-72 flex-col gap-2 p-3">
        <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('publishing.audience.search')}
          aria-label={t('publishing.audience.search')} data-testid={`${testId}-find`} />
        {failed
          ? <p className="text-destructive text-sm" role="alert">{t('publishing.audience.valuesFailed')}</p>
          : !all
            ? <p className="text-muted-foreground text-sm">{t('publishing.audience.loadingValues')}</p>
            : found.length === 0
              ? <p className="text-muted-foreground text-sm">{t('publishing.audience.noValues')}</p>
              : (
                <ul className="flex max-h-64 flex-col overflow-y-auto">
                  {found.map((value) => (
                    <li key={value.id}>
                      <Button type="button" variant="ghost" className="w-full justify-start font-normal"
                        aria-pressed={value.id === chosen} data-testid={`${testId}-option`}
                        onClick={() => { onPick(value.id); setOpen(false) }}>{value.name}</Button>
                    </li>
                  ))}
                </ul>
              )}
      </PopoverContent>
    </Popover>
  )
}

/** The codes a condition names (learners type theirs): typed here one by one, in the form they have. */
function CodePicker({ criterion, label, chosen, disabled, onPick }: { criterion: Criterion; label: string
  chosen: readonly string[]; disabled: boolean; onPick: (codes: string[]) => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [typed, setTyped] = useState('')
  const code = typed.trim().toUpperCase()
  const fits = new RegExp(`^(?:${criterion.pattern})$`, 'u').test(code) && !chosen.includes(code)
  const add = () => {
    if (!fits) return
    onPick([...chosen, code])
    setTyped('')
  }
  return (
    <div className="flex flex-col gap-3">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} value={typed} maxLength={60} disabled={disabled} data-testid={`audience-${criterion.key}-code`}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add() } }} />
        <Button type="button" variant="outline" disabled={disabled || !fits} data-testid={`audience-${criterion.key}-add`}
          onClick={add}>{t('publishing.audience.addCode')}</Button>
      </div>
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chosen.map((each) => (
            <li key={each} className={cn(pill, 'inline-flex items-center gap-1')}>
              {each}
              <button type="button" disabled={disabled} aria-label={t('publishing.audience.remove', { criterion: each })}
                onClick={() => onPick(chosen.filter((other) => other !== each))}><X aria-hidden className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Addable { key: string; label: string; price: ReactNode; closed: boolean; added: boolean; onAdd: () => void }

/**
 * 「＋ 加条件」 as board S11 draws it: a box always open under the conditions, 「找条件项目」 beside its title, then every
 * item in its group's column (those in use too: pressed, they go to their row's values).
 */
function AddCondition({ disabled, profile, here, platform, custom, items }: { disabled: boolean; profile: Addable[]
  here: Addable[]; platform: Addable[]; custom: Addable[]; items?: readonly CustomItem[] }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [q, setQ] = useState('')
  const match = (item: Addable) => item.label.toLowerCase().includes(q.trim().toLowerCase())
  const searching = q.trim() !== ''
  // Board S11's groups: 学者资料 · 在我这里 (P30) · 在好好学习吧 · 自定义项目. Q119r: while searching, a group with no item
  // found goes with its heading (the custom items' 「＋ 新建一个项目」 too).
  const groups = [
    { key: 'profile', name: t('publishing.audience.groups.profile'), list: profile.filter(match) },
    { key: 'here', name: t('publishing.audience.groups.here'), list: here.filter(match) },
    { key: 'platform', name: t('publishing.audience.groups.platform'), list: platform.filter(match) },
    ...(items !== undefined ? [{ key: 'custom', name: t('publishing.audience.groups.custom'), list: custom.filter(match) }] : []),
  ].filter((group) => group.list.length > 0 || (!searching && (group.key !== 'platform' || platform.length > 0)))
  const pick = (item: Addable) => {
    if (!item.added) item.onAdd()
    // Added (now or before): on to its row's values, to set or change them.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="audience-${item.key}-values"]`)?.focus())
  }
  return (
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-xl border p-3.5"
      data-testid="audience-add">
      <div className="flex flex-wrap items-center gap-2.5">
        <span id={`${id}-title`} className="flex-1 font-semibold">{t('publishing.audience.add')}</span>
        <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('publishing.audience.find')}
          aria-label={t('publishing.audience.find')} data-testid="audience-find"
          className="h-9 w-full rounded-full sm:w-56" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((group) => (
          <div key={group.key} role="group" aria-label={group.name} className="flex min-w-0 flex-col gap-1.5"
            data-testid={`audience-add-${group.key}`}>
            <span className="text-muted-foreground text-xs font-semibold">{group.name}</span>
            {group.list.map((item) => (
              <button key={item.key} type="button" disabled={disabled || (item.closed && !item.added)}
                data-testid={`audience-${item.key}-on`} data-added={item.added ? 'true' : 'false'}
                className="bg-muted/60 hover:bg-accent focus-visible:ring-ring flex min-h-8 flex-wrap items-center justify-between gap-x-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 disabled:opacity-50"
                onClick={() => pick(item)}>
                <span>{item.label}</span>
                {item.price}
              </button>
            ))}
            {group.key === 'custom' && (
              <Link to={CUSTOM_ITEMS_PATH} data-testid="audience-new-item"
                className="hover:bg-accent text-primary flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1.5 text-sm">
                <Plus aria-hidden className="size-4" />{t('publishing.audience.newItem')}
              </Link>
            )}
          </div>
        ))}
      </div>
      {groups.length === 0 && searching && (
        <p className="text-muted-foreground text-sm">{t('publishing.audience.notFound')}</p>
      )}
    </div>
  )
}

/**
 * Q119r: the cities a condition 「城市」 names (not drawn on S11; built like the other values' popovers): the chosen ones,
 * then, while nothing is searched, each country's popular cities; a search finds any city of the list by any of its
 * names. A city is named by `cityKey`, as the profile save writes it.
 */
function CityPicker({ label, chosen, disabled, onPick }: Omit<PickerProps, 'regions'>) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const lang = i18n.language
  const [q, setQ] = useState('')
  const countryName = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' })
    return (code: string) => names.of(code) ?? code
  }, [lang])
  const wanted = q.trim().toLocaleLowerCase()
  const shown = Object.entries(CITIES).map(([country, list]) => ({
    country,
    cities: (wanted === ''
      ? list.hot.map((zh) => list.cities.find((city) => city.zh === zh)!).filter(Boolean)
      : list.cities.filter((city) => [city.zh, city.en, city.ja].some((name) => name.toLocaleLowerCase().includes(wanted))))
      .map((city) => ({ key: cityKey(country, city), name: cityName(city, lang) })),
  }))
  const found = shown.some((group) => group.cities.length > 0)
  // The chosen ones are listed first: a country whose cities found are all chosen goes with its heading.
  const groups = shown.map((group) => ({ ...group, cities: group.cities.filter((city) => !chosen.includes(city.key)) }))
    .filter((group) => group.cities.length > 0)
  const nameOf = (key: string) => {
    const city = cityOfKey(key)
    return city ? cityName(city, lang) : key.slice(key.indexOf(':') + 1)
  }
  const box = (key: string, name: string) => (
    <div key={key} className="flex items-center gap-2">
      <Checkbox id={`${id}-${key}`} checked={chosen.includes(key)} disabled={disabled} data-testid={`audience-city-${key}`}
        onCheckedChange={(checked) => onPick(checked === true ? [...chosen.filter((k) => k !== key), key]
          : chosen.filter((k) => k !== key))} />
      <Label htmlFor={`${id}-${key}`} className="font-normal">{name}</Label>
    </div>
  )
  return (
    <div role="group" aria-label={label} className="flex w-[min(28rem,calc(100vw-4rem))] flex-col gap-3">
      <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('publishing.audience.findCity')}
        aria-label={t('publishing.audience.findCity')} data-testid="audience-city-find" className="h-9 rounded-full" />
      <div className="flex max-h-72 flex-col gap-3 overflow-y-auto">
        {chosen.length > 0 && (
          <div className="flex flex-wrap gap-x-5 gap-y-2" data-testid="audience-city-chosen">
            {chosen.map((key) => box(key, nameOf(key)))}
          </div>
        )}
        {groups.map((group) => (
          <div key={group.country} role="group" aria-label={countryName(group.country)} className="flex flex-col gap-1.5">
            <span className="text-muted-foreground text-xs font-semibold">{countryName(group.country)}</span>
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3">
              {group.cities.map((city) => box(city.key, city.name))}
            </div>
          </div>
        ))}
        {!found && <p className="text-muted-foreground text-sm">{t('publishing.audience.noCity')}</p>}
      </div>
    </div>
  )
}

/** Q119p (S11): 「现在满足条件的学者 约 640 人」, counted by itself after each save: "fewer than 20", or about N. */
export function AudienceCountLine({ count, pending, failed, onRetry, label }: { count: AudienceCount | null; pending: boolean
  /** 需求方 2026-12-15 (S11): 「现在满足条件、用中文或日文的学者」 when it offers fewer than all three languages. */
  label?: string
  /** P30 (S11-3, ⑦d): the last count failed (and none is under way): say so, with 「重试」, never 「正在统计…」 forever. */
  failed?: boolean
  onRetry?: () => void }) {
  const { t } = useTranslation(SPONSOR)
  if (failed && !pending) {
    return (
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1" data-testid="audience-count">
        <span>{label ?? t('publishing.audience.countNow')}</span>
        <span role="alert" className="text-destructive font-semibold" data-testid="audience-count-failed">
          {t('publishing.audience.countFailed')}</span>
        {onRetry && (
          <Button type="button" variant="outline" size="sm" data-testid="audience-count-retry" onClick={onRetry}>
            {t('publishing.audience.retry')}</Button>
        )}
      </p>
    )
  }
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1" data-testid="audience-count">
      <span>{label ?? t('publishing.audience.countNow')}</span>
      <span role="status" className="text-primary text-2xl font-extrabold" data-testid="audience-count-result">
        {pending || count == null ? t('publishing.audience.counting') : count.count == null
          ? t('publishing.audience.fewer', { n: count.fewerThan ?? 20 })
          : t('publishing.audience.about', { n: count.count.toLocaleString() })}
      </span>
    </p>
  )
}

/**
 * Q47c: what the saved conditions cost over the saved run, as the server quotes it; nothing while conditions are not
 * charged for. The page shows the quote only: it never works the fee out itself.
 */
export function AudienceFeePanel({ quote, pending, items }: { quote: FeeQuote | null; pending: boolean;
  /** The Sponsor's custom items: a custom item's line is named by its question. */
  items?: readonly CustomItem[] }) {
  const { t } = useTranslation(SPONSOR)
  const texts = useConditionTexts(items)
  const lineName = (item: FeeQuote['items'][number]) => {
    const key = item.criterionKey ?? item.ruleKey
    return isCustomKey(key) && texts.find(key) ? `${texts.customName()} · ${texts.label(key)}` : texts.label(key)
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

/** Q119p: a condition as one line of the closed section's summary: 「年龄：20 – 45 岁」, 「兴趣：茶、旅行」. */
export function useConditionLine(items: readonly CustomItem[] | undefined) {
  const { t } = useTranslation(SPONSOR)
  const texts = useConditionTexts(items)
  return (condition: Condition) => {
    const label = texts.label(condition.key)
    const values = texts.values(condition).join(t('rows.publication.itemsJoin'))
    return values ? t('publishing.sectionLine.condition', { item: label, values }) : label
  }
}

/**
 * Q119p (S11 「按条件 | 只给我邀请的人」): a choice of a few as pills, a radio group (`role="radiogroup"`, each pill
 * `role="radio"` with `aria-checked`; the arrow keys move and choose, as radios do).
 */
export function PillRadios<V extends string>({ label, describedBy, value, options, onChange, disabled, testId }: {
  label: string
  describedBy?: string
  value: V
  options: readonly { value: V; label: string }[]
  onChange: (value: V) => void
  disabled?: boolean
  testId: string
}) {
  const move = (from: number, step: number) => {
    const next = options[(from + step + options.length) % options.length]
    onChange(next.value)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="${testId}-${next.value}"]`)?.focus())
  }
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} className="flex flex-wrap gap-2"
      data-testid={testId}>
      {options.map((option, i) => {
        const chosen = option.value === value
        return (
          <button key={option.value} type="button" role="radio" aria-checked={chosen} tabIndex={chosen ? 0 : -1}
            disabled={disabled} data-testid={`${testId}-${option.value}`}
            className={cn('focus-visible:ring-ring h-9 rounded-full border px-4 text-sm outline-none focus-visible:ring-2 disabled:opacity-50',
              chosen ? 'bg-primary text-primary-foreground border-primary font-semibold' : 'bg-background hover:bg-accent')}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); move(i, 1) }
              if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); move(i, -1) }
            }}>
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
