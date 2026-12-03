import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'

/** One node of the small map: its id and its name in the language shown. */
export interface MiniNode {
  nodeId: string
  name: string
}

const WIDTH = 340
const ROW = 66
const LIT_X = 40
const OPEN_X = 286

/**
 * The small skill map of the result (board ③, plan §2a): the node this pass lit (numbered 1, ringed in the reward's
 * colour) on the left, and the nodes it opened, ready to challenge, on the right, joined by a line each. Decorative
 * figures; what it says is in its label. Colours are the theme's tokens only.
 */
export function LitMiniMap({ lit, opened }: { lit: MiniNode; opened: readonly MiniNode[] }) {
  const { t } = useTranslation(APP)
  const shown = opened.slice(0, 3)
  const rows = Math.max(1, shown.length)
  const height = 30 + rows * ROW + 10
  const litY = 30 + (rows * ROW) / 2
  const label = shown.length === 0
    ? t('result.mapLabel', { node: lit.name })
    : t('result.mapLabelOpened', { node: lit.name, opened: shown.map((n) => n.name).join(t('result.separator')) })
  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} width="100%" role="img" aria-label={label} data-testid="result-lit-map"
      className="block max-w-[340px]">
      <text x={2} y={14} className="fill-qb-reward-foreground text-[11px]">{t('result.mapJust')}</text>
      {shown.length > 0 && (
        <text x={WIDTH - 2} y={14} textAnchor="end" className="fill-qb-reward-foreground text-[11px]">{t('result.mapOpened')}</text>
      )}
      {shown.map((node, i) => {
        const y = 30 + i * ROW + ROW / 2
        const midX = (LIT_X + 24 + OPEN_X - 24) / 2
        return (
          <path key={node.nodeId} fill="none" strokeWidth={2.2} className="stroke-primary/45"
            d={`M${LIT_X + 24} ${litY}C${midX} ${litY} ${midX} ${y} ${OPEN_X - 24} ${y}`} />
        )
      })}
      <g data-node="lit">
        <circle cx={LIT_X} cy={litY} r={24} className="fill-qb-reward/20" />
        <circle cx={LIT_X} cy={litY} r={18.5} fill="none" strokeWidth={2.4} className="stroke-qb-reward" />
        <circle cx={LIT_X} cy={litY} r={15} className="fill-primary/55" />
        <path d={`M${LIT_X - 5.4} ${litY + 0.5}l3.6 3.6 7.1-7.7`} fill="none" strokeWidth={2.4} strokeLinecap="round"
          strokeLinejoin="round" className="stroke-primary-foreground" />
        <circle cx={LIT_X - 17} cy={litY - 17} r={8} className="fill-foreground" />
        <text x={LIT_X - 17} y={litY - 13.5} textAnchor="middle" className="fill-background text-[10px] font-extrabold">1</text>
        <text x={LIT_X + 30} y={litY + 4} className="fill-foreground text-[12px] font-bold" data-testid="result-lit-map-node">
          {shown.length === 0 ? lit.name : ''}
        </text>
        {shown.length > 0 && (
          <text x={LIT_X} y={litY + 38} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">{lit.name}</text>
        )}
      </g>
      {shown.map((node, i) => {
        const y = 30 + i * ROW + ROW / 2
        return (
          <g key={node.nodeId} data-node="opened" data-testid="result-lit-opened">
            <circle cx={OPEN_X} cy={y} r={15} className="fill-primary" />
            <path d={`M${OPEN_X - 3.9} ${y - 6.2}l10.3 6.2-10.3 6.2z`} className="fill-primary-foreground" />
            <text x={OPEN_X - 22} y={y + 4} textAnchor="end" className="fill-foreground text-[11px] font-extrabold">{node.name}</text>
            <rect x={OPEN_X - 20} y={y + 17} width={40} height={16} rx={8} className="fill-primary" />
            <text x={OPEN_X} y={y + 28.5} textAnchor="middle" className="fill-primary-foreground text-[10px] font-extrabold">
              {t('result.challenge')}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
