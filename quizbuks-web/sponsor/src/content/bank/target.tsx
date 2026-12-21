import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jabiz/ui'
import { createContext, useContext, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { UNGROUPED, type QuestionGroup } from '../api'
import './messages'

/**
 * QB2: on the bank page the questions the AI writes and the ones imported go into a group the sponsor picks in their
 * dialogs ("放进哪个组"); outside it (no context) they go into none, as before.
 */
export interface BankTarget {
  groups: QuestionGroup[]
  /** The group chosen; `UNGROUPED` for none. */
  target: string
  setTarget: (groupId: string) => void
}

const BankTargetContext = createContext<BankTarget | null>(null)

export const BankTargetProvider = BankTargetContext.Provider

export function useBankTarget(): BankTarget | null {
  return useContext(BankTargetContext)
}

/** The group the process is given: none for "no group". */
export const targetGroupId = (target: BankTarget | null): string | null =>
  target && target.target !== UNGROUPED && target.groups.some((g) => g.groupId === target.target) ? target.target : null

/** "放进哪个组 ▾": the groups in their order, then "未分组". Nothing outside the bank page. */
export function TargetGroupField({ testId }: { testId: string }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const target = useBankTarget()
  if (!target) return null
  const value = targetGroupId(target) ?? UNGROUPED
  return (
    <div className="flex flex-col gap-2">
      <Label id={id}>{t('bankPage.target')}</Label>
      <Select value={value} onValueChange={target.setTarget}>
        <SelectTrigger aria-labelledby={id} data-testid={testId}><SelectValue /></SelectTrigger>
        <SelectContent>
          {target.groups.map((g) => <SelectItem key={g.groupId} value={g.groupId}>{g.name}</SelectItem>)}
          <SelectItem value={UNGROUPED}>{t('bankPage.groups.ungrouped')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}
