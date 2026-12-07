import { i18n } from '@jabiz/client'
import { Button, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, Check, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../frame/EmptyState'
import { Bone, Loading } from '../../frame/Placeholder'
import { mapPath } from '../../maps/paths'
import { APP } from '../../messages'
import { pickText, type I18nText } from '../../qb/legal'
import type { FeedCard } from '../../qb/play'
import { useMainlandChina } from '../../qb/region'
import { Link, navigate } from '../../qb/router'
import { readMap, readPageMaps, readStartableCards, type MapSummary } from '../../qb/tree/api'
import { GlobalMap } from '../../qb/tree/GlobalMap'
import type { Direction } from '../../qb/tree/globalLayout'
import { dayOf } from '../../qb/tree/say'
import { conditionItems, skillMap, type ConditionItem, type SkillMap, type SkillNode } from '../../qb/tree/skill'
import { statesOf } from '../../qb/tree/states'
import { readSiteAchievements, type SiteAchievement } from './api'
import './messages'
import { OUTLINE_PILL } from './style'

/** A text to say under `site.system`, with its values (names by language are said in the reader's). */
export interface Words {
  key: string
  params?: Record<string, unknown>
}

/** One level of a tier ladder (㉑d), as the board lists it. */
export interface Tier {
  skill: SkillNode
  lit: boolean
  /** The condition, item by item ("条件：是初级茶客，有成就「…」"). */
  condition: Words[]
  /** What is still missing, as "差 1 个成就"; null when lit. */
  missing: Words | null
  /** The quizzes going that this level and up can answer (the feed's cards bound to the level). */
  going: number
}

/** The ladder: the levels in the map's order, the level the reader is on (the last lit), and the next one's steps. */
export interface Ladder {
  tiers: Tier[]
  current: Tier | null
  next: Tier | null
  /** "得到成就「…」，然后答「…」合格": the next level's missing items, in the condition's order. */
  steps: Words[]
}

function titleOf(cards: FeedCard[] | undefined): string | null {
  return cards && cards.length === 1 ? cards[0].name : null
}

function names(items: { name: I18nText | null }[]): I18nText[] {
  return items.map((item) => item.name ?? {})
}

function conditionWords(item: ConditionItem, tiers: ReadonlySet<string>, title: string | null): Words {
  switch (item.kind) {
    case 'node':
      return item.node.inMap && tiers.has(item.node.id)
        ? { key: 'cond.tier', params: { name: item.node.name } }
        : { key: 'cond.node', params: { name: item.node.name } }
    case 'group':
      return item.op === 'ANY' ? { key: 'cond.any', params: { names: names(item.nodes) } }
        : { key: 'cond.atLeast', params: { names: names(item.nodes), n: item.n } }
    case 'achievement':
      return { key: 'cond.achievement', params: { name: item.name } }
    case 'pass':
      return title ? { key: 'cond.pass', params: { title } } : { key: 'cond.passAny' }
  }
}

function stepWords(item: ConditionItem, tiers: ReadonlySet<string>, title: string | null): Words {
  switch (item.kind) {
    case 'node':
      return item.node.inMap && tiers.has(item.node.id)
        ? { key: 'step.tier', params: { name: item.node.name } }
        : { key: 'step.node', params: { name: item.node.name } }
    case 'group':
      return item.op === 'ANY' ? { key: 'step.any' } : { key: 'step.atLeast', params: { left: item.n - item.litCount } }
    case 'achievement':
      return { key: 'step.achievement', params: { name: item.name } }
    case 'pass':
      return title ? { key: 'step.pass', params: { title } } : { key: 'step.passAny' }
  }
}

/** The ladder of a tier map from its skills and the cards the reader can start, by node. */
export function ladderOf(map: SkillMap, cards: ReadonlyMap<string, FeedCard[]>): Ladder {
  const ids = new Set(map.graph.nodes.map((node) => node.nodeId))
  const tiers = map.graph.nodes.map((node): Tier => {
    const skill = map.nodes.get(node.nodeId)!
    const items = conditionItems(skill, map.nodes)
    const title = titleOf(cards.get(node.nodeId))
    const open = items.filter((item) => item.kind !== 'pass' && !item.met)
    const missing = node.lit ? null : open.length > 0 && open.every((item) => item.kind === 'achievement')
      ? { key: 'missingAchievements', params: { count: open.length } }
      : { key: 'missing', params: { count: open.length + (items.some((item) => item.kind === 'pass') ? 1 : 0) } }
    return { skill, lit: node.lit, condition: items.map((item) => conditionWords(item, ids, title)), missing,
      going: cards.get(node.nodeId)?.length ?? 0 }
  })
  const current = [...tiers].reverse().find((tier) => tier.lit) ?? null
  const next = tiers.find((tier) => !tier.lit) ?? null
  const steps = next
    ? conditionItems(next.skill, map.nodes).filter((item) => !item.met)
      .map((item) => stepWords(item, ids, titleOf(cards.get(next.skill.node.nodeId))))
    : []
  return { tiers, current, next, steps }
}

/** How an achievement is got (㉑d 成就): lighting a node, or a rule on the answers here with the reader's progress. */
export function howOf(achievement: SiteAchievement): Words[] {
  const how: Words[] = achievement.grantedBy.map((node) => ({ key: 'how.node', params: { name: node.nodeName } }))
  const rule = achievement.recordRule
  if (rule) {
    const items = (['finished', 'passed', 'perfect', 'averagePercent', 'kudos'] as const)
      .filter((item) => rule[item] != null)
      .map((item) => {
        const progress = achievement.progress.find((p) => p.item === item)
        return { key: `rule.${item}`, params: { n: rule[item] }, done: progress?.done ?? null }
      })
    if (items.length > 0) how.push({ key: 'how.rule', params: { items } })
  }
  return how
}

function useWords() {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const text = (value: unknown) => (typeof value === 'object' && value !== null && !Array.isArray(value)
    ? pickText(value as I18nText, language).text : String(value ?? ''))
  const say = (words: Words, extra?: Record<string, unknown>): string => {
    const params: Record<string, unknown> = { ...extra }
    for (const [key, value] of Object.entries(words.params ?? {})) {
      if (key === 'names' && Array.isArray(value)) params[key] = value.map((name) => `「${text(name)}」`).join('')
      else if (key === 'items' && Array.isArray(value)) {
        params[key] = (value as { key: string; params: Record<string, unknown>; done: number | null }[])
          .map((item) => t(`site.system.${item.key}`, item.params)
            + (item.done != null ? t('site.system.you', { done: item.done }) : '')).join(t('site.system.and'))
      } else params[key] = typeof value === 'object' && value !== null ? text(value) : value
    }
    return t(`site.system.${words.key}`, params)
  }
  return { say, text, t, language }
}

/**
 * Board ㉑d 体系: what the Sponsor's maps and achievements mean for the reader. A tier map is a ladder (the level the
 * reader is on and what the next one takes, then each level: when lit or what is missing, what it says, its condition
 * and the quizzes it opens); a knowledge map, how much of it the reader lit and the whole map (T2's); then the
 * achievements given here, whether the reader has each, how it is got and which level asks for it.
 */
export function SystemTab({ handle, company, country, at }: { handle: string; company: string
  country: string | null; at: string }) {
  const { t } = useTranslation(APP)
  const maps = useQuery({ queryKey: ['qb', 'sponsor-page-maps', handle], queryFn: () => readPageMaps(handle) })
  const achievements = useQuery({ queryKey: ['qb', 'sponsor-site', handle, 'achievements'],
    queryFn: () => readSiteAchievements(handle) })
  if (maps.isPending || achievements.isPending) return <SystemPlaceholder />
  if (maps.isError || achievements.isError) {
    return <EmptyState title={t('site.system.none')} data-testid="site-system-error" />
  }
  if (maps.data.length === 0 && achievements.data.length === 0) {
    return <EmptyState title={t('site.system.none')} data-testid="site-system-none" />
  }
  const tiers = maps.data.filter((map) => map.kind === 'TIERS')
  const knowledge = maps.data.filter((map) => map.kind !== 'TIERS')
  return (
    <div className="flex flex-col pb-4" data-testid="site-system">
      {tiers.map((map) => <TierSection key={map.treeId} map={map} country={country} at={at} />)}
      {knowledge.map((map) => <KnowledgeSection key={map.treeId} map={map} country={country} at={at} />)}
      {achievements.data.length > 0 && <Achievements achievements={achievements.data} company={company} />}
    </div>
  )
}

function SystemPlaceholder() {
  return (
    <Loading>
      <div className="flex flex-col gap-3 px-3.5 pt-4" data-testid="site-system-loading">
        <Bone.Bar width={40} />
        <Bone.Media className="h-[96px] w-full rounded-[12px]" />
        <Bone.Media className="h-[180px] w-full" />
      </div>
    </Loading>
  )
}

function useSkills(map: MapSummary, country: string | null, at: string) {
  const region = useMainlandChina()
  const graph = useQuery({ queryKey: ['qb', 'map', map.treeId], queryFn: () => readMap(map.treeId) })
  const cards = useQuery({ queryKey: ['qb', 'map-cards', map.treeId, at, country, region.mainlandChina],
    queryFn: () => readStartableCards({ treeId: map.treeId, at, country, mainlandChina: region.mainlandChina }),
    enabled: !region.pending })
  const skills = useMemo(() => graph.data
    ? skillMap(graph.data, statesOf(graph.data, new Set(cards.data?.keys() ?? []))) : null, [graph.data, cards.data])
  return { pending: graph.isPending || cards.isPending, skills, cards: cards.data ?? new Map<string, FeedCard[]>() }
}

function SectionHead({ id, name, line }: { id: string; name: string; line: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-3.5 pt-5 pb-2">
      <h2 id={id} className="text-[17px] font-extrabold">{name}</h2>
      <span className="text-muted-foreground text-[13px]">{line}</span>
    </div>
  )
}

function TierSection({ map, country, at }: { map: MapSummary; country: string | null; at: string }) {
  const { say, text, t, language } = useWords()
  const { pending, skills, cards } = useSkills(map, country, at)
  const ladder = useMemo(() => (skills ? ladderOf(skills, cards) : null), [skills, cards])
  const id = `site-system-tiers-${map.treeId}`
  if (pending) return <SystemPlaceholder />
  if (!ladder) return null
  const name = (tier: Tier) => text(tier.skill.node.name)
  const litCount = ladder.tiers.filter((tier) => tier.lit).length
  return (
    <section aria-labelledby={id} className="flex flex-col" data-testid="site-system-tiers">
      <SectionHead id={id} name={text(map.name)} line={t('site.system.tiersLine', { count: ladder.tiers.length })} />
      <div className="bg-muted/60 mx-3.5 flex flex-col gap-2 rounded-[12px] p-3.5" data-testid="site-system-current">
        <span className="text-muted-foreground text-xs">{t('site.system.youAre')}</span>
        <span className="text-lg font-extrabold">{ladder.current ? name(ladder.current) : t('site.system.notYet')}</span>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={ladder.tiers.length} aria-valuenow={litCount}
          aria-label={t('site.system.youAre')} className="bg-background h-1.5 overflow-hidden rounded-full">
          <div className="bg-primary h-full rounded-full"
            style={{ width: `${Math.round((litCount / Math.max(1, ladder.tiers.length)) * 100)}%` }} />
        </div>
        <span className="text-sm" data-testid="site-system-next">
          {ladder.next
            ? t('site.system.next', { name: name(ladder.next),
              steps: ladder.steps.map((step) => say(step)).join(t('site.system.then')) })
            : t('site.system.top')}
        </span>
      </div>
      <ol className="flex flex-col px-3.5 pt-2">
        {ladder.tiers.map((tier, index) => {
          const locked = !tier.lit
          return (
            <li key={tier.skill.node.nodeId} className="flex gap-3" data-testid="site-system-tier"
              data-state={tier.lit ? 'lit' : 'locked'}>
              <div className="flex flex-col items-center">
                <span aria-hidden className={cn('mt-3 flex size-7 shrink-0 items-center justify-center rounded-full',
                  tier.lit ? 'bg-primary text-primary-foreground' : 'border-border text-muted-foreground border-2')}>
                  {tier.lit ? <Check className="size-4" /> : <Lock className="size-3.5" />}
                </span>
                {index < ladder.tiers.length - 1 && <span aria-hidden className="bg-border w-0.5 flex-1" />}
              </div>
              <div className="border-border flex min-w-0 flex-1 flex-col gap-1 border-b py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[15px] font-bold">{name(tier)}</h3>
                  <span className={cn('shrink-0 text-xs', tier.lit ? 'text-primary' : 'text-muted-foreground')}
                    data-testid="site-system-tier-state">
                    {tier.lit
                      ? t('site.system.litOn', { day: tier.skill.node.litAt ? dayOf(tier.skill.node.litAt, language) : '' })
                      : tier.missing && say(tier.missing)}
                  </span>
                </div>
                {tier.skill.node.description && (
                  <p className="text-muted-foreground text-sm">{text(tier.skill.node.description)}</p>
                )}
                {tier.condition.length > 0 && (
                  <p className="text-muted-foreground text-[13px]" data-testid="site-system-tier-condition">
                    {t('site.system.condition', { items: tier.condition.map((words) => say(words)).join(t('site.system.and')) })}
                  </p>
                )}
                {locked && tier === ladder.next ? (
                  <p className="text-[13px]" data-testid="site-system-tier-exclusive">
                    {t('site.system.exclusive', { name: name(tier) })}
                  </p>
                ) : tier.lit && tier.going > 0 && (
                  <p className="text-primary text-[13px] font-bold" data-testid="site-system-tier-going">
                    {t('site.system.canAnswer', { name: name(tier), count: tier.going })}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Ring({ share }: { share: number }) {
  const r = 26
  const length = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 64 64" className="size-16 shrink-0 -rotate-90" aria-hidden>
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-primary"
        strokeDasharray={`${length * share} ${length}`} />
    </svg>
  )
}

function KnowledgeSection({ map, country, at }: { map: MapSummary; country: string | null; at: string }) {
  const { text, t, language } = useWords()
  const { pending, skills } = useSkills(map, country, at)
  const [direction, setDirection] = useState<Direction>('across')
  const id = `site-system-map-${map.treeId}`
  const total = skills?.graph.nodes.length ?? map.nodes
  const lit = skills ? skills.graph.nodes.filter((node) => node.lit).length : map.litNodes
  const share = total === 0 ? 0 : lit / total
  const open = (nodeId: string) => navigate(`${mapPath(map.treeId)}?node=${encodeURIComponent(nodeId)}`)
  return (
    <section aria-labelledby={id} className="flex flex-col" data-testid="site-system-map">
      <SectionHead id={id} name={text(map.name)} line={t('site.system.knowledgeLine', { count: total })} />
      <div className="mx-3.5 flex items-center gap-3.5">
        <div className="relative">
          <Ring share={share} />
          <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold tabular-nums"
            data-testid="site-system-map-share">
            {new Intl.NumberFormat(language, { style: 'percent' }).format(share)}
          </span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-sm" data-testid="site-system-map-lit">
            {t('site.system.litOf', { lit, left: total - lit })}
          </span>
          <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'h-9 self-start text-sm')}>
            <Link to={mapPath(map.treeId)} data-testid="site-system-map-open">{t('site.system.openMap')}</Link>
          </Button>
        </div>
      </div>
      <div className="pt-3">
        {pending ? <Loading><Bone.Media className="h-[320px] w-full" /></Loading>
          : skills && <GlobalMap map={skills} direction={direction} onDirection={setDirection} onPick={open} />}
      </div>
    </section>
  )
}

function Achievements({ achievements, company }: { achievements: SiteAchievement[]; company: string }) {
  const { say, text, t } = useWords()
  const held = achievements.filter((a) => a.held).length
  return (
    <section aria-labelledby="site-system-achievements" className="flex flex-col" data-testid="site-system-achievements">
      <SectionHead id="site-system-achievements" name={t('site.system.achievements')}
        line={t('site.system.achievementsLine', { count: achievements.length, held })} />
      <p className="text-muted-foreground px-3.5 pb-1 text-[13px]">{t('site.system.achievementsNote')}</p>
      <ul className="flex flex-col">
        {achievements.map((a) => (
          <li key={a.achievementId} className="flex items-start gap-3 px-3.5 py-2.5" data-testid="site-system-achievement"
            data-held={a.held}>
            <span aria-hidden className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border-2',
              a.held ? 'bg-qb-reward border-qb-reward text-qb-reward-foreground'
                : 'border-border text-muted-foreground border-dashed')}>
              <Award className="size-5" />
            </span>
            <div className="border-border flex min-w-0 flex-1 flex-col gap-0.5 border-b pb-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] font-bold">{text(a.name)}</span>
                <span className={cn('shrink-0 text-xs', a.held ? 'text-primary font-bold' : 'text-muted-foreground')}
                  data-testid="site-system-achievement-state">
                  {a.held ? t('site.system.held') : t('site.system.holders', { count: a.holders })}
                </span>
              </div>
              {howOf(a).map((words, i) => (
                <span key={i} className="text-muted-foreground text-[13px]" data-testid="site-system-achievement-how">
                  {say(words, { company })}
                </span>
              ))}
              {a.conditionOf.length > 0 && (
                <span className="flex flex-wrap gap-1 pt-1">
                  {a.conditionOf.map((node) => (
                    <span key={`${node.treeId}/${node.nodeId}`} data-testid="site-system-achievement-condition"
                      className="bg-muted rounded-full px-2 py-0.5 text-xs">
                      {t('site.system.conditionOf', { name: text(node.nodeName) })}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
