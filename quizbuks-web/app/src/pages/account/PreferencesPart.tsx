import { changeLanguage, i18n as appI18n, languages, LANGUAGE_NAMES, useInstallPrompt, type Language } from '@jabiz/client'
import {
  APPEARANCES,
  cn,
  notify,
  offerMailLanguage,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Switch,
  UI_NAMESPACE,
  useAppearance,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Smartphone } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../../frame/PageLead'
import { AccountInstallEntry } from '../../install'
import { APP } from '../../messages'
import { nativeShell } from '../../shell'
import {
  CONTENT_LANGUAGES,
  contentLanguageOf,
  DEFAULT_SETTINGS,
  readCurrencies,
  readMyProfile,
  saveMySettings,
  saveProfile,
  shownLanguages,
  type ContentLanguage,
  type UserSettings,
} from '../../qb/api'
import { QB } from '../../qb/messages'
import { problemText } from '../../qb/problems'
import { SETTINGS_QUERY, useSoundSetting, useSoundToggle } from '../../qb/SoundSettings'
import { PROFILE_QUERY } from '../ProfileForm'
import { PickRow } from '../location/PickSheet'
import './messages'
import { ROW_SWITCH } from './rowSwitch'
import { ControlRow } from './SettingsRow'

type OpenSheet = 'language' | 'currency' | 'install' | null

/** A row that opens a sheet: ㉜'s language, currency and install rows (a button, the whole row). */
export function SheetRow({ title, hint, onOpen, testId }: { title: string; hint: ReactNode; onOpen: () => void; testId: string }) {
  return (
    <button type="button" onClick={onOpen} data-testid={testId} aria-haspopup="dialog"
      className="hover:bg-accent/60 border-border -mx-4 flex min-h-[60px] items-center gap-3 border-b px-4 text-start">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base leading-snug">{title}</span>
        <span className="text-muted-foreground text-[13px] leading-snug" data-slot="row-hint">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </button>
  )
}

/** A sheet from the bottom with a list to choose from. */
export function ChoiceSheet({ open, onOpenChange, title, testId, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  testId: string
  children: ReactNode
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[80dvh] gap-0 rounded-t-2xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        data-testid={testId}>
        <div aria-hidden className="bg-border mx-auto mt-2 mb-3 h-1 w-10 rounded-full" />
        <SheetTitle className="pb-2 text-lg font-extrabold">{title}</SheetTitle>
        <SheetDescription className="sr-only">{title}</SheetDescription>
        <div className="flex flex-col overflow-y-auto">{children}</div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * App settings (board ㉜; Q121f): the interface language and the currency (each a row opening a sheet), whether quizzes
 * with no version in that language show too (Q59a), the appearance, the sound (Q57), and installing the app where it
 * can be (not once installed, not in a store app, not where the browser cannot).
 */
export function PreferencesPart() {
  const { t, i18n } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [sheet, setSheet] = useState<OpenSheet>(null)
  const close = (open: boolean) => { if (!open) setSheet(null) }
  const { situation } = useInstallPrompt()
  const installable = !nativeShell() && situation !== 'installed' && situation !== 'none'
  const language = i18n.language as Language

  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  const currencies = useQuery({ queryKey: ['qb', 'currencies', i18n.language], queryFn: readCurrencies })
  const currency = profile.data?.preferredCurrency ?? null
  const currencyName = currencies.data?.find((each) => each.code === currency)?.label ?? currency ?? ''
  const queryClient = useQueryClient()
  const saveCurrency = useMutation({
    mutationFn: (code: string) => {
      const now = profile.data!
      return saveProfile({
        displayName: now.displayName, countryCode: now.countryCode ?? '', city: now.city,
        preferredCurrency: code, baseRevision: now.revision,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROFILE_QUERY }),
    onError: (error) => notify.error(problemText(error)),
  })

  const contentLanguage = contentLanguageOf(language)
  const contentName = tQb(`languages.${contentLanguage}`)

  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-preferences-page">
      <TitleLead icon={Smartphone} id="account-part-title" title={t('set.prefs.title')} />
      {languages.length > 1 && (
        <SheetRow title={t('set.prefs.language')} testId="prefs-language" onOpen={() => setSheet('language')}
          hint={t('set.prefs.languageHint', { language: LANGUAGE_NAMES[language] ?? language })} />
      )}
      {profile.data && (
        <SheetRow title={t('set.prefs.currency')} testId="prefs-currency" onOpen={() => setSheet('currency')}
          hint={t('set.prefs.currencyHint', { currency: currencyName })} />
      )}
      <OtherLanguages language={contentLanguage} name={contentName} />
      <AppearanceRow />
      <SoundRow />
      {installable && (
        <SheetRow title={t('set.prefs.install')} hint={t('set.prefs.installHint')} testId="prefs-install"
          onOpen={() => setSheet('install')} />
      )}

      <ChoiceSheet open={sheet === 'language'} onOpenChange={close} title={t('set.prefs.languageTitle')}
        testId="prefs-language-sheet">
        {languages.map((each) => (
          <PickRow key={each} lang={each} chosen={each === language} testId={`prefs-language-${each}`}
            onPick={() => {
              setSheet(null)
              // The mail's language is the account's: asked, never changed silently (D49 item 3).
              void changeLanguage(each).then(() => offerMailLanguage(each))
            }}>
            {LANGUAGE_NAMES[each]}
          </PickRow>
        ))}
      </ChoiceSheet>
      <ChoiceSheet open={sheet === 'currency'} onOpenChange={close} title={t('set.prefs.currencyTitle')}
        testId="prefs-currency-sheet">
        {(currencies.data ?? []).map((each) => (
          <PickRow key={each.code} chosen={each.code === currency} note={each.code} testId={`prefs-currency-${each.code}`}
            onPick={() => {
              setSheet(null)
              if (each.code !== currency) saveCurrency.mutate(each.code)
            }}>
            {each.label}
          </PickRow>
        ))}
      </ChoiceSheet>
      <ChoiceSheet open={sheet === 'install'} onOpenChange={close} title={t('set.prefs.installTitle')}
        testId="prefs-install-sheet">
        <AccountInstallEntry />
      </ChoiceSheet>
    </section>
  )
}

/**
 * "Also show quizzes with no Chinese version" (Q59a): off, the home follows the interface's language (the account
 * keeps no choice); on, every language the quizzes come in.
 */
function OtherLanguages({ language, name }: { language: ContentLanguage; name: string }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const queryClient = useQueryClient()
  const settings = useSoundSetting()
  const shown = shownLanguages(settings.data, appI18n.language)
  const on = shown.some((each) => each !== language)
  const save = useMutation({
    mutationFn: (contentLanguages: ContentLanguage[]) => saveMySettings({ contentLanguages }),
    onMutate: (contentLanguages) => {
      const before = queryClient.getQueryData<UserSettings>(SETTINGS_QUERY)
      queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, { ...(before ?? DEFAULT_SETTINGS), contentLanguages })
      return { before }
    },
    onError: (error, _languages, saved) => {
      queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, saved?.before ?? DEFAULT_SETTINGS)
      notify.error(problemText(error))
    },
    // The home asks again for the languages now on.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['qb', 'feed'] }),
  })
  const label = t('set.prefs.others', { language: name })
  return (
    <ControlRow testId="prefs-others" hintId={`${id}-hint`} title={label} hint={t('set.prefs.othersHint')}
      control={(
        <Switch className={ROW_SWITCH} checked={on} aria-label={label} aria-describedby={`${id}-hint`}
          data-testid="prefs-others-switch"
          disabled={settings.isPending || save.isPending}
          onCheckedChange={(checked) => save.mutate(checked ? [...CONTENT_LANGUAGES] : [])} />
      )} />
  )
}

/** Light, dark or following the system, as three parts of one control (㉜). */
function AppearanceRow() {
  const { t } = useTranslation(APP)
  const { t: tUi } = useTranslation(UI_NAMESPACE)
  const { appearance, setAppearance } = useAppearance()
  const id = useId()
  return (
    <div className="border-border -mx-4 flex flex-col gap-2.5 border-b px-4 py-3.5" data-testid="prefs-appearance">
      <span id={id} className="text-base">{t('set.prefs.appearance')}</span>
      <div role="radiogroup" aria-labelledby={id} className="bg-muted grid grid-cols-3 gap-1.5 rounded-full p-1">
        {APPEARANCES.map((value) => {
          const chosen = appearance === value
          return (
            <button key={value} type="button" role="radio" aria-checked={chosen} data-testid={`appearance-${value}`}
              onClick={() => setAppearance(value)}
              className={cn('h-[34px] rounded-full text-sm',
                chosen ? 'bg-background font-bold shadow-sm' : 'text-foreground')}>
              {tUi(`appearance.${value}`)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SoundRow() {
  const { t } = useTranslation(APP)
  const id = useId()
  const sound = useSoundToggle()
  return (
    <ControlRow testId="prefs-sound" hintId={`${id}-hint`} title={t('set.prefs.sound')} hint={t('set.prefs.soundHint')}
      control={(
        <Switch className={ROW_SWITCH} checked={sound.on} disabled={sound.disabled} aria-label={t('set.prefs.sound')}
          aria-describedby={`${id}-hint`} data-testid="sound-switch" onCheckedChange={sound.toggle} />
      )} />
  )
}
