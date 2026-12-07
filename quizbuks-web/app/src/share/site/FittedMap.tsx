import { useMemo } from 'react'
import { Link } from '../../qb/router'
import { shortName } from '../../qb/tree/CenterGraph'
import { globalLayout, linePath, lockPoint } from '../../qb/tree/globalLayout'
import { NodeGlyph } from '../../qb/tree/NodeGlyph'
import { useSay } from '../../qb/tree/say'
import type { SkillMap } from '../../qb/tree/skill'
import { cn } from '@jabiz/ui'

/*
 * ㉑d 体系: the whole knowledge map drawn once, made smaller to fit the width of the page (横向, as the board), nothing to
 * move or zoom: the skills, the medals their conditions name, the lines with their locks and the groups' badges, on the
 * dotted ground. The whole picture is one link to the map's page, where the map can be moved, zoomed and turned.
 */
export function FittedMap({ map, to, label }: { map: SkillMap; to: string; label: string }) {
  const { say, text } = useSay()
  const layout = useMemo(() => globalLayout(map, 'across'), [map])
  return (
    <Link to={to} aria-label={label} data-testid="site-system-map-tree"
      className="focus-visible:ring-ring block outline-none focus-visible:ring-2">
      {/* Smaller to fit a wide map, never larger than drawn: a small map stays at its own size, in the middle. */}
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} width="100%" aria-hidden className="mx-auto block h-auto"
        preserveAspectRatio="xMidYMid meet" style={{ maxWidth: layout.width, maxHeight: 420 }}>
        <defs>
          <pattern id="site-map-dots" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" className="fill-border" />
          </pattern>
        </defs>
        <rect width={layout.width} height={layout.height} fill="url(#site-map-dots)" />
        {layout.lines.map((line) => (
          <path key={`${line.from}>${line.to}`} d={linePath(line, 'across')} fill="none"
            strokeDasharray={line.dashed ? '4 3' : undefined} strokeWidth={line.met ? 2 : 1.5}
            className={line.met ? 'stroke-primary/50' : 'stroke-border'} />
        ))}
        {layout.lines.filter((line) => line.lock).map((line) => {
          const at = lockPoint(line, 'across')
          const stroke = line.met ? 'stroke-primary' : 'stroke-muted-foreground'
          return (
            <g key={`lock-${line.from}>${line.to}`}>
              <circle cx={at.x} cy={at.y} r={8.5} className={cn('fill-background', stroke)} strokeWidth={1.2} />
              <path d={`M${at.x - 3.5} ${at.y}h7v5.5h-7zM${at.x - 2.2} ${at.y}v-1.7a2.2 2.2 0 0 1 4.4 0v1.7`}
                fill="none" className={stroke} strokeWidth={1.3} />
            </g>
          )
        })}
        {layout.badges.map((badge) => {
          const words = say(badge.label)
          const width = 14 + [...words].length * 9
          return (
            <g key={badge.key}>
              <rect x={badge.x - width / 2} y={badge.y - 8.5} width={width} height={17} rx={8.5}
                className="fill-background stroke-primary" strokeWidth={1.3} />
              <text x={badge.x} y={badge.y + 3.8} textAnchor="middle" fontSize={10} fontWeight={800}
                className="fill-primary">{words}</text>
            </g>
          )
        })}
        {layout.points.map((point) => (
          <g key={point.id} data-testid="site-system-map-node" data-kind={point.kind}>
            {point.kind === 'node' ? (
              <NodeGlyph cx={point.x} cy={point.y} r={14} state={point.skill.state} missing={point.skill.missing}
                auto={point.skill.auto} gold={!!point.skill.node.achievementId} />
            ) : (
              <g>
                <circle cx={point.x} cy={point.y} r={13.7} strokeWidth={2}
                  className={point.medal.held ? 'fill-qb-reward/15 stroke-qb-reward' : 'fill-background stroke-qb-reward/60'} />
                <g transform={`translate(${point.x - 10.08} ${point.y - 10.08}) scale(0.84)`} fill="none"
                  strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
                  className={point.medal.held ? 'stroke-qb-reward-foreground' : 'stroke-muted-foreground'}>
                  <circle cx="12" cy="9" r="6" />
                  <path d="M9 14l-2 7 5-3 5 3-2-7" />
                </g>
              </g>
            )}
            <text x={point.x} y={point.y + 28} textAnchor="middle" fontSize={11}
              fontWeight={point.kind === 'node' && point.skill.state === 'CAN_ANSWER' ? 800 : 600}
              className={point.kind === 'node' && point.skill.state === 'LOCKED' ? 'fill-muted-foreground'
                : 'fill-foreground'}>
              {shortName(text(point.kind === 'node' ? point.skill.node.name : point.medal.name))}</text>
          </g>
        ))}
      </svg>
    </Link>
  )
}
