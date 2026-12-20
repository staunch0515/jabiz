import { useTranslation } from 'react-i18next'
import { QB } from '../messages'
import { StateIcon } from './NodeGlyph'
import type { NodeState } from './states'

/** The legend's order on the boards (⑱c ⑱d): 已点亮 · 可挑战 · 等下一场 · 还差条件 · 锁定. */
export const LEGEND_ORDER: readonly NodeState[] = ['LIT', 'CAN_ANSWER', 'WAITING', 'MISSING', 'LOCKED']

/**
 * Q122d: the five states in one line under the map, each its glyph and its name. P23: a name never breaks inside
 * (ロッ/ク中, "Locked" under the "?"); where the longer Japanese or English cannot fit, the row wraps between names.
 */
export function StateLegend() {
  const { t } = useTranslation(QB)
  return (
    <div role="list" aria-label={t('tree.skill.legend')} data-testid="state-legend"
      className="text-muted-foreground mt-2 flex flex-wrap justify-between gap-x-2.5 gap-y-1 text-xs">
      {LEGEND_ORDER.map((state) => (
        <span key={state} role="listitem" className="flex items-center gap-1 whitespace-nowrap" data-state={state}>
          <StateIcon state={state} size={20} missing={state === 'MISSING' ? 1 : 0} />
          {t(`tree.states.${state}`)}
        </span>
      ))}
    </div>
  )
}
