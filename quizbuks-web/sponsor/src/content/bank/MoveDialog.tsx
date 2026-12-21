import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@jabiz/ui'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { tipFreeAutoFocus } from '../../infotip/InfoTip'
import { SPONSOR } from '../../messages'
import { wholeOrNull } from '../editing'
import '../messages'

/** F-S6b: "move to" a typed place, for a quiz too large to list every place. */
export function MoveDialog({ number, max, onMove, onClose }: { number: number; max: number
  onMove: (to: number) => void; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [value, setValue] = useState(String(number))
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onOpenAutoFocus={tipFreeAutoFocus} data-testid="question-move-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event) => {
          event.preventDefault()
          const to = wholeOrNull(value)
          if (to === null || to < 1 || to > max) {
            setProblem(t('bank.moveRange', { max }))
            return
          }
          onClose()
          onMove(to)
        }}>
          <DialogHeader>
            <DialogTitle>{t('bank.moveTitle', { number })}</DialogTitle>
            <DialogDescription>{t('bank.moveHint', { max })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-place`}>{t('bank.movePlace')}</Label>
            <Input id={`${id}-place`} type="number" inputMode="numeric" className="w-32" min={1} max={max} step={1}
              value={value} aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${id}-error` : undefined} data-testid="question-move-place-input"
              onChange={(event) => setValue(event.target.value)} />
            {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" data-testid="question-move-confirm">{t('bank.moveSave')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
