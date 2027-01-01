import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { textIn } from '../criteria/api'
import { runQuery } from '@jabiz/client'
import { criterionOf, type Condition } from '../qb/audience'
import { AUDIENCE } from '../qb/ids'
import { cityName, cityOfKey } from '../qb/cities'
import { postalText } from '../qb/postal'
import { QB } from '../qb/messages'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'

/** The query of the platform's achievements (`qb.sponsor.platform-achievements`), shared by the editor and the lines. */
export const PLATFORM_ACHIEVEMENTS_QUERY = ['audience', 'platform-achievements'] as const

/**
 * Q119r: an achievement of the platform a condition 「有平台的某个成就」 may name: its names by language and the language
 * the official Sponsor wrote them in (`original`, the three languages), what a name is shown in when it has none in the
 * interface language.
 */
export interface PlatformAchievement {
  achievementId: string
  name: Record<string, string>
  original: string | null
}

/** The platform's achievements in use (the official Sponsor's); none while headquarters name no official Sponsor. */
export async function readPlatformAchievements(): Promise<PlatformAchievement[]> {
  return (await runQuery<Record<string, unknown>>(AUDIENCE.platformAchievements, { params: {}, limit: 1000 })).items
    .map((row) => ({ achievementId: String(row.achievementId), name: json(row.name) ?? {},
      original: row.original == null ? null : String(row.original) }))
}

/** Q119r: the platform's achievements, read once while `enabled` (a condition names them, or a line may). */
export function usePlatformAchievements(enabled: boolean) {
  return useQuery({ queryKey: PLATFORM_ACHIEVEMENTS_QUERY, queryFn: readPlatformAchievements, staleTime: 5 * 60_000,
    enabled })
}

/** P30 (「在我这里」): a quiz, tier level or achievement of the Sponsor's own a condition may name. */
export interface HereValue {
  kind: 'QUIZ' | 'TIER' | 'ACHIEVEMENT'
  id: string
  /** A quiz's title; a level's or an achievement's names by language. */
  name: string | Record<string, string>
  /** A level's graph and its names by language. */
  treeId: string | null
  treeName: Record<string, string> | null
}

/** The query of the Sponsor's own values (`qb.sponsor.audience-here-values`), shared by the editors and the lines. */
export const HERE_VALUES_QUERY = ['audience', 'here-values'] as const

/** The criterion's kind of value. */
export const HERE_KIND: Record<string, HereValue['kind']> = {
  hereAnswered: 'QUIZ', herePassed: 'QUIZ', hereTier: 'TIER', hereAchievement: 'ACHIEVEMENT',
}

function json(value: unknown): Record<string, string> | null {
  if (value == null) return null
  if (typeof value === 'object') return value as Record<string, string>
  try {
    const parsed: unknown = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : null
  } catch {
    return null
  }
}

/** Reads the Sponsor's quizzes, tier levels and achievements, in their order. */
export async function readHereValues(): Promise<HereValue[]> {
  const rows = (await runQuery<Record<string, unknown>>(AUDIENCE.hereValues, { params: {}, limit: 1000 })).items
  return rows.map((row) => {
    const kind = String(row.kind) as HereValue['kind']
    return { kind, id: String(row.valueId),
      name: kind === 'QUIZ' ? String(row.name ?? '') : json(row.name) ?? {},
      treeId: row.treeId == null ? null : String(row.treeId), treeName: json(row.treeName) }
  })
}

/** P30: the Sponsor's own values, read once while `enabled` (a 「在我这里」 condition names them, or may). */
export function useHereValues(enabled: boolean) {
  return useQuery({ queryKey: HERE_VALUES_QUERY, queryFn: readHereValues, staleTime: 60_000, enabled })
}

/**
 * The chosen values in the Sponsor's own order (S11, review of #1020): a tier graph's levels low to high (on a 层级树
 * the order is the meaning, as on S10's tag), quizzes and achievements as listed. Values not (yet) read keep their place
 * after the known ones.
 */
export function inHereOrder(key: string, options: readonly string[], values: readonly HereValue[] | undefined): string[] {
  const kind = HERE_KIND[key]
  if (!kind || !values) return [...options]
  const place = new Map(values.filter((value) => value.kind === kind).map((value, index) => [value.id, index]))
  return [...options].sort((a, b) => (place.get(a) ?? Infinity) - (place.get(b) ?? Infinity))
}

/**
 * A value's name in the page's language, else as the Sponsor wrote it: the values are all their own, `original` their
 * language (`QbSponsor.language`).
 */
export const hereName = (value: HereValue, lang: string, original?: string | null) =>
  typeof value.name === 'string' ? value.name : textIn(value.name, lang, original)

/**
 * Q119r: how a built-in condition's values read, the same in the builder's chips, the closed section's line and the
 * summary: an option by its label (a city by the list's name in the page's language, an achievement by its name), a
 * range as 「20 – 45 岁」, and 「至少 N」's least as 「6 个月」 / 「3 次」.
 */
export function useBuiltInValues(enabled = true, hereEnabled = enabled) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const lang = i18n.language
  const achievements = usePlatformAchievements(enabled)
  const here = useHereValues(hereEnabled)
  const own = useMySponsor().data?.language ?? null
  const option = (key: string, code: string) => {
    if (key === 'city') {
      const city = cityOfKey(code)
      return city ? cityName(city, lang) : code.slice(code.indexOf(':') + 1)
    }
    if (key === 'postal') return postalText(code)
    if (key === 'platformAchievement') {
      const found = achievements.data?.find((a) => a.achievementId === code)
      return (found && textIn(found.name, lang, found.original)) || '…'
    }
    if (HERE_KIND[key]) {
      const found = here.data?.find((value) => value.kind === HERE_KIND[key] && value.id === code)
      return (found && hereName(found, lang, own)) || '…'
    }
    return tQb(`audience.${key}Options.${code}`)
  }
  const unitOf = (key: string) => {
    const atLeast = criterionOf(key)?.atLeast
    return atLeast ? t(`publishing.audience.${atLeast}`) : t('publishing.audience.years')
  }
  /** The values of a condition, one string each (a range is one). */
  const values = (condition: Condition): string[] => {
    const criterion = criterionOf(condition.key)
    if (criterion?.kind === 'SET' || condition.options) {
      return inHereOrder(condition.key, condition.options ?? [], here.data).map((code) => option(condition.key, code))
    }
    if (criterion?.atLeast) {
      return condition.min == null ? [] : [t('publishing.audience.oneValue', { n: condition.min, unit: unitOf(condition.key) })]
    }
    return condition.min == null || condition.max == null ? []
      : [t('publishing.audience.rangeValue', { min: condition.min, max: condition.max, unit: unitOf(condition.key) })]
  }
  return { option, values, achievements, here }
}
