import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { textIn } from '../criteria/api'
import { criterionOf, readPlatformAchievements, type Condition } from '../qb/audience'
import { cityName, cityOfKey } from '../qb/cities'
import { QB } from '../qb/messages'
import { SPONSOR } from '../messages'

/** The query of the platform's achievements (`qb.sponsor.platform-achievements`), shared by the editor and the lines. */
export const PLATFORM_ACHIEVEMENTS_QUERY = ['audience', 'platform-achievements'] as const

/** Q119r: the platform's achievements, read once while `enabled` (a condition names them, or a line may). */
export function usePlatformAchievements(enabled: boolean) {
  return useQuery({ queryKey: PLATFORM_ACHIEVEMENTS_QUERY, queryFn: readPlatformAchievements, staleTime: 5 * 60_000,
    enabled })
}

/**
 * Q119r: how a built-in condition's values read, the same in the builder's chips, the closed section's line and the
 * summary: an option by its label (a city by the list's name in the page's language, an achievement by its name), a
 * range as 「20 – 45 岁」, and 「至少 N」's least as 「6 个月」 / 「3 次」.
 */
export function useBuiltInValues(enabled = true) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const lang = i18n.language
  const achievements = usePlatformAchievements(enabled)
  const option = (key: string, code: string) => {
    if (key === 'city') {
      const city = cityOfKey(code)
      return city ? cityName(city, lang) : code.slice(code.indexOf(':') + 1)
    }
    if (key === 'platformAchievement') {
      const found = achievements.data?.find((a) => a.achievementId === code)
      return (found && textIn(found.name, lang)) || '…'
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
      return (condition.options ?? []).map((code) => option(condition.key, code))
    }
    if (criterion?.atLeast) {
      return condition.min == null ? [] : [t('publishing.audience.oneValue', { n: condition.min, unit: unitOf(condition.key) })]
    }
    return condition.min == null || condition.max == null ? []
      : [t('publishing.audience.rangeValue', { min: condition.min, max: condition.max, unit: unitOf(condition.key) })]
  }
  return { option, values, achievements }
}
