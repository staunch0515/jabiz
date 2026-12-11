import { i18n } from '@jabiz/client'
import { cn } from '@jabiz/ui'
import { Award } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { pickText } from '../qb/legal'
import { Link } from '../qb/router'
import { layout } from '../qb/tree/layout'
import type { GraphNode } from '../qb/tree/states'
import { publicationPath } from '../publishing/paths'
import { ACHIEVEMENTS_PATH } from '../shell/paths'
import { achievementsOf, type DraftNode } from './draft'
import { itemChanged, type BoundPublication, type SkillNode } from './skills'
import './skillMessages'

/*
 * The skill map as board S13 draws it (Q119j): the nodes in layers (what must come first above, `qb/tree/layout.ts`),
 * each with how many lit it and its layer; on the left the achievements its conditions ask for (gold, a link to the
 * catalog), on the right the publications bound to it that have not ended ("合格这个发布即点亮"), lines between them,
 * dashed where the draft changed the condition. Wide screens get the drawing; phones a column of the same cards, layer
 * by layer, each with its achievements and publications under it (nothing absolutely placed on a narrow screen).
 */

const NODE_W = 164
const NODE_H = 76
const NODE_GAP = 20
const LAYER_H = 148
const TOP = 22
const MEDAL_X = 20
const MEDAL_W = 136
const MEDAL_H = 36
const CENTER_X = 278
const PUB_GAP = 78
const PUB_W = 170
const PUB_H = 50

export interface CanvasNode {
  node: DraftNode
  layer: number
  /** In the version in effect: lit count and the bound publications. */
  effect: SkillNode | undefined
}

/** The draft's nodes in layers (layer 0 first), as the page and the panel number them. */
export function layered(nodes: readonly DraftNode[]): { layers: string[][]; layerOf: Map<string, number>;
  edges: { from: string; to: string }[] } {
  const graph: GraphNode[] = nodes.map((node, seq) => ({ nodeId: node.key, name: node.name,
    description: node.description, condition: node.condition, seq, lit: false, unmet: [], refs: [], achievements: [],
    gates: [] }))
  const result = layout(graph)
  return { layers: result.layers, layerOf: new Map([...result.placed].map(([id, p]) => [id, p.layer])),
    edges: result.edges }
}

export function SkillCanvas({ nodes, effect, selected, onSelect, achievementName, action, label, ladder = false }: {
  nodes: readonly DraftNode[]
  effect: readonly SkillNode[]
  selected: string | null
  onSelect: (key: string) => void
  achievementName: (id: string) => string
  /** The card's own action (「＋ 加一个点」), at its top right. */
  action: ReactNode
  label: string
  /**
   * S13c: a 层级树 is drawn as a ladder: a level a row, 第 1 层 (the draft's first node) at the bottom, the action
   * (「＋ 加一层」) right above the top one; a level reads 「第 N 层 · 名称」, the number its place.
   */
  ladder?: boolean
}) {
  const { t } = useTranslation(SPONSOR)
  if (ladder) {
    return <Ladder nodes={nodes} effect={effect} selected={selected} onSelect={onSelect}
      achievementName={achievementName} action={action} label={label} />
  }
  const { layers, layerOf, edges } = layered(nodes)
  const effectOf = (node: DraftNode) => (node.nodeId ? effect.find((n) => n.nodeId === node.nodeId) : undefined)
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  const nameOf = (node: DraftNode) => pickText(node.name, i18n.language).text || t('tree.edit.unnamed')

  // Positions on the wide drawing.
  const widest = Math.max(1, ...layers.map((layer) => layer.length))
  const pubX = CENTER_X + widest * (NODE_W + NODE_GAP) - NODE_GAP + PUB_GAP
  const pos = new Map<string, { x: number; y: number }>()
  layers.forEach((layer, index) => layer.forEach((key, order) => pos.set(key, {
    x: CENTER_X + order * (NODE_W + NODE_GAP), y: TOP + index * LAYER_H })))

  // An achievement sits by the first node (top down) whose condition asks for it; a publication by its node.
  const stack = (wanted: { y: number }[], height: number) => {
    let next = 0
    return wanted.map(({ y }) => {
      const placed = Math.max(y, next)
      next = placed + height + 10
      return placed
    })
  }
  const ordered = layers.flat().map((key) => byKey.get(key)!).filter(Boolean)
  const medals: { id: string; target: string; dashed: boolean }[] = []
  for (const node of ordered) {
    for (const id of achievementsOf(node.condition)) {
      if (!medals.some((m) => m.id === id)) medals.push({ id, target: node.key,
        dashed: itemChanged(node, effect, { achievement: id }) })
    }
  }
  const medalLinks = ordered.flatMap((node) => achievementsOf(node.condition).map((id) => ({ id, to: node.key,
    dashed: itemChanged(node, effect, { achievement: id }) })))
  const medalY = stack(medals.map((m) => ({ y: (pos.get(m.target)?.y ?? TOP) + (NODE_H - MEDAL_H) / 2 })), MEDAL_H)
  const pubs: { pub: BoundPublication; node: string }[] = ordered.flatMap((node) =>
    (effectOf(node)?.bound ?? []).map((pub) => ({ pub, node: node.key })))
  const pubY = stack(pubs.map((p) => ({ y: (pos.get(p.node)?.y ?? TOP) + (NODE_H - PUB_H) / 2 })), PUB_H)
  const height = Math.max(TOP + layers.length * LAYER_H, ...medalY.map((y) => y + MEDAL_H + TOP),
    ...pubY.map((y) => y + PUB_H + TOP), 200)
  const width = pubs.length > 0 ? pubX + PUB_W + 20 : CENTER_X + widest * (NODE_W + NODE_GAP) + 20
  const medalYOf = new Map(medals.map((m, i) => [m.id, medalY[i]]))

  const card = (node: DraftNode, style?: React.CSSProperties) => {
    const on = node.key === selected
    const count = effectOf(node)?.litCount
    const layer = (layerOf.get(node.key) ?? 0) + 1
    return (
      <button key={node.key} type="button" aria-pressed={on} onClick={() => onSelect(node.key)} style={style}
        data-testid="skill-node" data-node={node.key}
        className={cn('bg-card text-card-foreground flex flex-col gap-0.5 rounded-[14px] px-3 py-2.5 text-start',
          'focus-visible:ring-ring outline-none focus-visible:ring-2',
          on ? 'border-primary border-2' : 'border-border hover:border-qb-outline border')}>
        <span className="text-base font-extrabold">{nameOf(node)}</span>
        <span className="text-primary text-[13px] font-bold" data-testid="skill-node-lit">
          {count == null ? t('skills.litNone') : t('skills.lit', { count })}
        </span>
        <span className="text-muted-foreground text-xs">
          {t('skills.layer', { n: layer })}{on && <> · {t('skills.editing')}</>}
        </span>
      </button>
    )
  }
  const medal = (id: string, dashed: boolean, style?: React.CSSProperties) => (
    // The shared `Link` takes no style: the place on the drawing is its wrapper's.
    <div key={id} style={style} data-dashed={dashed || undefined}>
      <Link to={`${ACHIEVEMENTS_PATH}?achievement=${encodeURIComponent(id)}`} data-testid="skill-medal"
        className={cn('bg-qb-desk-medal text-qb-desk-medal-foreground border-qb-desk-medal-border flex h-9 items-center',
          'gap-1.5 rounded-full border-[1.5px] px-3 text-[13px] font-bold no-underline', dashed && 'border-dashed')}>
        <Award aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{achievementName(id)}</span>
      </Link>
    </div>
  )
  const pub = (p: BoundPublication, style?: React.CSSProperties) => (
    <div key={p.publicationId} style={style}>
      <Link to={publicationPath(p.publicationId)} data-testid="skill-pub"
        className="bg-accent text-accent-foreground border-primary flex flex-col gap-0.5 rounded-[10px] border-s-[3px]
          px-2.5 py-2 no-underline">
        <span className="text-xs font-bold">{t('skills.passToLight')}</span>
        <span className="truncate text-[13px] font-bold">{p.name}</span>
      </Link>
    </div>
  )

  return (
    <section aria-label={label} data-testid="skill-canvas"
      className="bg-card border-border flex min-w-0 flex-col gap-3 rounded-[18px] border p-4 md:p-5">
      <div className="flex justify-end">{action}</div>
      {nodes.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm" data-testid="skill-map-empty">
          {t('skills.emptyMap')}</p>
      ) : (
        <>
          {/* Wide: the drawing, scrolled both ways when the map is larger than the card (a visible bar, a fade at
              the edges that hide more, reachable by keyboard). */}
          <ScrollArea label={t('skills.scrollLabel', { label })}>
            <div className="bg-background/60 relative rounded-xl" style={{ width, minWidth: '100%', height }}>
              <svg aria-hidden width={width} height={height} className="absolute inset-0">
                {edges.map(({ from, to }) => {
                  const a = pos.get(from)
                  const b = pos.get(to)
                  if (!a || !b) return null
                  const node = byKey.get(to)!
                  const dashed = itemChanged(node, effect, { node: from })
                  const x1 = a.x + NODE_W / 2
                  const y1 = a.y + NODE_H
                  const x2 = b.x + NODE_W / 2
                  const y2 = b.y
                  return <path key={`${from}-${to}`} d={`M${x1} ${y1} C ${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`}
                    fill="none" className="stroke-primary/50" strokeWidth={2.5}
                    strokeDasharray={dashed ? '5 4' : undefined} data-dashed={dashed || undefined} />
                })}
                {medalLinks.map(({ id, to, dashed }) => {
                  const b = pos.get(to)
                  const y = medalYOf.get(id)
                  if (!b || y === undefined) return null
                  const y1 = y + MEDAL_H / 2
                  const y2 = b.y + NODE_H / 2
                  const x1 = MEDAL_X + MEDAL_W
                  return <path key={`${id}-${to}`} d={`M${x1} ${y1} C ${x1 + 70} ${y1} ${b.x - 40} ${y2} ${b.x} ${y2}`}
                    fill="none" className="stroke-qb-desk-medal-border" strokeWidth={2}
                    strokeDasharray={dashed ? '5 4' : undefined} />
                })}
                {pubs.map(({ pub: p, node }, i) => {
                  const a = pos.get(node)
                  if (!a) return null
                  const x1 = a.x + NODE_W
                  const y1 = a.y + NODE_H / 2
                  const y2 = pubY[i] + PUB_H / 2
                  return <path key={`${node}-${p.publicationId}`} d={`M${x1} ${y1} C ${x1 + 40} ${y1} ${pubX - 40} ${y2} ${pubX} ${y2}`}
                    fill="none" className="stroke-primary/40" strokeWidth={2} strokeDasharray="4 4" />
                })}
              </svg>
              {ordered.map((node) => {
                const p = pos.get(node.key)!
                return card(node, { position: 'absolute', left: p.x, top: p.y, width: NODE_W, minHeight: NODE_H })
              })}
              {medals.map((m, i) => medal(m.id, m.dashed, { position: 'absolute', left: MEDAL_X, top: medalY[i],
                width: MEDAL_W }))}
              {pubs.map(({ pub: p }, i) => pub(p, { position: 'absolute', left: pubX, top: pubY[i], width: PUB_W,
                minHeight: PUB_H }))}
            </div>
          </ScrollArea>
          {/* Phone: one column, layer by layer. */}
          <ol className="flex flex-col gap-3 md:hidden" data-testid="skill-column">
            {ordered.map((node) => {
              const own = achievementsOf(node.condition)
              const bound = effectOf(node)?.bound ?? []
              return (
                <li key={node.key} className="flex flex-col gap-2">
                  {card(node)}
                  {(own.length > 0 || bound.length > 0) && (
                    <div className="flex flex-wrap gap-2 ps-3">
                      {own.map((id) => medal(id, itemChanged(node, effect, { achievement: id })))}
                      {bound.map((p) => pub(p))}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </>
      )}
      <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[13px]" data-testid="skill-legend">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="bg-qb-desk-medal border-qb-desk-medal-border size-3 rounded-full border-[1.5px]" />
          {t('skills.legend.medal')}</span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="bg-accent border-primary h-3 w-3 rounded-[3px] border-s-[3px]" />
          {t('skills.legend.pub')}</span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="border-primary/60 w-4 border-t-2 border-dashed" />
          {t('skills.legend.dashed')}</span>
        <span>{t('skills.legend.minGroup')}</span>
      </div>
    </section>
  )
}

/**
 * The drawing's scroller: both ways, with a bar that stays visible and a fade on each edge that hides more of the map
 * (S13's 「茶山」 has 32 points). It takes the focus, so the arrow keys scroll it.
 */
function ScrollArea({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false, top: false, bottom: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setMore({ left: el.scrollLeft > 1, top: el.scrollTop > 1,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1 })
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [])
  const fade = 'from-card pointer-events-none absolute to-transparent'
  return (
    <div className="relative hidden md:block">
      {/* Focusable so the keyboard can scroll it (axe: scrollable-region-focusable). */}
      <div ref={ref} tabIndex={0} role="region" aria-label={label} data-testid="skill-scroll"
        data-more={Object.entries(more).filter(([, on]) => on).map(([side]) => side).join(' ') || undefined}
        className="focus-visible:ring-ring max-h-[640px] overflow-auto rounded-xl outline-none focus-visible:ring-2
          [scrollbar-color:var(--color-muted-foreground)_transparent] [scrollbar-width:thin]">
        {children}
      </div>
      {more.right && <div aria-hidden className={cn(fade, 'inset-y-0 end-0 w-12 bg-gradient-to-l')} />}
      {more.left && <div aria-hidden className={cn(fade, 'inset-y-0 start-0 w-12 bg-gradient-to-r')} />}
      {more.bottom && <div aria-hidden className={cn(fade, 'inset-x-0 bottom-0 h-12 bg-gradient-to-t')} />}
      {more.top && <div aria-hidden className={cn(fade, 'inset-x-0 top-0 h-12 bg-gradient-to-b')} />}
    </div>
  )
}

/** The level's line: 「第 N 层 · 名称」, or only 「第 N 层」 while it has no name (S13c). */
export function levelLabel(t: (key: string, options?: Record<string, unknown>) => string, node: DraftNode,
  index: number): string {
  const name = pickText(node.name, i18n.language).text
  const number = t('skills.layer', { n: index + 1 })
  return name ? t('skills.levelNamed', { number, name }) : number
}

/** Whether a condition asks for nothing yet (「点亮条件还没设」). */
const unset = (node: DraftNode) => 'op' in node.condition && node.condition.items.length === 0

function Ladder({ nodes, effect, selected, onSelect, achievementName, action, label }: {
  nodes: readonly DraftNode[]
  effect: readonly SkillNode[]
  selected: string | null
  onSelect: (key: string) => void
  achievementName: (id: string) => string
  action: ReactNode
  label: string
}) {
  const { t } = useTranslation(SPONSOR)
  const effectOf = (node: DraftNode) => (node.nodeId ? effect.find((n) => n.nodeId === node.nodeId) : undefined)
  return (
    <section aria-label={label} data-testid="skill-canvas"
      className="bg-card border-border flex min-w-0 flex-col gap-3 rounded-[18px] border p-4 md:p-5">
      {/* Bottom to top: the first level is last in the reading order of the column-reverse list. */}
      <ol className="flex flex-col-reverse gap-1.5" data-testid="skill-ladder">
        {nodes.map((node, index) => {
          const on = node.key === selected
          const count = effectOf(node)?.litCount
          const own = achievementsOf(node.condition)
          const bound = effectOf(node)?.bound ?? []
          return (
            <li key={node.key} className="flex flex-wrap items-center gap-2" data-testid="skill-level"
              data-level={index + 1}>
              <button type="button" aria-pressed={on} onClick={() => onSelect(node.key)} data-testid="skill-node"
                data-node={node.key}
                className={cn('flex min-w-0 flex-[1_1_260px] flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[10px] px-3 py-2.5 text-start',
                  'focus-visible:ring-ring outline-none focus-visible:ring-2',
                  on ? 'border-primary bg-primary/5 border' : 'border-border bg-card hover:border-qb-outline border')}>
                <span className="text-sm font-bold" data-testid="skill-level-label">{levelLabel(t, node, index)}</span>
                <span className="text-muted-foreground text-[13px]">
                  {unset(node) ? t('skills.conditionUnset')
                    : count == null ? t('skills.litNone') : t('skills.lit', { count })}
                  {on && <> · {t('skills.editing')}</>}
                </span>
              </button>
              {own.map((id) => (
                <Link key={id} to={`${ACHIEVEMENTS_PATH}?achievement=${encodeURIComponent(id)}`} data-testid="skill-medal"
                  className={cn('bg-qb-desk-medal text-qb-desk-medal-foreground border-qb-desk-medal-border flex h-8',
                    'items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[13px] font-bold no-underline',
                    itemChanged(node, effect, { achievement: id }) && 'border-dashed')}>
                  <Award aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{achievementName(id)}</span>
                </Link>
              ))}
              {bound.map((p) => (
                <Link key={p.publicationId} to={publicationPath(p.publicationId)} data-testid="skill-pub"
                  className="bg-accent text-accent-foreground border-primary rounded-[10px] border-s-[3px] px-2.5 py-1.5
                    text-[13px] font-bold no-underline">{p.name}</Link>
              ))}
            </li>
          )
        })}
        <li className="flex">{action}</li>
      </ol>
      {nodes.length === 0 && (
        <p className="text-muted-foreground py-6 text-center text-sm" data-testid="skill-map-empty">
          {t('skills.emptyLadder')}</p>
      )}
    </section>
  )
}
