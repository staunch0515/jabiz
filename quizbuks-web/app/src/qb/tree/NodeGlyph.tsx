import { cn } from '@jabiz/ui'
import type { NodeState } from './states'

/*
 * Q122d: a skill as the boards draw it (⑱ ⑱c ⑱e), a circle in one of the five states: lit (light green, a tick), can
 * be challenged (the main colour with two rings of light and a play mark), waiting (a dashed ring), missing conditions
 * (a ring with the number still missing in a dark corner badge), locked (grey with a lock). Lighting by itself adds the
 * lightning in the lower corner; granting an achievement, a gold outer ring. Colours are theme tokens only; the state is
 * always said in words by what holds it.
 */

export interface GlyphProps {
  cx: number
  cy: number
  /** The circle's radius (the halo of "can be challenged" is drawn outside it). */
  r: number
  state: NodeState
  /** The badge of "missing conditions". */
  missing?: number
  /** Lights by itself: the lightning. */
  auto?: boolean
  /** Grants an achievement: the gold ring. */
  gold?: boolean
  /**
   * The platform's gate node as the becoming boards draw it (㊹ ㊹b ㊹d ㊹e ㉕b), to be challenged: the light halo
   * 9 beyond the circle, the main colour's ring 4.5 beyond and the gold ring 3.5 beyond, at every size.
   */
  gate?: boolean
}

export function NodeGlyph({ cx, cy, r, state, missing = 0, auto = false, gold = false, gate = false }: GlyphProps) {
  const stroke = Math.max(1.2, r / 12)
  if (gate) {
    return (
      <g data-glyph={state} data-gate="true">
        <circle cx={cx} cy={cy} r={r + 9} className="fill-primary" opacity={0.1} />
        <circle cx={cx} cy={cy} r={r + 4.5} fill="none" className="stroke-primary" strokeWidth={2} opacity={0.35} />
        <circle cx={cx} cy={cy} r={r + 3.5} fill="none" className="stroke-qb-reward" strokeWidth={2.4} data-testid="glyph-gold" />
        <circle cx={cx} cy={cy} r={r} strokeWidth={1.6} className="fill-primary stroke-primary" />
        <path d={`M${cx - r * 0.26} ${cy - r * 0.41}l${r * 0.69} ${r * 0.41} ${-r * 0.69} ${r * 0.41}z`}
          className="fill-primary-foreground" />
      </g>
    )
  }
  return (
    <g data-glyph={state}>
      {state === 'CAN_ANSWER' && (
        <>
          <circle cx={cx} cy={cy} r={r * 1.3} className="fill-primary" opacity={0.1} />
          {/* With the gold ring, the gold takes the halo's place (⑱e 金色外圈; boards ㊹ ㊹b). */}
          {!gold && <circle cx={cx} cy={cy} r={r * 1.15} fill="none" className="stroke-primary" strokeWidth={2} opacity={0.35} />}
        </>
      )}
      {gold && <circle cx={cx} cy={cy} r={r * 1.18} fill="none" className="stroke-qb-reward" strokeWidth={stroke * 1.5}
        data-testid="glyph-gold" />}
      <circle cx={cx} cy={cy} r={r} strokeWidth={1.6} strokeDasharray={state === 'WAITING' ? '3.5 2.5' : undefined}
        className={cn(
          state === 'LIT' && 'fill-primary/50 stroke-primary/50',
          state === 'CAN_ANSWER' && 'fill-primary stroke-primary',
          state === 'WAITING' && 'fill-background stroke-muted-foreground',
          state === 'MISSING' && 'fill-background stroke-muted-foreground/70',
          state === 'LOCKED' && 'fill-muted stroke-border',
        )} />
      {state === 'LIT' && (
        <path d={`M${cx - r * 0.36} ${cy + r * 0.04}l${r * 0.24} ${r * 0.24} ${r * 0.47} ${-r * 0.51}`} fill="none"
          className="stroke-primary-foreground" strokeWidth={Math.max(1.1, r / 6.5)} strokeLinecap="round"
          strokeLinejoin="round" />
      )}
      {state === 'CAN_ANSWER' && (
        <path d={`M${cx - r * 0.26} ${cy - r * 0.41}l${r * 0.69} ${r * 0.41} ${-r * 0.69} ${r * 0.41}z`}
          className="fill-primary-foreground" />
      )}
      {state === 'LOCKED' && (
        <path d={`M${cx - r * 0.32} ${cy - r * 0.04}h${r * 0.64}v${r * 0.5}h${-r * 0.64}z`
          + `M${cx - r * 0.2} ${cy - r * 0.04}v${-r * 0.16}a${r * 0.2} ${r * 0.2} 0 0 1 ${r * 0.4} 0v${r * 0.16}`}
          fill="none" className="stroke-muted-foreground" strokeWidth={Math.max(0.8, r / 9.5)} />
      )}
      {state === 'MISSING' && missing > 0 && (
        <>
          <circle cx={cx + r * 0.75} cy={cy - r * 0.75} r={Math.max(6.5, r * 0.34)} className="fill-muted-foreground" />
          <text x={cx + r * 0.75} y={cy - r * 0.75 + 3.4} textAnchor="middle" fontSize={9.5} fontWeight={800}
            className="fill-background" data-testid="glyph-missing">{missing}</text>
        </>
      )}
      {auto && state !== 'CAN_ANSWER' && (
        <g data-testid="glyph-auto">
          <circle cx={cx + r * 0.72} cy={cy + r * 0.72} r={6.5} className="fill-background stroke-border" />
          <path d={`M${cx + r * 0.72 + 0.8} ${cy + r * 0.72 - 4}l-3.4 4.6h2.6l-0.6 3.4 3.4-4.6h-2.6z`}
            className="fill-muted-foreground" />
        </g>
      )}
    </g>
  )
}

/** The glyph on its own (a list row 36 px, the legend 20 px), decorative: the row or legend says the state. */
export function StateIcon({ state, missing, auto, gold, size = 36, r }: Omit<GlyphProps, 'cx' | 'cy' | 'r'> & {
  size?: number
  /** The node's radius; by default the legend's (8 in 36 px, else 7). */
  r?: number }) {
  const half = size / 2
  return (
    <svg width={size} height={size} aria-hidden className="shrink-0 overflow-visible" data-testid="state-icon"
      data-state={state}>
      <NodeGlyph cx={half} cy={half} r={r ?? (size === 36 ? 8 : 7)} state={state} missing={missing} auto={auto}
        gold={gold} />
    </svg>
  )
}
