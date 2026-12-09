import { i18n } from '@jabiz/client'
import { Button, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, ChevronRight, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../frame/EmptyState'
import { Bone, Loading } from '../../frame/Placeholder'
import { mapPath } from '../../maps/paths'
import { APP } from '../../messages'
import { pickText, type I18nText } from '../../qb/legal'
import type { FeedCard } from '../../qb/play'
import { useMainlandChina } from '../../qb/region'
import { formatKudos } from '../../qb/kudos'
import { Link } from '../../qb/router'
import { readMap, readPageMaps, readStartableCards, type MapSummary } from '../../qb/tree/api'
import { MarksHelp } from '../../qb/tree/MarksHelp'
import { StateIcon } from '../../qb/tree/NodeGlyph'
import { StateLegend } from '../../qb/tree/StateLegend'
import { dayOf } from '../../qb/tree/say'
import { conditionItems, skillMap, type ConditionItem, type SkillMap, type SkillNode } from '../../qb/tree/skill'
import { statesOf } from '../../qb/tree/states'
import { readLevelQuizzes, readSiteAchievements, type LevelQuizzes, type SiteAchievement } from './api'
import { FittedMap } from './FittedMap'
import { sitePath } from './paths'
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
  /** How many conditions are still missing (the 差条件 mark's number); 0 when lit. */
  missingCount: number
  /** The level before it is not lit: the lock, not the 差条件 mark. */
  blocked: boolean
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
    const count = open.length + (items.some((item) => item.kind === 'pass') ? 1 : 0)
    const missing = node.lit ? null : open.length > 0 && open.every((item) => item.kind === 'achievement')
      ? { key: 'missingAchievements', params: { count: open.length } }
      : { key: 'missing', params: { count } }
    return { skill, lit: node.lit, condition: items.map((item) => conditionWords(item, ids, title)), missing,
      missingCount: node.lit ? 0 : missing!.params!.count as number, blocked: false }
  })
  tiers.forEach((tier, index) => { tier.blocked = !tier.lit && index > 0 && !tiers[index - 1].lit })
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

/** The rules counted in times: the reader's own count says 次. */
const TIMES = new Set(['rule.finished', 'rule.passed', 'rule.perfect'])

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
          // `count` picks the English plural ("finish 1 time"); the times rules carry their number as `n`.
          .map((item) => t(`site.system.${item.key}`, { ...item.params, count: Number(item.params.n) })
            + (item.done != null && !extra?.held ? t(TIMES.has(item.key) ? 'site.system.youTimes' : 'site.system.you',
              { done: item.done }) : '')).join(t('site.system.and'))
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
      {tiers.map((map) => <TierSection key={map.treeId} map={map} handle={handle} country={country} at={at} />)}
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

/** A section's title with its line beside it on the same line, wrapping under it when long (㉑d). */
function SectionHead({ id, name, line }: { id: string; name: string; line: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3.5 pt-5 pb-3" data-testid="site-system-head">
      <h2 id={id} className="text-[17px] font-extrabold">{name}</h2>
      <span className="text-muted-foreground text-[13px]">{line}</span>
    </div>
  )
}

/** The level's mark: lit (the tick), missing conditions (the number still missing), or locked (the level before is not lit). */
function TierMark({ tier }: { tier: Tier }) {
  if (tier.lit) return <StateIcon state="LIT" r={15} />
  if (tier.blocked) return <StateIcon state="LOCKED" r={14} />
  return <StateIcon state="MISSING" r={14} missing={tier.missingCount} />
}

function TierSection({ map, handle, country, at }: { map: MapSummary; handle: string; country: string | null
  at: string }) {
  const { say, text, t, language } = useWords()
  const { pending, skills, cards } = useSkills(map, country, at)
  const locked = useQuery({ queryKey: ['qb', 'sponsor-site', handle, 'level-quizzes', map.treeId, at, country],
    queryFn: () => readLevelQuizzes({ handle, treeId: map.treeId, at, country }) })
  const ladder = useMemo(() => (skills ? ladderOf(skills, cards) : null), [skills, cards])
  const id = `site-system-tiers-${map.treeId}`
  if (pending || locked.isPending) return <SystemPlaceholder />
  if (!ladder) return null
  const name = (tier: Tier) => text(tier.skill.node.name)
  const litCount = ladder.tiers.filter((tier) => tier.lit).length
  // What each level opens (the quizzes that want it lit before answering), counted on the server for lit and not.
  const opens = (tier: Tier): LevelQuizzes | undefined => locked.data?.get(tier.skill.node.nodeId)
  return (
    <section aria-labelledby={id} className="flex flex-col" data-testid="site-system-tiers">
      <SectionHead id={id} name={text(map.name)} line={t('site.system.tiersLine', { count: ladder.tiers.length })} />
      <div className="bg-primary/10 mx-3.5 flex flex-col gap-2 rounded-[16px] p-3.5" data-testid="site-system-current">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm">{t('site.system.youAre')}</span>
          <span className={cn('text-[22px] font-extrabold', ladder.current && 'text-primary')}
            data-testid="site-system-current-name">
            {ladder.current ? name(ladder.current) : t('site.system.notYet')}</span>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={ladder.tiers.length} aria-valuenow={litCount}
          aria-label={t('site.system.youAre')} className="flex gap-[3px]" data-testid="site-system-progress">
          {ladder.tiers.map((tier) => (
            <span key={tier.skill.node.nodeId} aria-hidden data-lit={tier.lit}
              className={cn('h-1.5 flex-1 rounded-[3px]', tier.lit ? 'bg-primary' : 'bg-primary/20')} />
          ))}
        </div>
        <span className="text-sm leading-normal" data-testid="site-system-next">
          {ladder.next
            ? t('site.system.next', { name: name(ladder.next),
              steps: ladder.steps.map((step) => say(step)).join(t('site.system.then')) })
            : t('site.system.top')}
        </span>
      </div>
      <ol className="flex flex-col px-3.5 pt-3">
        {ladder.tiers.map((tier, index) => {
          const last = index === ladder.tiers.length - 1
          const level = opens(tier)
          return (
            <li key={tier.skill.node.nodeId} className="flex gap-3" data-testid="site-system-tier"
              data-state={tier.lit ? 'lit' : tier.blocked ? 'locked' : 'missing'}>
              <div className="flex w-9 shrink-0 flex-col items-center" data-testid="site-system-tier-mark">
                <TierMark tier={tier} />
                {!last && <span aria-hidden className="bg-primary/20 mt-1 w-0.5 flex-1" />}
              </div>
              <div className={cn('flex min-w-0 flex-1 flex-col gap-1 pt-1.5', last ? 'pb-0' : 'pb-[18px]')}>
                <div className="flex items-baseline gap-2">
                  <h3 className="flex-1 text-base font-extrabold">{name(tier)}</h3>
                  <span className={cn('shrink-0 text-[13px] font-semibold', tier.lit ? 'text-primary' : 'text-muted-foreground')}
                    data-testid="site-system-tier-state">
                    {tier.lit
                      ? t('site.system.litOn', { day: tier.skill.node.litAt ? dayOf(tier.skill.node.litAt, language) : '' })
                      : tier.missing && say(tier.missing)}
                  </span>
                </div>
                {tier.skill.node.description && (
                  <p className="text-muted-foreground text-[13px] leading-normal">{text(tier.skill.node.description)}</p>
                )}
                {tier.condition.length > 0 && (
                  <p className="text-[13px] leading-normal" data-testid="site-system-tier-condition">
                    {t('site.system.condition', { items: tier.condition.map((words) => say(words)).join(t('site.system.and')) })}
                  </p>
                )}
                {!tier.lit ? (
                  <div className="border-border mt-0.5 flex items-center gap-2 rounded-[12px] border border-dashed px-3 py-[9px] text-sm"
                    data-testid="site-system-tier-exclusive">
                    <Lock aria-hidden className="text-muted-foreground size-4 shrink-0" />
                    <span className="flex-1">
                      {level && level.going > 0
                        ? t('site.system.exclusiveLive', { name: name(tier), count: level.going,
                          reward: formatKudos(level.topReward) })
                        : t('site.system.exclusive', { name: name(tier) })}
                    </span>
                  </div>
                ) : level && level.going > 0 && (
                  <Link to={sitePath(handle, 'publications', 'live')} data-testid="site-system-tier-going"
                    className="bg-muted/60 hover:bg-muted mt-0.5 flex items-center gap-1.5 rounded-[12px] px-3 py-[9px] text-sm font-semibold">
                    <span className="flex-1">{t('site.system.canAnswer', { name: name(tier), count: level.going })}</span>
                    <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
                  </Link>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** The share lit, as the board's small ring with the percent inside. */
function Ring({ share, label }: { share: number; label: string }) {
  const r = 17.5
  const length = 2 * Math.PI * r
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-10 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" className="stroke-border" />
        <circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" className="stroke-primary"
          strokeDasharray={`${length * share} ${length}`} />
      </svg>
      <span className="text-primary relative text-[11px] font-extrabold tabular-nums" data-testid="site-system-map-share">
        {label}</span>
    </span>
  )
}

function KnowledgeSection({ map, country, at }: { map: MapSummary; country: string | null; at: string }) {
  const { text, t, language } = useWords()
  const { pending, skills } = useSkills(map, country, at)
  const [marks, setMarks] = useState(false)
  const id = `site-system-map-${map.treeId}`
  const total = skills?.graph.nodes.length ?? map.nodes
  const lit = skills ? skills.graph.nodes.filter((node) => node.lit).length : map.litNodes
  const share = total === 0 ? 0 : lit / total
  const mapName = text(map.name)
  return (
    <section aria-labelledby={id} className="flex flex-col" data-testid="site-system-map">
      <SectionHead id={id} name={mapName} line={t('site.system.knowledgeLine', { count: total })} />
      <div className="bg-muted/60 mx-3.5 flex items-center gap-2.5 rounded-[12px] px-3 py-2.5">
        <Ring share={share} label={new Intl.NumberFormat(language, { style: 'percent' }).format(share)} />
        <span className="min-w-0 flex-1 text-sm" data-testid="site-system-map-lit">
          {t('site.system.litOf', { lit, left: total - lit })}
        </span>
        <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'bg-background dark:bg-background h-8 shrink-0 px-3.5 text-sm')}>
          <Link to={mapPath(map.treeId)} data-testid="site-system-map-open">{t('site.system.openMap')}</Link>
        </Button>
      </div>
      <div className="pt-2.5">
        {pending ? <Loading><Bone.Media className="h-[200px] w-full" /></Loading>
          : skills && <FittedMap map={skills} to={mapPath(map.treeId)} label={t('site.system.openMapOf', { name: mapName })} />}
      </div>
      <div className="flex items-center gap-2 px-3.5">
        <div className="min-w-0 flex-1"><StateLegend /></div>
        <button type="button" onClick={() => setMarks(true)} aria-label={t('site.system.marks')}
          data-testid="site-system-map-marks"
          className="border-border bg-background mt-2 flex size-[34px] shrink-0 items-center justify-center rounded-full border text-[15px] font-extrabold">
          ?
        </button>
        <MarksHelp open={marks} onOpenChange={setMarks} />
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
      <p className="text-muted-foreground px-3.5 pb-1.5 text-[13px] leading-normal">{t('site.system.achievementsNote')}</p>
      <ul className="flex flex-col px-3.5">
        {achievements.map((a) => (
          <li key={a.achievementId} className="flex items-center gap-3 py-1.5" data-testid="site-system-achievement"
            data-held={a.held}>
            <span aria-hidden data-testid="site-system-achievement-mark"
              className={cn('flex size-12 shrink-0 items-center justify-center rounded-full border-2',
                a.held ? 'bg-qb-reward/15 border-qb-reward text-qb-reward-foreground'
                  : 'border-border text-muted-foreground border-dashed')}>
              <Award className="size-6" strokeWidth={1.8} />
            </span>
            <div className="border-border flex min-w-0 flex-1 flex-col gap-0.5 border-b pb-2">
              <div className="flex items-baseline gap-1.5">
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{text(a.name)}</span>
                <span className={cn('shrink-0 text-xs font-semibold', a.held ? 'text-primary' : 'text-muted-foreground')}
                  data-testid="site-system-achievement-state">
                  {a.held ? t('site.system.held') : t('site.system.holders', { count: a.holders })}
                </span>
              </div>
              {howOf(a).map((words, i) => (
                <span key={i} className="text-muted-foreground text-[13px]" data-testid="site-system-achievement-how">
                  {say(words, { company, held: a.held })}
                </span>
              ))}
              {a.conditionOf.length > 0 && (
                <span className="flex flex-wrap gap-1 pt-0.5">
                  {a.conditionOf.map((node) => (
                    <span key={`${node.treeId}/${node.nodeId}`} data-testid="site-system-achievement-condition"
                      className="bg-primary/10 text-primary rounded-full px-2 py-px text-xs font-semibold">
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
