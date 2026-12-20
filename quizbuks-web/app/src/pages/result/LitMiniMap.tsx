import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'

/** One node of the small map: its id and its name in the language shown. */
export interface MiniNode {
  nodeId: string
  name: string
  /** An opened node: the lit node of the chain whose lighting opened it (its line starts there); else the last one. */
  from?: string | null
}

const WIDTH = 340
const CENTRE = WIDTH / 2
/** The row of the nodes just lit and the row of the nodes they opened (boards ③ ㊹c, v289). */
const LIT_Y = 30
const OPEN_Y = 138
const NODE_R = 16
const HALO_R = 23
/** At most three lit, 100 apart; at most four opened, closer the more there are. */
const LIT_SHOWN = 3
const LIT_STEP = 100
const OPEN_SHOWN = 4
const OPEN_STEP: Record<number, number> = { 1: 0, 2: 110, 3: 100, 4: 80 }
/** Under a node: its name 36 below its centre, its tag 44 below, 18 high. */
const NAME_DY = 36
const OPEN_NAME_DY = 34
const TAG_DY = 44
const OPEN_TAG_DY = 42
const TAG_H = 18
const TAG_MIN = 47

/** The xs of `count` nodes `step` apart, centred on the map. */
function rowXs(count: number, step: number): number[] {
  return Array.from({ length: count }, (_, i) => CENTRE + (i - (count - 1) / 2) * step)
}

/** A tag's width for its words at 11 px bold (a CJK character is about 11 px, any other about 6.3), with its padding. */
export function tagWidth(text: string): number {
  const inner = Array.from(text).reduce((sum, ch) => sum + (ch.codePointAt(0)! >= 0x2e80 ? 11 : 6.3), 0)
  return Math.max(TAG_MIN, Math.ceil(inner + 14))
}

/**
 * The small skill map of the result (boards ③ ㊹c, v289 「刚点亮」「可挑战」挂在各自的点下): the nodes this pass lit in a
 * row at the top (numbered 1, 2, 3 in the order they lit when more than one, each in the reward's halo), each with its
 * name and the tag 「刚点亮」 under it; the nodes their lighting opened in a row under them, each with its name and the tag
 * 「可挑战」, joined by a line from the lit node that opened it. Decorative figures; what it says is in its label. Colours
 * are the theme's tokens only. The platform's own map (㊹c) is drawn the same.
 */
export function LitMiniMap({ lit, opened }: { lit: MiniNode | readonly MiniNode[]; opened: readonly MiniNode[] }) {
  const { t } = useTranslation(APP)
  const chain = (Array.isArray(lit) ? lit : [lit as MiniNode]).slice(0, LIT_SHOWN)
  const first = chain[0]
  if (!first) return null
  const shown = opened.slice(0, OPEN_SHOWN)
  const many = chain.length > 1
  const litXs = rowXs(chain.length, LIT_STEP)
  const openXs = rowXs(shown.length, OPEN_STEP[shown.length] ?? 0)
  const litTagY = LIT_Y + TAG_DY
  const height = shown.length > 0 ? OPEN_Y + OPEN_TAG_DY + TAG_H + 8 : litTagY + TAG_H + 8
  const node = many
    ? t('result.mapChain', { nodes: chain.map((n, i) => `${i + 1} ${n.name}`).join(t('result.separator')) })
    : first.name
  const label = shown.length === 0
    ? t('result.mapLabel', { node })
    : t('result.mapLabelOpened', { node, opened: shown.map((n) => n.name).join(t('result.separator')) })
  const justLit = t('result.mapJustLit')
  const ready = t('result.mapReady')
  const justW = tagWidth(justLit)
  const readyW = tagWidth(ready)
  const fromX = (from: string | null | undefined) => {
    const at = from ? chain.findIndex((n) => n.nodeId === from) : -1
    return litXs[at >= 0 ? at : chain.length - 1]!
  }
  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} width="100%" role="img" aria-label={label} data-testid="result-lit-map"
      data-chain={chain.length} className="block max-w-[340px]">
      {litXs.slice(1).map((x, i) => (
        <path key={`chain-${i}`} fill="none" strokeWidth={2.4} className="stroke-primary/45"
          d={`M${litXs[i]! + HALO_R - 5} ${LIT_Y}H${x - HALO_R + 5}`} />
      ))}
      {shown.map((n, i) => {
        const from = fromX(n.from)
        const to = openXs[i]!
        const top = litTagY + TAG_H + 4
        const bottom = OPEN_Y - NODE_R - 2
        return (
          <path key={`open-${n.nodeId}`} fill="none" strokeWidth={2.2} className="stroke-primary/45"
            data-testid="result-lit-map-line"
            d={`M${from} ${top}C${from} ${top + 14} ${to} ${bottom - 14} ${to} ${bottom}`} />
        )
      })}
      {chain.map((n, i) => {
        const x = litXs[i]!
        return (
          <g key={n.nodeId} data-node="lit" data-testid="result-lit-map-lit">
            <circle cx={x} cy={LIT_Y} r={HALO_R} className="fill-qb-reward/20" />
            <circle cx={x} cy={LIT_Y} r={NODE_R} className="fill-primary/55" />
            <path d={`M${x - 6} ${LIT_Y + 0.5}l4 4 8-8.5`} fill="none" strokeWidth={2.6} strokeLinecap="round"
              strokeLinejoin="round" className="stroke-primary-foreground" />
            {many && (
              <>
                <circle cx={x - 15} cy={LIT_Y - 15} r={8} className="fill-foreground" />
                <text x={x - 15} y={LIT_Y - 11.5} textAnchor="middle" className="fill-background text-[10px] font-extrabold">
                  {i + 1}
                </text>
              </>
            )}
            <text x={x} y={LIT_Y + NAME_DY} textAnchor="middle" className="fill-foreground text-[12px] font-bold"
              data-testid="result-lit-map-node">{n.name}</text>
            <rect x={x - justW / 2} y={litTagY} width={justW} height={TAG_H} rx={TAG_H / 2}
              className="fill-qb-reward/15 stroke-qb-reward" data-testid="result-lit-map-just" />
            <text x={x} y={litTagY + 13} textAnchor="middle" className="fill-qb-reward-foreground text-[11px] font-bold">
              {justLit}
            </text>
          </g>
        )
      })}
      {shown.map((n, i) => {
        const x = openXs[i]!
        return (
          <g key={n.nodeId} data-node="opened" data-testid="result-lit-opened">
            <circle cx={x} cy={OPEN_Y} r={NODE_R} className="fill-primary" />
            <path d={`M${x - 4} ${OPEN_Y - 6}l10 6-10 6z`} className="fill-primary-foreground" />
            <text x={x} y={OPEN_Y + OPEN_NAME_DY} textAnchor="middle" className="fill-foreground text-[12px] font-semibold">
              {n.name}
            </text>
            <rect x={x - readyW / 2} y={OPEN_Y + OPEN_TAG_DY} width={readyW} height={TAG_H} rx={TAG_H / 2}
              className="fill-primary/10 stroke-primary/50" data-testid="result-lit-map-ready" />
            <text x={x} y={OPEN_Y + OPEN_TAG_DY + 13} textAnchor="middle" className="fill-primary text-[11px] font-bold">
              {ready}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
