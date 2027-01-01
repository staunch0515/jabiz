import type { ReferralPolicy } from '../qb/play'
import { formatDateTime } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Badge,
  DescriptionList,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type DescriptionItem,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Globe } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isCustomKey, itemName, optionName, textIn, useCustomItems } from '../criteria/api'
import { DIFFICULTIES, readVersions, type Difficulty } from '../content/api'
import { Thumbnail } from '../content/ContentImage'
import { versionsQuery } from '../content/paths'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'
import { criterionOf, type Condition } from '../qb/audience'
import { useBuiltInValues } from './conditionValues'
import { useRewardMethodName, useVersionName } from './naming'
import { useAudienceLanguages } from './draftSummaries'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import {
  problemPlace,
  readAudiences,
  readEndReasons,
  readInvitationStatuses,
  type Audience,
  readRegions,
  readCashStatuses,
  readDigitalCodeStatuses,
  readDigitalDeliveries,
  readDigitalStatuses,
  readRedemptionStatuses,
  timeNote,
  type DigitalDelivery,
  type Problem,
  type PublicationStatus,
  type Tier,
  type RewardMethod,
} from './api'

/** Waits until typing paused before searching. */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** A dictionary's labels by code (the code itself until the server answered). */
function useLabels(key: string, read: () => Promise<{ code: string; label: string }[]>) {
  const items = useQuery({ queryKey: ['qb', 'dict', key], queryFn: read, staleTime: Infinity })
  return (code: string) => items.data?.find((item) => item.code === code)?.label ?? code
}

/**
 * A publication's state in the Sponsor's own words (the server dictionary's labels, kept in the messages): never the
 * raw code while a dictionary is still on its way (CI showed 「LIVE」 on S12 when it had not answered yet).
 */
export function useStatusLabel() {
  const { t } = useTranslation(SPONSOR)
  return (code: string) => t(`publishing.naming.statuses.${code}`, { defaultValue: code })
}
export const useEndReasonLabel = () => useLabels('publication-end-reason', readEndReasons)
/**
 * P28 (S12-1): a region's name, never its code: the dictionary's, else (until it answers, or when it failed) the page's
 * own (「全球」).
 */
export function useRegionLabel() {
  const { t } = useTranslation(SPONSOR)
  const items = useQuery({ queryKey: ['qb', 'dict', 'region'], queryFn: readRegions, staleTime: Infinity })
  return (code: string) => items.data?.find((item) => item.code === code)?.label
    ?? t(`publishing.sectionLine.regionNames.${code}`, { defaultValue: code })
}
/** P28 (S11-4, S12-2): whether the regions' names have come (or will not: then the page's own are used). */
export function useRegionsKnown() {
  const items = useQuery({ queryKey: ['qb', 'dict', 'region'], queryFn: readRegions, staleTime: Infinity })
  return !items.isPending
}
/** S-4: the Sponsor's own words for a reward method (D1), not the dictionary's label. */
export const useRewardMethodLabel = useRewardMethodName
export const useCashStatusLabel = () => useLabels('cash-reward-status', readCashStatuses)
export const useRedemptionStatusLabel = () => useLabels('redemption-status', readRedemptionStatuses)
export const useDigitalDeliveryLabel = () => useLabels('digital-delivery', readDigitalDeliveries)
export const useDigitalStatusLabel = () => useLabels('digital-prize-status', readDigitalStatuses)
export const useDigitalCodeStatusLabel = () => useLabels('digital-code-status', readDigitalCodeStatuses)
export const useAudienceLabel = () => useLabels('publication-audience', readAudiences)
export const useInvitationStatusLabel = () => useLabels('invitation-status', readInvitationStatuses)

// Board S12: 进行中 is the solid green pill, the other states soft.
const VARIANT: Record<PublicationStatus, 'default' | 'outline' | 'secondary' | 'success' | 'warning'> = {
  DRAFT: 'outline',
  PENDING_REVIEW: 'secondary',
  SCHEDULED: 'secondary',
  LIVE: 'default',
  PAUSED: 'warning',
  FUNDS_SHORT: 'warning',
  ENDED: 'outline',
}

/**
 * A publication's state as the server names it, with what its times say beyond it (about to start or end: the state
 * follows the times within a minute).
 */
export function StatusBadge({ status, startAt, endAt, when }: {
  status: PublicationStatus
  startAt: string | null
  endAt: string | null
  /** Q119p (S12): what to say of its time instead of the note (「今天 20:00 截止」). */
  when?: string
}) {
  const { t } = useTranslation(SPONSOR)
  const label = useStatusLabel()
  // The time the page was drawn: a note about the next minute need not follow the clock.
  const [now] = useState(Date.now)
  const note = timeNote(status, startAt, endAt, now)
  return (
    <span className="flex flex-wrap items-center gap-1" data-testid="publication-status" data-status={status}>
      <Badge variant={VARIANT[status]}>{label(status)}</Badge>
      {when ? <span className="text-muted-foreground text-sm font-normal" data-testid="publication-when">{when}</span>
        : note && <span className="text-muted-foreground text-xs">{t(`publishing.note.${note}`)}</span>}
    </span>
  )
}

/** A publication's running time, or "not set". */
export function Period({ startAt, endAt }: { startAt: string | null; endAt: string | null }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <>
      {t('publishing.period', {
        start: startAt ? formatDateTime(startAt) : t('publishing.notSet'),
        end: endAt ? formatDateTime(endAt) : t('publishing.notSet'),
      })}
    </>
  )
}

/** The regions' names, joined. */
export function useRegionsText() {
  const { t } = useTranslation(SPONSOR)
  const label = useRegionLabel()
  return (regions: readonly string[]) => (regions.length > 0 ? regions.map(label).join(', ') : t('publishing.notSet'))
}

/**
 * The problems a draft would be refused for, or a refusal's, each with what it is about: the server's message names the
 * problem, the page names the field (the server's "required" says no more than that).
 */
/** The server's code for a field a draft must have before it is submitted. */
const FIELD_REQUIRED = 'QB_PUBLICATION_FIELD_REQUIRED'
/** P29 (S11-5): the problems the server words as a whole sentence (「还没有给奖励的档位：至少一档要给奖励。」). */
const WORDED_CODES: ReadonlySet<string> = new Set(['QB_TIER_NO_REWARD'])

/**
 * P29b (S11c): one problem in words, as `LabelledProblems` lists it: a missing field is 「还没填开始时间。」, any other
 * problem its place and the server's message.
 */
export function useProblemWords(): (problem: Pick<Problem, 'field' | 'message'> & { code?: string }) => string {
  const { t } = useTranslation(SPONSOR)
  return (problem) => {
    if (problem.code && WORDED_CODES.has(problem.code)) return problem.message
    const place = problemPlace(problem.field)
    if (place && problem.code === FIELD_REQUIRED) return t('publishing.summary.required', { field: t(`publishing.field.${place}`) })
    return place ? `${t(`publishing.field.${place}`)}: ${problem.message}` : problem.message
  }
}

export function LabelledProblems({ problems, testId }: {
  problems: readonly (Pick<Problem, 'field' | 'message'> & { code?: string })[]
  testId?: string
}) {
  const { t } = useTranslation(SPONSOR)
  if (problems.length === 0) return null
  return (
    <ul className="border-destructive/50 text-destructive list-disc space-y-1 rounded-lg border py-3 pr-4 pl-8 text-sm"
      data-testid={testId}>
      {problems.map((problem, i) => {
        const place = problemPlace(problem.field)
        // P29 (S11-5): a problem whose message is already a sentence in words is shown as it is, with no field name.
        if (problem.code && WORDED_CODES.has(problem.code)) {
          return <li key={i} data-testid="problem" data-field={problem.field ?? ''}>{problem.message}</li>
        }
        // P29 (S11-5): a missing field is one sentence in words, 「还没填开始时间。」, not 「开始时间: 提交前须填写此项。」.
        if (place && problem.code === FIELD_REQUIRED) {
          return (
            <li key={i} data-testid="problem" data-field={problem.field ?? ''}>
              {t('publishing.summary.required', { field: t(`publishing.field.${place}`) })}
            </li>
          )
        }
        return (
          <li key={i} data-testid="problem" data-field={problem.field ?? ''}>
            {place && <span className="font-medium">{t(`publishing.field.${place}`)}: </span>}
            {problem.message}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * P28 (⑦c): whether a query's answer is on its way (a query not asked for, or waiting on another, is not loading: its
 * line says what it knows without it).
 */
export const loadingOf = (query: { isPending: boolean; fetchStatus: string }) =>
  query.isPending && query.fetchStatus !== 'idle'

/**
 * P28 (S11-4, S12-2, ⑦c): a closed section's line while what it says is not known yet: a grey bar, never a guess
 * (「还没选知识问答」, 「所有学者」).
 */
export function SummaryPlaceholder({ section }: { section: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <Skeleton role="status" aria-label={t('publishing.sectionLine.reading')}
      className="inline-block h-3.5 w-48 max-w-full align-middle" data-testid={`publication-summary-${section}-loading`} />
  )
}

/** The quiz version a publication uses, by its quiz's versions (none once the quiz is removed). */
/**
 * F-S11: the regions that reach mainland China: mainland China is in CN and ASIA, and every country is in GLOBAL. An
 * invitation may reach anybody.
 */
export const MAINLAND_REGIONS: readonly string[] = ['GLOBAL', 'CN', 'ASIA']

export function reachesMainland(audience: Audience, regions: readonly string[]): boolean {
  return audience === 'INVITED' || regions.some((region) => MAINLAND_REGIONS.includes(region))
}

/**
 * F-S11: "mainland China cannot see this": the quiz version has a video mainland China cannot play (Q106 §2.4). Only a
 * notice, never a reason not to submit: the server keeps mainland China out at the start.
 */
export function MainlandNotice({ testId, pending = false }: { testId: string; pending?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <Alert variant="warning" data-testid={testId}>
      <Globe aria-hidden />
      <AlertDescription className="text-current">
        {pending ? t('publishing.mainland.pending') : t('publishing.mainland.hint')}
      </AlertDescription>
    </Alert>
  )
}

export function useVersionOf(quizId: string | null, versionId: string | null) {
  const versions = useQuery({
    queryKey: versionsQuery(quizId ?? ''),
    queryFn: () => readVersions(quizId!),
    enabled: !!quizId,
  })
  return { versions, version: versions.data?.find((v) => v.versionId === versionId) ?? null }
}

export interface SummaryValues {
  name: string
  /** Q64: the publication's own cover; null when the quiz's is shown; undefined when not known (not shown). */
  cover?: string | null
  /** Q47: the matching conditions of a public publication; undefined while unknown (not shown). */
  conditions?: readonly Condition[]
  /** 需求方 2026-12-15 (S12): the languages Takers can see it in (`offeredLanguages`); undefined while unknown. */
  offered?: readonly string[]
  quizTitle: string | null
  versionLabel: string | null
  regions: readonly string[]
  /** IP-REGION: the address must be in them too. */
  regionsByAddress?: boolean
  startAt: string | null
  endAt: string | null
  timeLimitSec: number | null
  passScore: number | null
  /** Q81: the questions drawn per taker (null: all of them), and the version's count when known. */
  pickCount?: number | null
  /** F-S7: drawn by difficulty, how many of each (null or missing: not by difficulty). */
  pickByDifficulty?: Partial<Record<Difficulty, number>> | null
  /** F-S7: whether the version shuffles its questions for each taker; undefined while unknown (not shown). */
  shuffled?: boolean | null
  /** Q88b: the entry fee (0 or missing: none). */
  entryFee?: number | null
  questionCount?: number | null
  fullScore: number | null
  budgetCap: string | null
  maxWinners: number | null
  maxReward: string | null
  maxSpend: string | null
  tiers: readonly Pick<Tier, 'fromScore' | 'toScore' | 'reward'>[]
  /** Q22: how the reward reaches the taker, and the prize when it is collected at the sponsor's place. */
  rewardMethod?: RewardMethod
  redeemDescription?: string | null
  /** Q123e: the prize's name, with a prize collected at the Sponsor's place or a digital one. */
  prizeName?: string | null
  /** Q33: a digital prize's delivery, what the winner gets, and the days a sponsor has to send one by hand. */
  digitalDelivery?: DigitalDelivery | null
  digitalDescription?: string | null
  digitalSendDays?: number | null
  /** Q25: who may answer; an invited publication shows no regions. */
  audience?: Audience
  /** Q70: "referrals welcome"; none when not. */
  referral?: ReferralPolicy | null
}

/** A prize of the publication's, named with what it is worth (its highest tier's reward). */
function usePrizeWorth() {
  const { t } = useTranslation(SPONSOR)
  return (values: Pick<SummaryValues, 'prizeName' | 'maxReward' | 'tiers'>) => {
    const prize = values.prizeName?.trim() || t('publishing.sectionLine.prize')
    const worth = values.maxReward ?? values.tiers.reduce<string | null>((top, tier) =>
      top === null || Number(tier.reward) > Number(top) ? tier.reward : top, null)
    return worth === null || Number(worth) === 0 ? t('publishing.sectionLine.prizeOne', { prize })
      : t('publishing.sectionLine.prizeWorth', { prize, amount: formatKudos(worth) })
  }
}

/** What a publication is: its version, audience, time, marks and money, and its tiers. Amounts in Kudos. */
/** The conditions in a line each criterion: "Gender: Female, Other · Age: 20–39 years"; none is everybody. */
export function useConditionsText(): (conditions: readonly Condition[]) => string {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  // Q119d: a custom item's condition reads by its question and options' names (read once, shared).
  const items = useCustomItems(true).data
  const builtIn = useBuiltInValues()
  // The items are the Sponsor's own: else as they wrote them (their language).
  const own = useMySponsor().data?.language ?? null
  return (conditions) => conditions.length === 0 ? t('publishing.audience.everybody') : conditions.map((condition) => {
    const item = items?.find((i) => i.criterionKey === condition.key)
    if (isCustomKey(condition.key)) {
      const question = item ? itemName(item, i18n.language, own) : tQb('audience.custom')
      const shown = item?.answerKind === 'NUMBER' || condition.options == null
        ? `${condition.min ?? ''}–${condition.max ?? ''}${item ? ` ${textIn(item.unit, i18n.language, own)}`.trimEnd() : ''}`
        : (condition.options ?? []).map((option) => (item ? optionName(item, option, i18n.language, own) : option))
          .join(', ')
      return `${question}: ${shown}`
    }
    const label = tQb(`audience.${condition.key}`)
    // Q119r: 「至少 N」, cities and achievements read as in the builder.
    const shown = criterionOf(condition.key)?.kind === 'RANGE' && !criterionOf(condition.key)?.atLeast
      ? tQb('audience.years', { min: condition.min, max: condition.max })
      : builtIn.values(condition).join(', ')
    return `${label}: ${shown}`
  }).join(' · ')
}

/**
 * The summary's parts (F-F3c): each tab of a submitted publication's page shows its own; the wizard's review shows them
 * all in one list. An item belongs to exactly one part.
 */
export type SummaryPart = 'name' | 'time' | 'quiz' | 'audience' | 'rewards' | 'share'
const PART_OF: Record<string, SummaryPart> = {
  // Q119p (S12): the overview's items went to the sections they belong to.
  name: 'name', cover: 'name', period: 'time', entryFee: 'rewards', referral: 'share',
  version: 'quiz', timeLimit: 'quiz', passScore: 'quiz', pickCount: 'quiz', pickByDifficulty: 'quiz', pickByGroup: 'quiz',
  questionOrder: 'quiz', fullScore: 'quiz',
  audience: 'audience', regions: 'audience', conditions: 'audience',
}

function useSummaryItems(values: SummaryValues): DescriptionItem[] {
  const { t } = useTranslation(SPONSOR)
  const regionsText = useRegionsText()
  const notSet = t('publishing.notSet')
  const noLimit = t('publishing.noLimit')
  const methodLabel = useRewardMethodLabel()
  const versionName = useVersionName()
  const prizeWorth = usePrizeWorth()
  const deliveryLabel = useDigitalDeliveryLabel()
  const conditionsText = useConditionsText()
  // 需求方 2026-12-15: 「所有用中文的学者」 unless it offers all three languages.
  const spoken = useAudienceLanguages().named(values.offered ?? [])
  const method = values.rewardMethod ?? 'PLATFORM'
  const delivery = values.digitalDelivery ?? null
  const audience = values.audience ?? 'PUBLIC'
  const items: DescriptionItem[] = [
    { key: 'name', label: t('publishing.field.name'), value: values.name || notSet },
    ...(values.cover === undefined ? [] : [{
      key: 'cover',
      label: t('publishing.field.cover'),
      value: values.cover
        ? <span data-testid="summary-cover"><Thumbnail fileId={values.cover} width={160} className="h-16 w-28 rounded-md" /></span>
        : <span data-testid="summary-cover-quiz">{t('publishing.summary.coverOfQuiz')}</span>,
    }]),
    {
      key: 'version',
      label: t('publishing.summary.quiz'),
      value: values.versionLabel
        ? t('publishing.summary.quizValue', { title: values.quizTitle ?? '', label: versionName(values.versionLabel) })
        : notSet,
    },
    // P29 (S11-5): who may answer as S11's switch names it (按条件 / 只给我邀请的人), never the dictionary's
    // 「地区内的所有人」; the regions only when some are chosen (none chosen is not 「未设置」 under 按条件).
    { key: 'audience', label: t('publishing.field.audience'),
      value: <span data-testid="summary-audience">{t(`publishing.audience.scopes.${audience}`)}</span> },
    ...(audience === 'PUBLIC' && values.regions.length > 0
      ? [{ key: 'regions', label: t('publishing.field.regions'), value: values.regionsByAddress
        ? `${regionsText(values.regions)} · ${t('publishing.sectionLine.byAddress')}` : regionsText(values.regions) }] : []),
    ...(audience === 'PUBLIC' && values.conditions
      ? [{ key: 'conditions', label: t('publishing.audience.title'),
        // P29 (S11-5): 按条件 with no condition is complete and means everyone: 「所有学者」, as the closed summary and the
        // audience section say (「没有条件就是所有学者。」), never 「所选地区的所有人」.
        value: <span data-testid="summary-conditions">
          {values.conditions.length === 0
            ? spoken ? t('publishing.sectionLine.everyoneUsing', { languages: spoken }) : t('publishing.sectionLine.everyone')
            : conditionsText(values.conditions)}
        </span> }] : []),
    { key: 'period', label: t('publishing.list.period'), value: <Period startAt={values.startAt} endAt={values.endAt} /> },
    {
      key: 'timeLimit',
      label: t('publishing.summary.timeLimitLabel'),
      value: values.timeLimitSec === null ? notSet : timeLimitText(values.timeLimitSec, t),
    },
    { key: 'passScore', label: t('publishing.field.passScore'), value: values.passScore ?? notSet },
    ...(values.pickCount != null ? [{ key: 'pickCount', label: t('publishing.field.pickCount'),
      value: <span data-testid="summary-pick">{values.questionCount
        ? t('publishing.summary.pickCountOf', { k: values.pickCount, n: values.questionCount })
        : t('publishing.summary.pickCountOnly', { k: values.pickCount })}</span> }] : []),
    ...(values.pickByDifficulty ? [{ key: 'pickByDifficulty', label: t('publishing.field.byDifficulty'),
      value: <span data-testid="summary-by-difficulty">{t('publishing.summary.byDifficulty', {
        counts: DIFFICULTIES.filter((level) => values.pickByDifficulty?.[level])
          .map((level) => `${t(`difficulty.levels.${level}`)} ${values.pickByDifficulty?.[level]}`).join(' · ') })}</span> }]
      : []),
    ...(values.shuffled != null ? [{ key: 'questionOrder', label: t('publishing.summary.questionOrder'),
      value: <span data-testid="summary-question-order">{t(values.shuffled ? 'publishing.summary.shuffled'
        : 'publishing.summary.fixedOrder')}</span> }] : []),
    ...(values.entryFee ? [{ key: 'entryFee', label: t('publishing.field.entryFee'),
      value: <span data-testid="summary-entry-fee">{formatKudos(values.entryFee)}</span> }] : []),
    { key: 'fullScore', label: t('publishing.summary.fullScore'), value: values.fullScore ?? notSet },
    { key: 'budgetCap', label: t('publishing.field.budgetCap'),
      value: values.budgetCap === null ? noLimit : formatKudos(values.budgetCap) },
    { key: 'maxWinners', label: t('publishing.field.maxWinners'), value: values.maxWinners ?? noLimit },
    { key: 'rewardMethod', label: t('publishing.field.rewardMethod'),
      // P29 (S11-5): the draft's default (platform Kudos) with no tier set is not a choice yet; a picked prize method is.
      value: <span data-testid="summary-reward-method">
        {values.tiers.length === 0 && method === 'PLATFORM' ? notSet : methodLabel(method)}</span> },
    ...(method === 'OFFLINE_REDEEM' || method === 'DIGITAL_PRIZE' ? [{ key: 'prizeName', label: t('publishing.field.prizeName'),
      value: <span data-testid="summary-prize-name">{values.prizeName || notSet}</span> }] : []),
    ...(method === 'OFFLINE_REDEEM' ? [{ key: 'redeemDescription', label: t('publishing.field.redeemDescription'),
      value: <span className="whitespace-pre-line" data-testid="summary-redeem">{values.redeemDescription || notSet}</span> }] : []),
    ...(method === 'DIGITAL_PRIZE' ? [
      { key: 'digitalDelivery', label: t('publishing.field.digitalDelivery'),
        value: <span data-testid="summary-digital-delivery">{delivery ? deliveryLabel(delivery) : notSet}</span> },
      { key: 'digitalDescription', label: t('publishing.field.digitalDescription'),
        value: <span className="whitespace-pre-line" data-testid="summary-digital">{values.digitalDescription || notSet}</span> },
      ...(delivery === 'SPONSOR_SENT' ? [{ key: 'digitalSendDays', label: t('publishing.field.digitalSendDays'),
        value: <span data-testid="summary-digital-send-days">{values.digitalSendDays == null
          ? t('publishing.field.digitalSendDaysDefault') : t('publishing.summary.days', { days: values.digitalSendDays })}</span> }] : []),
    ] : []),
    ...(values.referral !== undefined ? [{ key: 'referral', label: t('publishing.summary.shareReward'),
      value: <span data-testid="summary-referral">{values.referral
        ? t('publishing.summary.referral', { quota: values.referral.quota,
          // Q119p (S12): a prize is named with what it is worth, as the closed line names it (「试饮装 1 份（值 100 学分）」).
          amount: values.referral.method === 'OFFLINE_REDEEM' || values.referral.method === 'DIGITAL_PRIZE'
            ? prizeWorth(values) : formatKudos(values.referral.amount),
          method: methodLabel(values.referral.method), days: values.referral.days,
          rules: values.referral.refereeRules.length === 0 ? t('publishing.summary.referralAnybody')
            : values.referral.refereeRules.map((rule) => t(`publishing.referral.rule.${rule}`)).join(' · ') })
        : t('publishing.summary.referralOff')}</span> }] : []),
    { key: 'maxReward', label: t('publishing.summary.maxReward'),
      value: values.maxReward === null ? notSet : formatKudos(values.maxReward) },
    { key: 'maxSpend', label: t('publishing.summary.maxSpend'),
      value: <span data-testid="summary-max-spend">{values.maxSpend === null ? noLimit : formatKudos(values.maxSpend)}</span> },
  ]
  return items
}

/** P29 (S11-5): a time limit as people say it: 「5 分钟」, 「5 分 30 秒」, 「45 秒」. */
export function timeLimitText(seconds: number, t: (key: string, options?: Record<string, unknown>) => string): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (m === 0) return t('publishing.summary.timeLimit', { seconds: s })
  return s === 0 ? t('publishing.summary.minutes', { count: m }) : t('publishing.summary.minutesSeconds', { m, s })
}

/** One part of the summary as a list (nothing when it has no item). */
export function SummaryBlock({ values, part }: { values: SummaryValues; part: SummaryPart }) {
  const items = useSummaryItems(values).filter((item) => ((item.key && PART_OF[item.key]) || 'rewards') === part)
  return (
    <div className="flex flex-col gap-4" data-testid="publication-summary" data-part={part}>
      <DescriptionList items={items} columns={2} />
      {part === 'rewards' && <SummaryTiers values={values} />}
    </div>
  )
}

/** The tiers' table (the rewards part). */
export function SummaryTiers({ values }: { values: Pick<SummaryValues, 'tiers'> }) {
  const { t } = useTranslation(SPONSOR)
  const tiersId = useId()
  return (
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium" id={tiersId}>{t('publishing.summary.tiersTable')}</h3>
        {values.tiers.length === 0
          ? <p className="text-muted-foreground text-sm">{t('publishing.tiers.none')}</p>
          : (
            <Table aria-labelledby={tiersId} data-testid={tiersId}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">#</TableHead>
                  <TableHead scope="col">{t('publishing.summary.scores')}</TableHead>
                  <TableHead scope="col" className="text-right">{t('publishing.tiers.reward')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {values.tiers.map((tier, i) => (
                  <TableRow key={i} data-testid="summary-tier">
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{t('publishing.tiers.range', { from: tier.fromScore, to: tier.toScore })}</TableCell>
                    <TableCell className="text-right">{formatKudos(tier.reward)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
      </div>
  )
}

/** What a publication is: all the parts in one list, then the tiers (the wizard's review). */
export function PublicationSummary({ values }: { values: SummaryValues }) {
  const items = useSummaryItems(values)
  return (
    <div className="flex flex-col gap-4" data-testid="publication-summary">
      <DescriptionList items={items} columns={2} />
      <SummaryTiers values={values} />
    </div>
  )
}
