import { Checkbox, Input, Label } from '@jabiz/ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sourceHash } from '../content/languages'
import { SPONSOR } from '../messages'
import type { ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { nameLanguages, nameState, type NameRow, type StoredName } from './companyNames'
import './companyNamesMessages'
import { InfoTip } from '../infotip/InfoTip'

/**
 * Board S33i: 「公司或品牌」 in three rows (中文 · 日本語 · English, the written one first, marked 「你填的」; the others
 * 「AI」 with 「已确认」, 「你改过」 or 「原文改过」), and 「名字不翻译」, which leaves the one row and says every language
 * shows it. The texts under it are the board's, one set for each state of the box.
 */
export function CompanyNamesField({ id, company, storedCompany, original, rows, stored, untranslated, maxLength, invalid,
  describedBy, problemOf, onCompany, onRows, onUntranslated }: {
  id: string
  company: string
  /** The name as stored, which the stored rows translate (「原文改过」 when theirs is older). */
  storedCompany: string
  original: ContentLanguage
  rows: Partial<Record<ContentLanguage, NameRow>>
  stored: Partial<Record<ContentLanguage, StoredName>>
  untranslated: boolean
  maxLength: number
  invalid?: boolean
  describedBy?: string
  problemOf: (field: string) => string | null | undefined | false
  onCompany: (value: string) => void
  onRows: (value: Partial<Record<ContentLanguage, NameRow>>) => void
  onUntranslated: (value: boolean) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const languages = nameLanguages(original)
  const others = languages.slice(1)
  const name = company.trim()
  // 「原文改过」 compares a row's hash with the name as stored (what the rows were made from).
  const [storedHash, setStoredHash] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void sourceHash(storedCompany.trim()).then((hash) => { if (live) setStoredHash(hash) })
    return () => { live = false }
  }, [storedCompany])
  const label = (language: ContentLanguage) => tQb(`languages.${language}`)
  const tag = (text: string, testId: string) => (
    <span className="text-muted-foreground shrink-0 text-sm" data-testid={testId}>{text}</span>
  )
  const set = (language: ContentLanguage, row: NameRow) => onRows({ ...rows, [language]: row })

  return (
    <fieldset className="flex flex-col gap-2" data-testid="s33-company-names">
      {/* S0i (S33i): the two grey lines under the names, one ⓘ after 「公司或品牌」, two paragraphs. */}
      <legend className="mb-2 text-sm font-semibold">{t('s33.basics.company')}
        <InfoTip label={t('s33.basics.company')} testId="s33-company-hint">
          {untranslated ? (
            <>{t('s33i.untranslatedHint', { name: name || '…' })}<br />{t('s33i.untranslatedReview')}</>
          ) : (
            <>{t('s33i.hint')}<br />{t('s33i.review')}</>
          )}
        </InfoTip>
      </legend>
      <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-2">
        <Label htmlFor={`${id}-company`} className="text-muted-foreground font-normal">{label(original)}</Label>
        <Input id={`${id}-company`} value={company} maxLength={maxLength} autoComplete="organization" lang={original}
          aria-invalid={invalid} aria-describedby={describedBy} data-testid="s33-company"
          onChange={(event) => onCompany(event.target.value)} />
        {tag(t('s33i.yours'), 's33-company-yours')}
        {!untranslated && others.map((language) => {
          const row = rows[language] ?? { text: '', confirmed: false }
          const state = nameState(row, stored[language], storedHash)
          const field = `companyNames.${language}`
          const problem = problemOf(field)
          return (
            <div key={language} className="contents" data-testid={`s33-company-row-${language}`} data-state={state}>
              <Label htmlFor={`${id}-company-${language}`} className="text-muted-foreground font-normal">
                {label(language)}
              </Label>
              <div className="flex min-w-0 flex-col gap-1">
                <Input id={`${id}-company-${language}`} value={row.text} maxLength={maxLength} lang={language}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={problem ? `${id}-company-${language}-error` : undefined}
                  data-testid={`s33-company-${language}`}
                  onChange={(event) => set(language, { text: event.target.value, confirmed: false })} />
                {problem && <p id={`${id}-company-${language}-error`} className="text-destructive text-sm">{problem}</p>}
              </div>
              <div className="flex items-center gap-2">
                {state === 'ai' && (
                  <span className="bg-qb-desk-warn text-qb-desk-warn-foreground rounded-full px-2 py-0.5 text-xs
                    font-semibold" data-testid={`s33-company-ai-${language}`}>{t('s33i.ai')}</span>
                )}
                {(state === 'ai' || state === 'confirmed') && (
                  <span className="flex items-center gap-1.5">
                    <Checkbox id={`${id}-company-${language}-confirmed`} checked={row.confirmed}
                      data-testid={`s33-company-confirmed-${language}`}
                      onCheckedChange={(checked) => set(language, { text: row.text, confirmed: checked === true })} />
                    <Label htmlFor={`${id}-company-${language}-confirmed`} className="font-normal">
                      {t('s33i.confirmed')}
                    </Label>
                  </span>
                )}
                {state === 'edited' && tag(t('s33i.edited'), `s33-company-edited-${language}`)}
                {state === 'stale' && tag(t('s33i.stale'), `s33-company-stale-${language}`)}
              </div>
            </div>
          )
        })}
      </div>
      {untranslated && (
        <p className="bg-muted rounded-lg px-3 py-2 text-sm" data-testid="s33-company-also">
          {t('s33i.also', { languages: others.map(label).join('、'), name: name || '…' })}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-company-untranslated`} checked={untranslated} data-testid="s33-company-untranslated"
          onCheckedChange={(checked) => onUntranslated(checked === true)} />
        <Label htmlFor={`${id}-company-untranslated`} className="font-normal">{t('s33i.untranslated')}</Label>
      </div>
    </fieldset>
  )
}
