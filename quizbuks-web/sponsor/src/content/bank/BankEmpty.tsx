import { Button } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { Phrases } from '../../qb/phrases/Phrases'
import './messages'

/**
 * QB6, no question yet: what to do, with the same three ways the page's head offers (pressing them presses those),
 * and the bank's size. No picture (S8e).
 */
export function BankEmpty({ max, onAdd, onImport, onAi, ai }: { max: number; onAdd: () => void; onImport: () => void
  onAi: () => void
  /** The AI button's words as the head shows them ("AI 出题 · 本月还能出约 300 题"); none: no AI here (a survey). */
  ai: string | null }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center" data-testid="bank-empty">
      <h2 className="text-lg font-extrabold"><Phrases>{t('bankPage.empty.title')}</Phrases></h2>
      <p className="text-muted-foreground max-w-xl text-sm leading-relaxed">
        {t('bankPage.empty.text', { count: max })}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button className="bg-foreground text-background hover:bg-foreground/90 rounded-full" data-testid="bank-empty-add"
          onClick={onAdd}>{t('bankPage.add')}</Button>
        <Button variant="outline" className="rounded-full" data-testid="bank-empty-import" onClick={onImport}>
          {t('bankPage.import')}</Button>
        {ai && <Button variant="outline" className="rounded-full" data-testid="bank-empty-ai" onClick={onAi}>{ai}</Button>}
      </div>
    </div>
  )
}

/** QB6, nothing matches: which conditions found nothing, and "清除筛选". */
export function BankNoMatch({ text, onClear }: { text: string; onClear: () => void }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center" data-testid="bank-no-match">
      <h2 className="text-lg font-extrabold"><Phrases>{t('bankPage.empty.noMatch')}</Phrases></h2>
      <p className="text-muted-foreground max-w-xl text-sm leading-relaxed">{text}</p>
      <Button variant="outline" className="mt-2 rounded-full" data-testid="bank-no-match-clear" onClick={onClear}>
        {t('bankPage.clearFilters')}</Button>
    </div>
  )
}
