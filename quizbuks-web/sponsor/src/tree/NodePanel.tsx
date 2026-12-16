import { i18n } from '@jabiz/client'
import {
  Button, cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Input, Label, Select, SelectContent,
  SelectItem, SelectTrigger, SelectValue, Skeleton, Textarea,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { I18nText } from '../qb/legal'
import { pickText } from '../qb/legal'
import type { Condition } from '../qb/tree/states'
import type { TreeProblem } from '../qb/tree/api'
import {
  beforeAnswerAllowed, isGroup, outer, passAllowed, references, withBeforeAnswer, withItem, withN, withNode, withOp,
  withoutItem, type Draft, type DraftNode,
} from './draft'
import { gapOf, readNodeGap, SKILLS_QUERY, type Achievement, type SkillNode } from './skills'
import './skillMessages'
import './messages'
import { InfoTip } from '../infotip/InfoTip'
import './translateMessages'
import type { ContentLanguage } from '../qb/api'
import { afterOriginalChange, originalOf, sourceOf, withOriginal } from './texts'


/** A text with every quoted name (「…」, “…”) kept on one line: a line may break between words, never inside a name. */
export function keepNames(text: string): ReactNode {
  const parts = text.split(/(「[^」]*」|“[^”]*”)/)
  return parts.length === 1 ? text : parts.map((part, i) => (i % 2 === 1
    ? <span key={i} className="whitespace-nowrap">{part}</span> : part))
}

/** A name to show (in any language there is), or the editor's "(no name)". */
export function shown(text: I18nText | null | undefined, unnamed: string): string {
  return pickText(text, i18n.language).text || unnamed
}

type Group = Extract<Condition, { op: string }>

/**
 * The panel on the right of board S13 (Q119j): the node's name, its description (not drawn: Takers read it on the
 * node), the condition (how the items count, each item with its kind, its words, a line of figures, 「答前须满足」 and ×,
 * the three 「＋」), the achievement lighting it grants (the gold chip is the choice), the figures, and deleting the node
 * (not drawn). Every change is the draft's; the page saves it after a second of quiet.
 */
export function NodePanel({ draft, node, onChange, effect, catalog, conditionAchievements, problems,
  problemLine, locked, draftNo, onRemove, grantText, heading, nodeLabel, level, base }: {
  draft: Draft
  /** S13t: the Sponsor's language: the panel writes the originals, whatever the interface's language. */
  base: ContentLanguage
  node: DraftNode
  onChange: (next: Draft) => void
  effect: readonly SkillNode[]
  /** The caller's own achievements (the award's choices: those in use). */
  catalog: readonly Achievement[] | undefined
  /** The achievements a condition may name (own and official), id → name. */
  conditionAchievements: readonly { achievementId: string; name: I18nText }[]
  problems: readonly TreeProblem[]
  problemLine: (problem: TreeProblem) => string
  locked: boolean
  draftNo: number
  onRemove: (node: DraftNode) => void
  /** Where an achievement of the caller's is earned, as the catalog says it (「在「茶山」点亮茶园全部 10 个得到」). */
  grantText?: (achievementId: string) => string | null
  /** The panel's first line (「正在改 · 第 N 版草稿」 unless given: in review it says so, S13c). */
  heading?: string
  /** How a node is named in the conditions (a 层级树's level: 「第 N 层 · 名称」, S13c). */
  nodeLabel?: (key: string) => string
  /** S13c: on a 层级树, this node's 「第 N 层」: the name field is the level's own name, written by the Sponsor. */
  level?: string
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const unnamed = t('tree.edit.unnamed')
  const group = outer(node.condition)
  const change = (fn: (n: DraftNode) => DraftNode) => onChange(withNode(draft, node.key, fn))
  const setGroup = (next: Group) => change((n) => ({ ...n, condition: next }))
  const nodeName = nodeLabel
    ?? ((key: string) => shown(draft.nodes.find((n) => n.key === key || n.nodeId === key)?.name, unnamed))
  const effectOf = (key: string) => effect.find((n) => n.nodeId === key)
  const achievementName = (a: string) => shown(conditionAchievements.find((x) => x.achievementId === a)?.name
    ?? catalog?.find((x) => x.achievementId === a)?.name, unnamed)
  const bound = effectOf(node.nodeId ?? '')?.bound ?? []
  const allowedBefore = beforeAnswerAllowed(group, true)

  const itemOf = (item: Condition) => {
    if (isGroup(item)) return { kind: null, text: t('skills.panel.deeper'), sub: '', tone: 'bg-muted' }
    if ('node' in item) {
      const count = effectOf(item.node)?.litCount
      return { kind: t('skills.panel.kinds.node'), text: t('skills.panel.nodeItem', { name: nodeName(item.node) }),
        sub: count == null ? '' : t('skills.panel.people', { count }), tone: 'bg-muted' }
    }
    if ('achievement' in item) {
      const own = catalog?.find((a) => a.achievementId === item.achievement)
      const parts = [
        own?.holders != null ? t('skills.panel.holders', { count: own.holders }) : null,
        grantText?.(item.achievement) ?? (own?.grantedBy[0] ? t('skills.panel.grantedAt', {
          tree: shown(own.grantedBy[0].treeName, unnamed), node: shown(own.grantedBy[0].nodeName, unnamed) }) : null),
      ].filter(Boolean)
      return { kind: t('skills.panel.kinds.achievement'),
        text: t('skills.panel.achievementItem', { name: achievementName(item.achievement) }), sub: parts.join(' · '),
        tone: 'bg-qb-desk-medal text-qb-desk-medal-foreground' }
    }
    return { kind: t('skills.panel.kinds.pass'),
      text: bound[0] ? t('skills.panel.passItem', { name: bound[0].name }) : t('skills.panel.passAny'),
      sub: t('skills.panel.boundPass'), tone: 'bg-accent text-accent-foreground' }
  }

  // The choices of the 「＋」: this map's other nodes not asked for yet; achievements in use not asked for yet.
  const named = new Set(references(node.condition))
  const nodeChoices = draft.nodes.filter((n) => n.key !== node.key && !named.has(n.key)
    && !(n.nodeId && named.has(n.nodeId)))
  const asked = new Set(group.items.flatMap((item) => (!isGroup(item) && 'achievement' in item ? [item.achievement] : [])))
  const achievementChoices = conditionAchievements.filter((a) => !asked.has(a.achievementId))
  const awardChoices = (catalog ?? []).filter((a) => a.status === 'ACTIVE' || a.achievementId === node.achievementId)

  return (
    <aside aria-label={t('skills.panel.label', { name: level ?? shown(node.name, unnamed) })} data-testid="skill-panel"
      className="bg-card border-primary flex flex-col gap-3.5 rounded-[18px] border-2 p-5">
      <span className="text-muted-foreground text-[13px]" data-testid="skill-panel-heading">
        {heading ?? t('skills.panel.editingDraft', { n: draftNo })}</span>
      {level && <span className="text-xl font-extrabold" data-testid="skill-panel-level">{level}</span>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`} className="text-sm font-bold">
          {level ? t('skills.panel.levelName') : t('skills.panel.nodeName')}</Label>
        <Input id={`${id}-name`} value={originalOf(base, node.name)} disabled={locked} lang={sourceOf(base, node.name)}
          placeholder={level ? t('skills.panel.levelNamePlaceholder') : undefined}
          data-testid="skill-node-name" className="h-11 rounded-[10px] text-xl font-extrabold"
          onChange={(event) => change((n) => ({ ...n, name: withOriginal(base, n.name, event.target.value) ?? {},
            translations: afterOriginalChange(n.translations ?? {}, 'name') }))} />
      </div>
      {/* S13t draws it with its name (「点的说明」); Takers read it on the node. */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-description`} className="text-sm font-bold">{t('skills.panel.nodeDescription')}</Label>
        <Textarea id={`${id}-description`} value={originalOf(base, node.description)} disabled={locked} rows={2}
          lang={sourceOf(base, node.description)} className="rounded-[10px]" data-testid="skill-node-description"
          onChange={(event) => change((n) => ({ ...n, description: withOriginal(base, n.description, event.target.value),
            translations: afterOriginalChange(n.translations ?? {}, 'description') }))} />
      </div>
      {/* S13t (588d): only a node granting an achievement issues a certificate; its name of its own (the original),
          empty: the achievement's. A node granting none has no such field. */}
      {node.achievementId && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-certificate`} className="text-sm font-bold">
            {t('skillTexts.certificate')}
            <span className="text-muted-foreground ms-1.5 text-xs font-normal">
              {t('skillTexts.certificateHint', { name: achievementName(node.achievementId) })}</span>
          </Label>
          <Input id={`${id}-certificate`} value={originalOf(base, node.certificateNames)} disabled={locked}
            maxLength={120} className="h-11 rounded-[10px]" data-testid="skill-node-certificate"
            onChange={(event) => change((n) => ({ ...n,
              certificateNames: withOriginal(base, n.certificateNames, event.target.value),
              translations: afterOriginalChange(n.translations ?? {}, 'certificate') }))} />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="flex flex-1 items-center text-[15px] font-extrabold">
            <span id={`${id}-condition`}>{t('skills.panel.condition')}</span>
            {/* S0i: what the condition does, behind an ⓘ (it was the grey line under the buttons). */}
            <InfoTip label={t('skills.panel.condition')} testId="skill-condition-tip">{t('skills.panel.help')}</InfoTip>
          </span>
          {group.op === 'AT_LEAST' && (
            <Input type="number" min={1} max={Math.max(1, group.items.length)} value={group.n} disabled={locked}
              aria-label={t('skills.panel.n')} className="h-8.5 w-16 rounded-lg" data-testid="skill-condition-n"
              onChange={(event) => setGroup(withN(group, Number(event.target.value)))} />
          )}
          <Select value={group.op} disabled={locked}
            onValueChange={(op) => setGroup(withOp(group, op as Group['op'], true))}>
            <SelectTrigger aria-label={t('skills.panel.op')} className="h-8.5 w-auto rounded-lg"
              data-testid="skill-condition-op"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(['ALL', 'ANY', 'AT_LEAST'] as const).map((op) => (
                <SelectItem key={op} value={op}>{t(`skills.panel.ops.${op}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {group.items.length === 0 && (
          <p className="text-muted-foreground border-qb-outline rounded-[10px] border border-dashed px-3 py-2.5 text-sm"
            data-testid="skill-condition-unset">{t('skills.conditionUnset')}</p>
        )}
        <ul className="flex flex-col gap-2" aria-labelledby={`${id}-condition`}>
          {group.items.map((item, index) => {
            const shownItem = itemOf(item)
            const before = !isGroup(item) && !('passed' in item) && allowedBefore
            const on = !isGroup(item) && item.beforeAnswer === true
            return (
              // Wide: label | title | pill and ×, the sub-line under the title to the row's end. Phone: label with
              // the pill and × on top, then the title and the sub-line across the whole row.
              <li key={index} data-testid="skill-condition-item"
                className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 rounded-[10px] px-3',
                  'py-2.5 sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:gap-y-0.5', shownItem.tone)}>
                <span className="col-start-1 row-start-1 pt-0.5 text-xs font-bold">{shownItem.kind}</span>
                <span className="col-span-2 row-start-2 text-[15px] font-semibold sm:col-span-1 sm:col-start-2
                  sm:row-start-1">{keepNames(shownItem.text)}</span>
                {shownItem.sub && <span className="col-span-2 row-start-3 text-xs opacity-85 sm:col-start-2
                  sm:row-start-2">{keepNames(shownItem.sub)}</span>}
                <span className="col-start-2 row-start-1 flex items-center gap-1.5 sm:col-start-3">
                {before && (
                  <Button type="button" size="sm" variant="outline" aria-pressed={on} disabled={locked}
                    data-testid="skill-before-answer"
                    className={cn('h-7 flex-none rounded-full px-2.5 text-xs',
                      on ? 'border-foreground text-foreground font-bold' : 'text-foreground/80 border-dashed font-normal')}
                    onClick={() => setGroup({ ...group, items: group.items.map((x, i) =>
                      i === index ? withBeforeAnswer(x, !on, allowedBefore) : x) } as Group)}>
                    {t('skills.panel.beforeAnswer')}
                  </Button>
                )}
                <Button type="button" variant="outline" size="icon" disabled={locked}
                  aria-label={t('skills.panel.removeItem', { text: shownItem.text })}
                  className="bg-card size-7 flex-none rounded-full" data-testid="skill-condition-remove"
                  onClick={() => setGroup(withoutItem(group, index))}>
                  <X aria-hidden className="size-3.5" />
                </Button>
                </span>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap gap-1.5">
          <AddMenu label={t('skills.panel.addNode')} testId="skill-add-node" disabled={locked} empty={t('skills.panel.noChoice')}
            className="bg-card"
            choices={nodeChoices.map((n) => ({ key: n.key, label: shown(n.name, unnamed) }))}
            onChoose={(key) => setGroup(withItem(group, { node: key }, node.condition))} />
          <AddMenu label={t('skills.panel.addAchievement')} testId="skill-add-achievement" disabled={locked}
            empty={t('skills.panel.noChoice')}
            className="bg-qb-desk-medal text-qb-desk-medal-foreground border-qb-desk-medal-border"
            choices={achievementChoices.map((a) => ({ key: a.achievementId, label: shown(a.name, unnamed) }))}
            onChoose={(key) => setGroup(withItem(group, { achievement: key }, node.condition))} />
          <Button type="button" variant="outline" size="sm" data-testid="skill-add-pass"
            disabled={locked || !passAllowed(node.condition)}
            className="bg-accent text-accent-foreground border-primary/40 h-8.5 rounded-full"
            onClick={() => setGroup(withItem(group, { passed: true }, node.condition))}>
            {t('skills.panel.addPass')}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[15px] font-extrabold" id={`${id}-awards`}>{t('skills.panel.awards')}</span>
        <Select value={node.achievementId ?? '-'} disabled={locked || catalog === undefined}
          onValueChange={(value) => change((n) => value === '-'
            // A node granting none issues no certificate: its name of its own goes with the achievement.
            ? { ...n, achievementId: null, certificateNames: null }
            : { ...n, achievementId: value, certificateNames: n.achievementId ? n.certificateNames : null })}>
          <SelectTrigger aria-label={t('skills.panel.awardLabel')} data-testid="skill-award"
            className="bg-qb-desk-medal text-qb-desk-medal-foreground border-qb-desk-medal-border h-9 w-auto self-start
              rounded-full border-[1.5px] px-3 text-sm font-bold">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="-">{t('skills.panel.awardNone')}</SelectItem>
            {awardChoices.map((a) => (
              <SelectItem key={a.achievementId} value={a.achievementId}>
                {t('skills.panel.award', { name: shown(a.name, unnamed) })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Figures draft={draft} node={node} effect={effect} nodeName={nodeName} achievementName={achievementName} />

      {problems.length > 0 && (
        // The alert wraps the list: a list keeps its own role, or its items are not in a list (axe listitem).
        <div role="alert">
          <ul className="text-destructive list-disc ps-4 text-sm" data-testid="skill-node-problems">
            {problems.map((problem, i) => <li key={i}>{problemLine(problem)}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Button type="button" variant="outline" disabled={locked || node.runningBound > 0} data-testid="skill-node-remove"
          className="self-start rounded-full" onClick={() => onRemove(node)}
          aria-describedby={node.runningBound > 0 ? `${id}-in-use` : undefined}>
          {t('skills.panel.remove')}
        </Button>
        {node.runningBound > 0 && (
          <span id={`${id}-in-use`} className="text-muted-foreground text-xs">
            {t('skills.panel.inUse', { count: node.runningBound })}</span>
        )}
      </div>
    </aside>
  )
}

/** The figures under the award: lit, the gap to an achievement, the publications bound. */
function Figures({ draft, node, effect, nodeName, achievementName }: {
  draft: Draft
  node: DraftNode
  effect: readonly SkillNode[]
  nodeName: (key: string) => string
  achievementName: (id: string) => string
}) {
  const { t } = useTranslation(SPONSOR)
  const own = node.nodeId ? effect.find((n) => n.nodeId === node.nodeId) : undefined
  const gap = gapOf(node.condition)
  const gapNode = gap ? (draft.nodes.find((n) => n.key === gap.node)?.nodeId ?? null) : null
  const inEffect = (key: string | null) => key !== null && effect.some((n) => n.nodeId === key)
  const missing = useQuery({ queryKey: [...SKILLS_QUERY, 'gap', draft.treeId, gapNode, gap?.achievement],
    queryFn: () => readNodeGap(draft.treeId, gapNode!, gap!.achievement), enabled: gap !== null && inEffect(gapNode) })
  const statusOf = (status: string) => t(`skills.panel.boundStatus.${status}`, { defaultValue: status })
  // P15 (S13): nothing to say yet (a new point, not in effect, nothing bound) — no empty box under the award.
  const gapShown = gap !== null && inEffect(gapNode) && (missing.isPending || missing.data != null)
  if (own?.litCount == null && !gapShown && (own?.bound.length ?? 0) === 0) return null
  return (
    <div className="bg-background flex flex-col gap-1 rounded-xl p-3 text-sm leading-relaxed" data-testid="skill-figures">
      {own?.litCount != null && (
        <span data-testid="skill-figure-lit">
          <Trans t={t} i18nKey="skills.panel.litCount" values={{ count: own.litCount }} components={{ strong: <b /> }} />
        </span>
      )}
      {gap && inEffect(gapNode) && (missing.isPending ? <Skeleton className="h-5 w-56" />
        : missing.data != null ? (
          <span data-testid="skill-figure-gap">
            <Trans t={t} i18nKey="skills.panel.gap" components={{ strong: <b /> }}
              values={{ count: missing.data, node: nodeName(gap.node), achievement: achievementName(gap.achievement) }} />
          </span>
        ) : null)}
      {(own?.bound.length ?? 0) > 0 && (
        <span data-testid="skill-figure-bound">
          {t('skills.panel.bound', { list: own!.bound.map((p) => t('skills.panel.boundItem', { name: p.name,
            status: statusOf(p.status) })).join(t('skills.listSeparator')) })}
        </span>
      )}
    </div>
  )
}

function AddMenu({ label, testId, choices, onChoose, disabled, empty, className }: {
  label: string
  testId: string
  choices: { key: string; label: string }[]
  onChoose: (key: string) => void
  disabled: boolean
  empty: string
  className: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button type="button" variant="outline" size="sm" data-testid={testId}
          className={cn('h-8.5 rounded-full', className)}>{label}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {choices.length === 0
          ? <DropdownMenuItem disabled>{empty}</DropdownMenuItem>
          : choices.map((choice) => (
            <DropdownMenuItem key={choice.key} onSelect={() => onChoose(choice.key)}>{choice.label}</DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
