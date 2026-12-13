import { changeLanguage, languages, LANGUAGE_NAMES, type Language } from '@jabiz/client'
import { APPEARANCES, useAppearance, type Appearance } from '@jabiz/ui'
import { Globe, SunMoon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import './messages'
import { ChoiceRows } from './SettingsRow'

/**
 * The language (board ㉖+b, v262): one language for the pages and the mail the taker is sent (the requester,
 * 2026-12-13), which the quizzes follow where they can. Choosing it is the person's choice from then on, saved to the
 * account so that the mail follows (`changeLanguage`, platform D99).
 */
export function LanguagePart() {
  const { t, i18n } = useTranslation(APP)
  const language = i18n.language as Language
  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-language-page">
      <TitleLead icon={Globe} id="account-part-title" title={t('set.language.title')} />
      <p className="text-muted-foreground pb-3.5 text-sm leading-relaxed" data-testid="language-lead">
        {t('set.language.lead')}
      </p>
      <ChoiceRows label={t('set.language.title')} chosen={language}
        options={languages.map((each) => ({ value: each, name: LANGUAGE_NAMES[each] ?? each }))}
        lang={(each) => each} testId={(each) => `language-${each}`}
        onChoose={(each) => { if (each !== language) void changeLanguage(each) }} />
    </section>
  )
}

/** The appearance (the requester 2026-12-13: its own page in ㉖+b's shape): light, dark or following the system. */
export function AppearancePart() {
  const { t } = useTranslation(APP)
  const { appearance, setAppearance } = useAppearance()
  return (
    <section className="flex flex-col gap-2" aria-labelledby="account-part-title" data-testid="account-appearance-page">
      <TitleLead icon={SunMoon} id="account-part-title" title={t('set.prefs.appearance')} />
      <ChoiceRows<Appearance> label={t('set.prefs.appearance')} chosen={appearance}
        options={APPEARANCES.map((value) => ({ value, name: t(`set.prefs.appearances.${value}`) }))}
        testId={(value) => `appearance-${value}`} onChoose={setAppearance} />
    </section>
  )
}
