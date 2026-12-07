import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'

/** One node of the small map: its id and its name in the language shown. */
export interface MiniNode {
  nodeId: string
  name: string
}

const WIDTH = 340
const ROW = 66
/** With a chain the opened nodes are named under themselves (board ③), so their rows are taller. */
const CHAIN_ROW = 84
const LIT_X = 40
const OPEN_X = 286
/** Q123e: a chain of nodes lit one after another, drawn in a row from the left, at most this many. */
const CHAIN_SHOWN = 3
const CHAIN_X = 34
const CHAIN_STEP = 78
/** The chain's last node, where the Taker has got to, is drawn one size up and stands a little further off. */
const LAST_EXTRA = 6
const NODE_R = 15
const LAST_R = 24

/**
 * The small skill map of the result (board ③, plan §2a): the node this pass lit (numbered 1, ringed in the reward's
 * colour) on the left, and the nodes it opened, ready to challenge, on the right, joined by a line each. Q123e: when
 * the lighting went on in this graph (the chain), the nodes lit after it follow in a row, numbered 2, 3 … in the
 * order they were lit, and the opened nodes hang from the last one: the ones lit after it carry the "lit by itself"
 * mark (⚡), the last is one size up, and each line to an opened node carries a lock (what passing unlocked), the
 * opened nodes ringed in a halo. Decorative figures; what it says is in its label. Colours are the theme's tokens only.
 */
export function LitMiniMap({ lit, opened, official = false }: { lit: MiniNode | readonly MiniNode[]
  opened: readonly MiniNode[]
  /** T2 (㊹c ㉕c): the platform's own map, drawn as those boards draw it ({@link OfficialMiniMap}). */
  official?: boolean }) {
  const { t } = useTranslation(APP)
  const single = Array.isArray(lit) ? lit[0] : lit as MiniNode
  if (official && single) return <OfficialMiniMap lit={single} opened={opened} />
  const chain = (Array.isArray(lit) ? lit : [lit as MiniNode]).slice(0, CHAIN_SHOWN)
  const first = chain[0]
  if (!first) return null
  const shown = opened.slice(0, 3)
  const rows = Math.max(1, shown.length)
  const many = chain.length > 1
  const row = many ? CHAIN_ROW : ROW
  // The last opened node's 挑战 pill reaches past its row (under the name when there is a chain): 10 below it.
  const pillTop = many ? 42 : 17
  const height = Math.max(30 + rows * row, 30 + (rows - 1) * row + row / 2 + pillTop + 16) + 10
  const litY = 30 + (rows * row) / 2
  const node = many
    ? t('result.mapChain', { nodes: chain.map((n, i) => `${i + 1} ${n.name}`).join(t('result.separator')) })
    : first.name
  const label = shown.length === 0
    ? t('result.mapLabel', { node })
    : t('result.mapLabelOpened', { node, opened: shown.map((n) => n.name).join(t('result.separator')) })
  const xs = many
    ? chain.map((_, i) => CHAIN_X + i * CHAIN_STEP + (i > 0 && i === chain.length - 1 ? LAST_EXTRA : 0))
    : [LIT_X]
  const lastX = xs[xs.length - 1]!
  const radius = (i: number) => (many && i === chain.length - 1 ? LAST_R : NODE_R)
  const lastR = radius(chain.length - 1)
  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} width="100%" role="img" aria-label={label} data-testid="result-lit-map"
      data-chain={chain.length} className="block max-w-[340px]">
      <text x={2} y={14} className="fill-qb-reward-foreground text-[11px]">{t('result.mapJust')}</text>
      {shown.length > 0 && (
        <text x={WIDTH - 2} y={14} textAnchor="end" className="fill-qb-reward-foreground text-[11px]">{t('result.mapOpened')}</text>
      )}
      {xs.slice(1).map((x, i) => (
        <path key={`chain-${i}`} fill="none" strokeWidth={2.4} className="stroke-primary/45"
          d={`M${xs[i]! + radius(i) + 3} ${litY}L${x - radius(i + 1) - 3} ${litY}`} />
      ))}
      {shown.map((node, i) => {
        const y = 30 + i * row + row / 2
        const fromX = lastX + lastR + 2
        const midX = (fromX + OPEN_X - 24) / 2
        const lockY = (litY + y) / 2
        return (
          <g key={node.nodeId}>
            <path fill="none" strokeWidth={2.2} className="stroke-primary/45"
              d={`M${fromX} ${litY}C${midX} ${litY} ${midX} ${y} ${OPEN_X - 24} ${y}`} />
            <g data-testid="result-lit-map-lock">
              <circle cx={midX} cy={lockY} r={8.5} strokeWidth={1.2} className="fill-background stroke-primary" />
              <path d={`M${midX - 3.5} ${lockY}h7v5.5h-7zM${midX - 2.2} ${lockY}v-1.7a2.2 2.2 0 0 1 4.4 0v1.7`}
                fill="none" strokeWidth={1.3} className="stroke-primary" />
            </g>
          </g>
        )
      })}
      {chain.map((n, i) => {
        const x = xs[i]!
        const r = radius(i)
        const k = r / NODE_R
        const last = many && i === chain.length - 1
        const badge = r * 1.13 + (last ? -4 : 0)
        const bolt = r * 0.72
        return (
          <g key={n.nodeId} data-node="lit" data-testid="result-lit-map-lit" data-last={last || undefined}>
            <circle cx={x} cy={litY} r={r + 9} className="fill-qb-reward/20" />
            {i === 0 && <circle cx={x} cy={litY} r={18.5} fill="none" strokeWidth={2.4} className="stroke-qb-reward" />}
            <circle cx={x} cy={litY} r={r} className="fill-primary/55" />
            <path d={`M${x - 5.4 * k} ${litY + 0.5 * k}l${3.6 * k} ${3.6 * k} ${7.1 * k} ${-7.7 * k}`} fill="none"
              strokeWidth={2.4 * Math.sqrt(k)} strokeLinecap="round" strokeLinejoin="round" className="stroke-primary-foreground" />
            {i > 0 && (
              <g data-testid="result-lit-map-auto">
                <circle cx={x + bolt} cy={litY + bolt} r={6.5} className="fill-background stroke-border" />
                <path d={`M${x + bolt + 0.8} ${litY + bolt - 4}l-3.4 4.6h2.6l-0.6 3.4 3.4-4.6h-2.6z`} className="fill-muted-foreground" />
              </g>
            )}
            <circle cx={x - badge} cy={litY - badge} r={8} className="fill-foreground" />
            <text x={x - badge} y={litY - badge + 3.5} textAnchor="middle" className="fill-background text-[10px] font-extrabold">
              {i + 1}
            </text>
            {!many && (
              <text x={x + 30} y={litY + 4} className="fill-foreground text-[12px] font-bold" data-testid="result-lit-map-node">
                {shown.length === 0 ? n.name : ''}
              </text>
            )}
            {(many || shown.length > 0) && (
              <text x={x} y={litY + (last ? 40 : 29)} textAnchor="middle"
                className={last ? 'fill-foreground text-[13px] font-extrabold' : 'fill-foreground text-[11px] font-semibold'}>
                {n.name}
              </text>
            )}
          </g>
        )
      })}
      {shown.map((node, i) => {
        const y = 30 + i * row + row / 2
        return (
          <g key={node.nodeId} data-node="opened" data-testid="result-lit-opened">
            <circle cx={OPEN_X} cy={y} r={24} className="fill-primary/10" />
            <circle cx={OPEN_X} cy={y} r={19.5} fill="none" strokeWidth={2} className="stroke-primary/35" />
            <circle cx={OPEN_X} cy={y} r={15} className="fill-primary" />
            <path d={`M${OPEN_X - 3.9} ${y - 6.2}l10.3 6.2-10.3 6.2z`} className="fill-primary-foreground" />
            {many
              ? <text x={OPEN_X} y={y + 37} textAnchor="middle" className="fill-foreground text-[11px] font-extrabold">{node.name}</text>
              : <text x={OPEN_X - 28} y={y + 4} textAnchor="end" className="fill-foreground text-[11px] font-extrabold">{node.name}</text>}
            <rect x={OPEN_X - 20} y={y + pillTop} width={40} height={16} rx={8} className="fill-primary"
              data-testid="result-lit-map-pill" />
            <text x={OPEN_X} y={y + (many ? 53.5 : 28.5)} textAnchor="middle" className="fill-primary-foreground text-[10px] font-extrabold">
              {t('result.challenge')}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** ㊹c's box: the lit node big on the left, the nodes it opened (at most four) in a column, their names on the right. */
const OFFICIAL = { width: 340, top: 28, row: 46, litX: 62, litR: 30, openX: 236, openR: 14, lockX: 180 }

/**
 * The small map of the platform's own quiz (T2, boards ㊹c ㉕c): "刚点亮" and "打开了 N 个" over it; the node this pass
 * lit, big, ringed in the reward's colour, its name under it, no number (it is the only one); the nodes it opened as
 * a column of challenge marks with their names on their right and no pills, each joined by a line with a lock. The
 * figures are decorative; what it says is in its label.
 */
function OfficialMiniMap({ lit, opened }: { lit: MiniNode; opened: readonly MiniNode[] }) {
  const { t } = useTranslation(APP)
  const shown = opened.slice(0, 4)
  const { width, top, row, litX, litR, openX, openR, lockX } = OFFICIAL
  const rows = Math.max(1, shown.length)
  const height = Math.max(top + rows * row + 4, top + 2 * litR + 40)
  const litY = top + (rows * row) / 2
  const label = shown.length === 0
    ? t('result.mapLabel', { node: lit.name })
    : t('result.mapLabelOpened', { node: lit.name, opened: shown.map((n) => n.name).join(t('result.separator')) })
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label={label} data-testid="result-lit-map"
      data-chain={1} data-official className="block max-w-[340px]">
      <text x={2} y={14} className="fill-qb-reward-foreground text-[11px]">{t('result.mapJust')}</text>
      {shown.length > 0 && (
        <text x={width - 2} y={14} textAnchor="end" className="fill-qb-reward-foreground text-[11px]"
          data-testid="result-lit-map-opened-count">{t('result.mapOpenedCount', { count: shown.length })}</text>
      )}
      {shown.map((node, i) => {
        const y = top + i * row + row / 2
        const fromX = litX + litR + 4
        const midX = (fromX + openX - openR - 6) / 2
        // The lock sits on the line where it passes lockX (the cubic's x is symmetric about midX).
        const lockY = y + (litY - y) * (lockX < midX ? 0.75 : 0.25)
        return (
          <g key={node.nodeId}>
            <path fill="none" strokeWidth={2} className="stroke-primary/45"
              d={`M${fromX} ${litY}C${midX} ${litY} ${midX} ${y} ${openX - openR - 6} ${y}`} />
            <g data-testid="result-lit-map-lock">
              <circle cx={lockX} cy={lockY} r={8.5} strokeWidth={1.2} className="fill-background stroke-primary" />
              <path d={`M${lockX - 3.5} ${lockY}h7v5.5h-7zM${lockX - 2.2} ${lockY}v-1.7a2.2 2.2 0 0 1 4.4 0v1.7`}
                fill="none" strokeWidth={1.3} className="stroke-primary" />
            </g>
          </g>
        )
      })}
      <g data-node="lit" data-testid="result-lit-map-lit">
        <circle cx={litX} cy={litY} r={litR + 8} className="fill-qb-reward/20" />
        <circle cx={litX} cy={litY} r={litR + 3} fill="none" strokeWidth={3} className="stroke-qb-reward" />
        <circle cx={litX} cy={litY} r={litR} className="fill-primary/55" />
        <path d={`M${litX - 11} ${litY + 1}l7.5 7.5 14.5 -15.5`} fill="none" strokeWidth={3.4} strokeLinecap="round"
          strokeLinejoin="round" className="stroke-primary-foreground" />
        <text x={litX} y={litY + litR + 22} textAnchor="middle" className="fill-foreground text-[13px] font-extrabold"
          data-testid="result-lit-map-node">{lit.name}</text>
      </g>
      {shown.map((node, i) => {
        const y = top + i * row + row / 2
        return (
          <g key={node.nodeId} data-node="opened" data-testid="result-lit-opened">
            <circle cx={openX} cy={y} r={openR + 6} className="fill-primary/10" />
            <circle cx={openX} cy={y} r={openR + 3} fill="none" strokeWidth={1.6} className="stroke-primary/35" />
            <circle cx={openX} cy={y} r={openR} className="fill-primary" />
            <path d={`M${openX - 3.6} ${y - 5.8}l9.6 5.8-9.6 5.8z`} className="fill-primary-foreground" />
            <text x={openX + openR + 9} y={y + 4} className="fill-foreground text-[12px] font-extrabold">{node.name}</text>
          </g>
        )
      })}
    </svg>
  )
}
