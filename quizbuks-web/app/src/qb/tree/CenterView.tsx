import { cn } from '@jabiz/ui'
import { Crosshair, Play } from 'lucide-react'
import type { ReactNode } from 'react'
import { Trans } from 'react-i18next'
import type { FeedCard } from '../play'
import { CenterGraph } from './CenterGraph'
import { NodeDetail } from './NodeDetail'
import { useSay } from './say'
import type { SkillMap } from './skill'
import { StateLegend } from './StateLegend'

/**
 * Q122d ⑱c ⑱c2 ⑱c3: the map's centre view. "以…为中心"; the skills that can be challenged now, a tap putting one in the
 * middle; where the middle one is ("茶山 · 第 5 层，共 6 层"); the graph around it; the legend; its conditions and what
 * lighting it does. A page offering the whole map too gives its own first row above it ("以…为中心 | 全局", "?") and `head={null}` in
 * place of the title; it rises into place as the push-in of ⑱g ends.
 */
export function CenterView({ map, center, cards, litCounts, now, onPick, head }: {
  map: SkillMap
  center: string
  cards: ReadonlyMap<string, FeedCard[]>
  litCounts: ReadonlyMap<string, number>
  now: number
  onPick: (nodeId: string) => void
  head?: ReactNode
}) {
  const { say, text, t } = useSay()
  const middle = map.nodes.get(center)
  if (!middle) return null
  const name = text(middle.node.name)
  const startable = map.order.map((id) => map.nodes.get(id)!).filter((skill) => skill.state === 'CAN_ANSWER')
  return (
    <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 flex flex-col motion-safe:duration-300"
      data-testid="center-view" data-center={center}>
      {head !== undefined ? head : (
        <div className="bg-muted mt-3 rounded-xl p-[3px]">
          <h2 className="bg-background flex h-[30px] items-center justify-center gap-1.5 rounded-[9px] text-[13.5px] font-bold"
            data-testid="center-title">
            <Crosshair aria-hidden className="size-[15px]" />
            {say({ key: 'center.title', params: { name } })}
          </h2>
        </div>
      )}
      {startable.length > 0 && (
        <>
          <div className="flex items-baseline justify-between pt-3">
            <span className="text-[15px] font-extrabold">
              <Trans t={t} i18nKey="tree.skill.center.startable" values={{ count: startable.length }}
                components={[<span key="n" className="text-primary" />]} />
            </span>
            <span className="text-muted-foreground text-[12.5px]">{say({ key: 'center.pick' })}</span>
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-2 [scrollbar-width:none]" data-testid="center-startable">
            {startable.map((skill) => {
              const current = skill.node.nodeId === center
              return (
                <button key={skill.node.nodeId} type="button" aria-pressed={current}
                  onClick={() => onPick(skill.node.nodeId)} data-testid="center-startable-item"
                  data-node={skill.node.nodeId}
                  className={cn('flex h-[34px] shrink-0 items-center gap-1.5 rounded-full ps-2 pe-3 text-sm font-bold',
                    current ? 'bg-primary text-primary-foreground border-primary border'
                      : 'bg-background text-primary border-primary border-[1.5px]')}>
                  <span aria-hidden className={cn('flex size-4 items-center justify-center rounded-full',
                    current ? 'bg-primary-foreground' : 'bg-primary')}>
                    <Play className={cn('size-2.5', current ? 'fill-primary text-primary' : 'fill-primary-foreground text-primary-foreground')} />
                  </span>
                  {text(skill.node.name)}
                </button>
              )
            })}
          </div>
        </>
      )}
      <p className="text-muted-foreground pt-2.5 text-[13px]" data-testid="center-path">
        {say({ key: 'center.path', params: { map: text(map.graph.name), layer: middle.layer, layers: map.layers } })}
      </p>
      <div className="-mx-4 mt-1.5">
        <CenterGraph map={map} center={center} onPick={onPick} />
      </div>
      <StateLegend />
      <NodeDetail map={map} skill={middle} cards={cards} litCount={litCounts.get(center) ?? null} now={now} />
    </div>
  )
}
