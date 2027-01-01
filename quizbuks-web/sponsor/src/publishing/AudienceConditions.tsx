import { Button, Checkbox, cn, Input, Label, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue } from '@jabiz/ui'
import { Plus, X } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { criterionOfItem, CUSTOM_ITEMS_PATH, isCustomKey, itemName, optionName, textIn, type CustomItem } from '../criteria/api'
import { CRITERIA, defaultRuleOrder, type Condition, type Criterion } from '../qb/audience'
import { CITIES, cityKey, cityName, cityOfKey } from '../qb/cities'
import { HERE_KIND, hereName, inHereOrder, useBuiltInValues } from './conditionValues'
import { MAP_PATH } from '../shell/paths'
import { useMySponsor } from '../profile/api'
// The values' join (rows.publication.itemsJoin).
import '../rows/messages'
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
  // P30 (S11-2): headquarters' order once read, else the board's (the server's default for a rule without a record).
  const order = (key: string) => ruleOf(key)?.sortOrder ?? defaultRuleOrder(key)
  const builtIn = [...CRITERIA].sort((a, b) => order(a.key) - order(b.key))
  const custom = (items ?? []).filter((item) => item.status === 'ACTIVE'
    || value.some((condition) => condition.key === item.criterionKey)).map(criterionOfItem)
  return [...builtIn, ...custom]
}

/** The keys of the conditions set, in the order shown: what the count's steps ("N left") follow. */
export const conditionOrder = (rules: readonly RulePrice[] | undefined, items: readonly CustomItem[] | undefined,
  value: readonly Condition[]) => builderCriteria(rules, items, value)
  .filter((criterion) => value.some((condition) => condition.key === criterion.key)).map((criterion) => criterion.key)

type Comparison = 'atLeast' | 'atMost' | 'between' | 'oneOf' | 'anyOf'

/** How a custom number's condition reads: the open side is the item's own bound. */
function comparisonOf(condition: Condition, criterion: Criterion): Comparison {
  if (condition.max === criterion.max && condition.min !== criterion.min) return 'atLeast'
  if (condition.min === criterion.min && condition.max !== criterion.max) return 'atMost'
  return condition.min === criterion.min && condition.max === criterion.max ? 'atLeast' : 'between'
}

/** Q119p (S11): the publication's regions, stored on it and shown as the first condition 「居住的国家或地区」. */
export interface RegionsRow {
  value: readonly string[]
  options: readonly string[]
  label: (region: string) => string
  onChange: (regions: string[]) => void
  problem?: string
  /** IP-REGION: whether the address (IP) must be there too; absent where it means nothing (everyone, a video). */
  byAddress?: { value: boolean; onChange: (value: boolean) => void }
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
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const lang = i18n.language
  // The items, their options and the tier graphs are the Sponsor's own: else as they wrote them (their language).
  const author = useMySponsor().data?.language ?? null
  const all = builderCriteria(rules, items, value)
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
  const turnOn = (criterion: Criterion) => put(criterion.key, criterion.kind === 'RANGE'
    ? (isCustomKey(criterion.key) ? { key: criterion.key, min: criterion.min, max: criterion.max }
      // Q119r: 「至少 N」 (成为学者多久, 一共合格几次): the least, up to the criterion's bound.
      : criterion.atLeast ? { key: criterion.key, min: 1, max: criterion.max }
        : { key: criterion.key, min: 20, max: 39 })
    : { key: criterion.key, options: [] })
  // Q119r: the platform's achievements, read once a condition names them (their names, and the editor's list).
  // P30: the Sponsor's own values are read with the builder: 「是我的哪一层」 is named with their tier graphs.
  const builtIn = useBuiltInValues(value.some((condition) => condition.key === 'platformAchievement'), true)
  const achievements = builtIn.achievements
  const hereValues = builtIn.here
  const tierTrees = [...new Map((hereValues.data ?? []).filter((v) => v.kind === 'TIER' && v.treeName)
    .map((v) => [v.treeId, textIn(v.treeName!, lang, author)])).values()].filter(Boolean)
  const labelOf = (key: string) => {
    const item = itemOf(key)
    if (item) return itemName(item, lang, author)
    // Board S11: 「是我的哪一层（茶客层级）」, the Sponsor's tier graphs named.
    return key === 'hereTier' && tierTrees.length > 0
      ? t('publishing.audience.hereTierOf', { item: tQb('audience.hereTier'), trees: tierTrees.join(t('rows.publication.itemsJoin')) })
      : tQb(`audience.${key}`)
  }
  const optionLabel = (key: string, option: string) => {
    const item = itemOf(key)
    return item ? optionName(item, option, lang, author) : builtIn.option(key, option)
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
  const addable = (criterion: Criterion): Addable => ({
    key: criterion.key, label: labelOf(criterion.key), price: priceOf(criterion),
    closed: ruleOf(criterion.key)?.enabled === false, added: !!find(criterion.key), onAdd: () => turnOn(criterion) })
  const active = all.filter((criterion) => find(criterion.key))
  // The last row leaves what the count says, 「约 640 人」: 「剩 约 640」 (board S11).
  const lastKey = active.length > 0 ? active[active.length - 1].key : 'regions'
  const leftText = (key: string, step: { count: number | null; fewerThan: number | null } | null | undefined) => !step ? null
    : step.count == null ? t('publishing.audience.leftFewer', { n: step.fewerThan ?? 20 })
      : t(key === lastKey ? 'publishing.audience.leftAbout' : 'publishing.audience.left', { n: step.count.toLocaleString(lang) })
  const used = active.filter((criterion) => isCustomKey(criterion.key))

  const valuesOf = (criterion: Criterion, condition: Condition, comparison: Comparison): string[] => {
    if (criterion.kind === 'SET') {
      return inHereOrder(criterion.key, condition.options ?? [], hereValues.data).map((option) => optionLabel(criterion.key, option))
    }
    const item = itemOf(criterion.key)
    const unit = item ? textIn(item.unit, lang, author)
      : criterion.atLeast ? t(`publishing.audience.${criterion.atLeast}`) : t('publishing.audience.years')
    if (comparison === 'atLeast') return condition.min == null ? [] : [t('publishing.audience.oneValue', { n: condition.min, unit })]
    if (comparison === 'atMost') return condition.max == null ? [] : [t('publishing.audience.oneValue', { n: condition.max, unit })]
    return condition.min == null || condition.max == null ? []
      : [t('publishing.audience.rangeValue', { min: condition.min, max: condition.max, unit })]
  }

  const row = ({ key, label, source, comparison, comparisons, onComparison, values, editor, left, onRemove, notes }: {
    key: string; label: string; source: string; comparison: Comparison; comparisons: readonly Comparison[]
    onComparison?: (next: Comparison) => void; values: string[]; editor: ReactNode; left: string | null
    onRemove: () => void; notes?: ReactNode }) => (
    <li key={key} className="bg-background flex flex-col gap-2 rounded-xl border px-3 py-2.5" data-testid={`audience-${key}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 flex-col">
          <span className="font-bold">{label}</span>
          <span className="text-muted-foreground text-xs">{source}</span>
        </span>
        <Select value={comparison} disabled={disabled}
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
          <PopoverContent align="start" className="flex w-auto max-w-[calc(100vw-2rem)] flex-col gap-3 p-3"
            data-testid={key === 'regions' ? 'publication-regions' : `audience-${key}-editor`}>
            {editor}
          </PopoverContent>
        </Popover>
        <span className="ms-auto flex items-center gap-2">
          {left && <span className="text-muted-foreground text-sm tabular-nums" data-testid={`audience-${key}-left`}>{left}</span>}
          <Button type="button" variant="ghost" size="icon" className="size-8" disabled={disabled}
            aria-label={t('publishing.audience.remove', { criterion: label })}
            data-testid={`audience-${key}-off`} onClick={onRemove}>
            <X aria-hidden />
          </Button>
        </span>
      </div>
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
        {regions.byAddress && (
          <div className="flex items-start gap-2">
            <Checkbox id={`${id}-by-address`} checked={regions.byAddress.value} disabled={disabled} className="mt-0.5"
              aria-describedby={`${id}-by-address-hint`} data-testid="publication-regions-by-address"
              onCheckedChange={(checked) => regions.byAddress!.onChange(checked === true)} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <Label htmlFor={`${id}-by-address`} className="font-bold">{t('publishing.audience.byAddress')}</Label>
              <span id={`${id}-by-address-hint`} className="text-muted-foreground text-sm leading-relaxed">
                {t('publishing.audience.byAddressHint')}</span>
            </span>
          </div>
        )}
      </> }))
  }
  for (const criterion of active) {
    const condition = find(criterion.key)!
    const label = labelOf(criterion.key)
    const custom = isCustomKey(criterion.key)
    const item = itemOf(criterion.key)
    const closed = ruleOf(criterion.key)?.enabled === false
    const comparison: Comparison = criterion.kind === 'SET' ? (criterion.multiple ? 'anyOf' : 'oneOf')
      : custom ? comparisonOf(condition, criterion) : criterion.atLeast ? 'atLeast' : 'between'
    const comparisons: Comparison[] = criterion.kind === 'SET' || (!custom && criterion.atLeast) ? [comparison]
      : custom ? ['atLeast', 'atMost', 'between'] : ['between']
    const unit = item ? textIn(item.unit, lang, author) : criterion.atLeast ? t(`publishing.audience.${criterion.atLeast}`) : ''
    const pickOptions = (options: string[]) => put(criterion.key, { key: criterion.key, options })
    // Q119r: the values of the new items are not drawn (S11 draws the chips only): built like the others' popovers.
    const editor = criterion.key === 'city'
      ? <CityPicker label={label} chosen={condition.options ?? []} disabled={disabled} onPick={pickOptions} />
      : criterion.key === 'platformAchievement'
        ? (achievements.data === undefined
          ? <p className="text-muted-foreground text-sm">{t('publishing.audience.loadingAchievements')}</p>
          : achievements.data.length === 0 && (condition.options ?? []).length === 0
            ? <p className="text-muted-foreground text-sm" data-testid="audience-platformAchievement-none">
              {t('publishing.audience.noAchievements')}</p>
            : checkboxes(criterion.key, label, [...new Set([...achievements.data.map((a) => a.achievementId),
              ...(condition.options ?? [])])], condition.options ?? [], (option) => optionLabel(criterion.key, option),
            pickOptions))
      : HERE_KIND[criterion.key]
        ? (hereValues.isError
          ? <p className="text-destructive text-sm" role="alert">{t('publishing.audience.valuesFailed')}</p>
          : hereValues.data === undefined
          ? <p className="text-muted-foreground text-sm">{t('publishing.audience.loadingValues')}</p>
          : (() => {
            const own = hereValues.data.filter((v) => v.kind === HERE_KIND[criterion.key])
            const chosen = condition.options ?? []
            if (own.length === 0 && chosen.length === 0) {
              return HERE_KIND[criterion.key] === 'TIER'
                ? <p className="text-muted-foreground flex flex-wrap gap-x-2 text-sm" data-testid={`audience-${criterion.key}-none`}>
                  {t('publishing.audience.noTiers')}
                  <Link to={MAP_PATH} className="text-primary font-medium">{t('publishing.audience.makeTiers')}</Link></p>
                : <p className="text-muted-foreground text-sm" data-testid={`audience-${criterion.key}-none`}>
                  {t(HERE_KIND[criterion.key] === 'QUIZ' ? 'publishing.audience.noQuizzes'
                    : 'publishing.audience.noOwnAchievements')}</p>
            }
            const nameOf = (id: string) => {
              const found = own.find((v) => v.id === id)
              return found ? hereName(found, lang, author) : '…'
            }
            return checkboxes(criterion.key, label, [...new Set([...own.map((v) => v.id), ...chosen])], chosen,
              nameOf, pickOptions)
          })())
      : criterion.kind === 'SET'
      ? checkboxes(criterion.key, label, criterion.options, condition.options ?? [],
        (option) => optionLabel(criterion.key, option), pickOptions)
      : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-3">
            {(['min', 'max'] as const).filter((bound) => comparison !== (bound === 'min' ? 'atMost' : 'atLeast'))
              .map((bound) => (
                <div key={bound} className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-${criterion.key}-${bound}`} className="font-normal">
                    {comparison === 'between' ? t(`publishing.audience.${bound}`) : label}
                  </Label>
                  <Input id={`${id}-${criterion.key}-${bound}`} inputMode="numeric"
                    maxLength={custom ? 6 : String(criterion.max ?? 999).length}
                    className="w-24" disabled={disabled} data-testid={`audience-${criterion.key}-${bound}`}
                    value={condition[bound] == null ? '' : String(condition[bound])}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, '')
                      put(criterion.key, { ...condition, [bound]: digits === '' ? null : Number(digits) })
                    }} />
                </div>
              ))}
          </div>
          <p className="text-muted-foreground text-xs">
            {custom ? t('publishing.audience.numberHint', { min: criterion.min, max: criterion.max, unit })
              : criterion.atLeast ? t('publishing.audience.atLeastHint', { min: criterion.min, max: criterion.max, unit })
                : t('publishing.audience.rangeHint', { min: criterion.min, max: criterion.max })}
          </p>
        </div>
      )
    rows.push(row({ key: criterion.key, label,
      source: custom ? t('publishing.audience.fromCustom')
        : criterion.group === 'platform' ? t('publishing.audience.fromPlatform')
          : criterion.group === 'here' ? t('publishing.audience.fromHere') : t('publishing.audience.fromProfile'),
      comparison, comparisons, values: valuesOf(criterion, condition, comparison), editor,
      onComparison: (next) => {
        const lo = criterion.min ?? 0
        const hi = criterion.max ?? 0
        put(criterion.key, { key: criterion.key,
          min: next === 'atMost' ? lo : condition.min ?? lo,
          max: next === 'atLeast' ? hi : condition.max ?? hi })
      },
      left: leftText(criterion.key, steps?.find((s) => s.key === criterion.key)),
      onRemove: () => put(criterion.key, null),
      notes: <>
        {closed && <p className="text-destructive text-sm" role="alert">{t('publishing.audience.closedOn')}</p>}
        {item?.status === 'DISABLED' && (
          <p className="text-destructive text-sm" role="alert">{t('publishing.audience.itemDisabled')}</p>
        )}
      </> }))
  }

  return (
    <div className="flex flex-col gap-3" data-testid="audience-conditions">
      {rows.length === 0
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
      <AddCondition disabled={disabled} items={items}
        profile={[
          ...(regions ? [{ key: 'regions', label: t('publishing.audience.regionsItem'), price: null, closed: false,
            added: showRegions, onAdd: () => setRegionsOn(true) }] : []),
          ...all.filter((criterion) => !isCustomKey(criterion.key) && (criterion.group ?? 'profile') === 'profile')
            .map(addable),
        ]}
        here={all.filter((criterion) => !isCustomKey(criterion.key) && criterion.group === 'here').map(addable)}
        platform={all.filter((criterion) => !isCustomKey(criterion.key) && criterion.group === 'platform').map(addable)}
        custom={all.filter((criterion) => isCustomKey(criterion.key)
          && (itemOf(criterion.key)?.status === 'ACTIVE' || !!find(criterion.key))).map(addable)} />
      {(countLine || used.length > 0) && (
        <div className="bg-primary/10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3.5"
          data-testid="audience-count-panel">
          {countLine}
          {used.length > 0 && (
            <p className="min-w-0 flex-[1_1_16rem] text-sm leading-relaxed" data-testid="audience-prompt-note">
              {t('publishing.audience.promptNamed', {
                items: used.map((criterion) => t('publishing.audience.quoted', { text: labelOf(criterion.key) }))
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
function CityPicker({ label, chosen, disabled, onPick }: { label: string; chosen: readonly string[]; disabled: boolean
  onPick: (keys: string[]) => void }) {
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
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const author = useMySponsor().data?.language ?? null
  const lineName = (item: FeeQuote['items'][number]) => {
    const key = item.criterionKey ?? item.ruleKey
    if (!isCustomKey(key)) return tQb(`audience.${key}`)
    const custom = items?.find((i) => i.criterionKey === key)
    const question = custom ? itemName(custom, i18n.language, author) : ''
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

/** Q119p: a condition as one line of the closed section's summary: 「年龄：20 – 45 岁」, 「兴趣：茶、旅行」. */
export function useConditionLine(items: readonly CustomItem[] | undefined) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const lang = i18n.language
  const builtIn = useBuiltInValues()
  const author = useMySponsor().data?.language ?? null
  return (condition: Condition) => {
    const item = items?.find((i) => i.criterionKey === condition.key)
    const label = item ? itemName(item, lang, author) : tQb(`audience.${condition.key}`)
    const unit = item ? textIn(item.unit, lang, author) : ''
    const values = !item ? builtIn.values(condition).join(t('rows.publication.itemsJoin'))
      : condition.options
        ? condition.options.map((option) => optionName(item, option, lang, author)).join(t('rows.publication.itemsJoin'))
        : condition.min != null && condition.max != null
          ? t('publishing.audience.rangeValue', { min: condition.min, max: condition.max, unit }) : ''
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
