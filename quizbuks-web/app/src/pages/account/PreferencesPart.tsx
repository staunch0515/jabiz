import { useInstallPrompt } from '@jabiz/client'
import {
  notify,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Switch,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Smartphone } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../../frame/PageLead'
import { AccountInstallEntry } from '../../install'
import { APP } from '../../messages'
import { nativeShell } from '../../shell'
import { readCurrencies, readMyProfile, saveProfile } from '../../qb/api'
import { problemText } from '../../qb/problems'
import { useSoundToggle } from '../../qb/SoundSettings'
import { PROFILE_QUERY } from '../ProfileForm'
import { PickRow } from '../location/PickSheet'
import './messages'
import { ROW_SWITCH } from './rowSwitch'
import { ControlRow } from './SettingsRow'

type OpenSheet = 'currency' | 'install' | null

/** A row that opens a sheet: ㉜'s currency and install rows (a button, the whole row). */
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
 * App settings (board ㉜, v262): the currency (a row opening a sheet), the sound (Q57), and installing the app where it can be (not once installed,
 * not in a store app, not where the browser cannot). The language and the appearance are rows of the settings since
 * ㉖+ (the requester, 2026-12-13), each a page of its own (`ChoiceParts.tsx`).
 */
export function PreferencesPart() {
  const { t, i18n } = useTranslation(APP)
  const [sheet, setSheet] = useState<OpenSheet>(null)
  const close = (open: boolean) => { if (!open) setSheet(null) }
  const { situation } = useInstallPrompt()
  const installable = !nativeShell() && situation !== 'installed' && situation !== 'none'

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

  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-preferences-page">
      <TitleLead icon={Smartphone} id="account-part-title" title={t('set.prefs.title')} />
      {profile.data && (
        <SheetRow title={t('set.prefs.currency')} testId="prefs-currency" onOpen={() => setSheet('currency')}
          hint={t('set.prefs.currencyHint', { currency: currencyName })} />
      )}
      <SoundRow />
      {installable && (
        <SheetRow title={t('set.prefs.install')} hint={t('set.prefs.installHint')} testId="prefs-install"
          onOpen={() => setSheet('install')} />
      )}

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
