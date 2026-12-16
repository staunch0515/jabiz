import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import { pickText, type I18nText } from '../qb/legal'
import { readBindableNodes, readSponsorMaps, readSponsorVersion } from '../qb/tree/api'
import { chainFrom, skillMap } from '../qb/tree/skill'
import { readAchievements } from '../tree/skills'
import type { Publication } from './api'
import type { DraftSection } from './sections'
import { useSeriesLine } from './draftSummaries'
import { PLATFORM_ORIGINAL, useMySponsor } from '../profile/api'

/** What passing a publication lights (S12 合格后得到): its map, the skills in the order they light, their achievements. */
export interface Gain {
  tree: I18nText
  nodes: I18nText[]
  achievements: I18nText[]
  /**
   * The language its names were written in (the three languages): the Sponsor's own for their map and achievements,
   * the platform's for another map's node; what a name is shown in when it has none in the interface language.
   */
  original: string | null
}

/**
 * Q119p (S12): what a pass lights — the bound skill and the skills that light by themselves once it does (the map's
 * chain, `chainFrom`, as the skill map shows it), and the achievements lighting them grants. Only the Sponsor's own
 * maps are read whole; a node of another map (the platform's) is named alone. Null: bound to none; undefined: reading.
 */
export function useGain(publication: Pick<Publication, 'treeId' | 'treeNodeId'>): Gain | null | undefined {
  const treeId = publication.treeId ?? null
  const nodeId = publication.treeNodeId ?? null
  const bindable = useQuery({ queryKey: ['qb', 'tree-bindable-nodes'], queryFn: readBindableNodes, enabled: !!nodeId })
  const maps = useQuery({ queryKey: ['qb', 'sponsor-maps'], queryFn: readSponsorMaps, enabled: !!nodeId })
  const map = maps.data?.find((m) => m.treeId === treeId && m.currentVersionId)
  const version = useQuery({ queryKey: ['qb', 'sponsor-map-version', map?.currentVersionId],
    queryFn: () => readSponsorVersion(map!, map!.currentVersionId!), enabled: !!map })
  const achievements = useQuery({ queryKey: ['qb', 'sponsor-achievements'], queryFn: readAchievements,
    enabled: !!map })
  const own = useMySponsor().data?.language ?? null
  if (!nodeId) return null
  if (maps.isPending || (map && (version.isPending || achievements.isPending))) return undefined
  const graph = version.data?.graph
  const bound = graph?.nodes.find((node) => node.nodeId === nodeId)
  if (!map || !graph || !bound) {
    // Another map's node (or one no longer in the map's current version): its name as the binding gives it.
    if (bindable.isPending) return undefined
    const node = bindable.data?.find((n) => n.treeId === treeId && n.nodeId === nodeId)
    // Not one of the Sponsor's maps: the platform's or an operator's copy of it, written as the platform writes.
    const original = maps.data?.some((m) => m.treeId === treeId) ? own : PLATFORM_ORIGINAL
    return node ? { tree: node.treeName, nodes: [node.name], achievements: [], original } : null
  }
  // As a Taker who has lit nothing: the skills the pass lights at once.
  const chain = chainFrom(nodeId, skillMap({ ...graph, nodes: graph.nodes.map((node) => ({ ...node, lit: false })) },
    new Map()))
  const lit = [bound, ...chain.map((skill) => skill.node)]
  const names = new Map((achievements.data ?? []).map((a) => [a.achievementId, a.name]))
  const granted = lit.map((node) => version.data!.achievementIds.get(node.nodeId))
    .filter((id): id is string => !!id && names.has(id))
  return { tree: map.name, nodes: lit.map((node) => node.name),
    achievements: [...new Set(granted)].map((id) => names.get(id)!), original: own }
}

/** The facts S12's lines take besides the draft's. */
export interface ViewFacts {
  publication: Publication
  gain: Gain | null | undefined
  /** The friends who came by a share (the referrals' rows); undefined while not read. */
  visits: number | undefined
  /** P28: the version's language (a publication offering no others is written in it); null while unknown. */
  baseLanguage?: string | null
  /** What its submission set aside; undefined while not read. */
  prepaid: number | undefined
}

/**
 * Q119s (S12): what a share earns the sharer, as the 分享与推广 line and the 推荐 table both say it: a prize collected
 * or sent (「试饮装 1 份」, the prize's name, else 奖品), otherwise the Kudos of the referral reward.
 */
export function referralRewardText(t: TFunction, publication: Pick<Publication, 'prizeName'>,
  referral: { method: string; amount: unknown }): string {
  return referral.method === 'OFFLINE_REDEEM' || referral.method === 'DIGITAL_PRIZE'
    ? t('publishing.sectionLine.prizeOne', { prize: publication.prizeName?.trim() || t('publishing.sectionLine.prize') })
    : formatKudos(referral.amount)
}

/**
 * Q119p (board S12): the lines of a submitted publication's sections where they differ from a draft's —
 * 「中文、日文、英文都有」, 「11月26日 10:00 开始 · 12月2日 20:00 截止」, 「点亮「茶山」的古茶树、海拔与气候、采摘季节 · 成就「古树茶寻访者」」,
 * 「分享奖励开：朋友 7 天内合格，分享的人也得试饮装 1 份 · 已有 3 位朋友来过」, 「没有按条件计费的项目 · 预付 0」.
 */
export function useViewSummaries() {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const join = (parts: readonly string[]) => parts.join(t('rows.publication.itemsJoin'))
  const when = (iso: string) => new Intl.DateTimeFormat(lang, { month: lang.startsWith('en') ? 'short' : 'long',
    day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
  const language = (code: string) => t(`publishing.missing.languages.${code}`, { defaultValue: code })
  const seriesLine = useSeriesLine()

  return (facts: ViewFacts, draft: Record<DraftSection, string | null>): Partial<Record<DraftSection, string | null>> => {
    const p = facts.publication
    // What a pass lights: in the interface language, else as its map's owner wrote it.
    const text = (value: I18nText) => pickText(value, lang, facts.gain?.original).text
    const quoted = (value: I18nText) => t('publishing.sectionLine.quoted', { name: text(value) })
    // P28 (S12-4): the languages written, never the name; after the series where there is one.
    const languages: readonly string[] = p.languages.length > 0 ? p.languages : facts.baseLanguage ? [facts.baseLanguage] : []
    const languagesLine = languages.length === 0 ? draft.name
      : t(languages.length > 1 ? 'publishing.sectionLine.allWritten' : 'publishing.sectionLine.written',
        { languages: join(languages.map(language)) })
    const series = seriesLine(p)
    const name = series && languagesLine ? [series, languagesLine].join(' · ') : languagesLine
    const time = p.startAt && p.endAt ? t('publishing.sectionLine.startsEnds', { start: when(p.startAt), end: when(p.endAt) })
      : draft.time
    const gain = facts.gain === undefined ? null : facts.gain === null ? t('publishing.sectionLine.gainNone')
      : [t('publishing.sectionLine.gainChain', { tree: text(facts.gain.tree), nodes: join(facts.gain.nodes.map(text)) }),
        ...(facts.gain.achievements.length > 0
          ? [t('publishing.sectionLine.gainAchievements', { names: facts.gain.achievements.map(quoted).join(t('rows.publication.itemsJoin')) })]
          : [])].join(' · ')
    const referral = p.referral
    const share = !referral ? t('publishing.sectionLine.referralOff')
      : [t('publishing.sectionLine.referralPolicy', { days: referral.days,
        reward: referralRewardText(t, p, referral) }),
      ...(facts.visits === undefined ? [] : [facts.visits === 0 ? t('publishing.sectionLine.referralNoVisits')
        : t('publishing.sectionLine.referralVisits', { count: facts.visits })])].join(' · ')
    const fees = draft.fees === null || facts.prepaid === undefined ? draft.fees
      : [draft.fees, facts.prepaid === 0 ? t('publishing.sectionLine.prepaidNone')
        : t('publishing.sectionLine.prepaid', { amount: formatKudos(facts.prepaid) })].join(' · ')
    return { name, time, gain, share, fees }
  }
}
